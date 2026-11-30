import { Prisma, type Tier, type GameStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { nextQuestingDates, questingNightStart } from "@/lib/questing-nights";

export const nightSessionInclude = {
  dm: { select: { id: true, name: true } },
  signups: { orderBy: { id: "asc" as const }, include: { user: { select: { id: true, name: true } } } },
};

async function transaction<T>(work: (tx: Prisma.TransactionClient) => Promise<T>) {
  for (let attempt = 0; ; attempt++) {
    try { return await prisma.$transaction(work, { maxWait: 10000, timeout: 10000 }); }
    catch (error) {
      if (attempt >= 2 || !(error instanceof Prisma.PrismaClientKnownRequestError) || !["P2034", "P1008"].includes(error.code)) throw error;
    }
  }
}

export async function getUpcomingNightSessions(night: string, now = new Date()) {
  const dates = nextQuestingDates(night, now);
  const saved = await prisma.questingNightSession.findMany({ where: { night, date: { in: dates } }, include: nightSessionInclude });
  return dates.map((date) => saved.find((session) => session.date === date) ?? {
    id: null, night, date, startsAt: questingNightStart(night, date), questTitle: "Quest to be announced",
    dmId: null, dm: null, tier: null, status: "SCHEDULED" as const, signups: [],
  });
}

export async function joinQuestingNight(night: string, date: string, userId: string, admin = false) {
  const startsAt = questingNightStart(night, date);
  if (startsAt <= new Date()) throw new Error("Signup has closed for this session.");
  if (!admin && !nextQuestingDates(night).includes(date)) throw new Error("Choose one of the next three scheduled dates.");
  return transaction(async (tx) => {
    const player = await tx.userRole.findUnique({ where: { userId_role: { userId, role: "PLAYER" } } });
    if (!player) throw new Error("Only registered players can join these sessions.");
    const session = await tx.questingNightSession.upsert({
      where: { night_date: { night, date } }, create: { night, date, startsAt }, update: {},
    });
    if (session.status !== "SCHEDULED") throw new Error("This session is not open for signup.");
    await tx.questingNightSignup.upsert({
      where: { sessionId_userId: { sessionId: session.id, userId } },
      create: { sessionId: session.id, userId }, update: {},
    });
    // Seat allocation is derived from this stable queue, so concurrent signups
    // cannot assign more than six seats or duplicate an existing signup.
    return tx.questingNightSignup.findMany({ where: { sessionId: session.id }, orderBy: { id: "asc" } });
  });
}

export async function leaveQuestingNight(night: string, date: string, userId: string) {
  const session = await prisma.questingNightSession.findUnique({ where: { night_date: { night, date } } });
  if (!session) return;
  if (session.startsAt <= new Date()) throw new Error("Online attendance changes have closed for this session.");
  await prisma.questingNightSignup.deleteMany({ where: { sessionId: session.id, userId } });
}

export async function editQuestingNight(input: { night: string; date: string; questTitle: string; dmId: string | null; tier: Tier | null; status: GameStatus }) {
  const startsAt = questingNightStart(input.night, input.date);
  if (!input.questTitle.trim() || input.questTitle.length > 200) throw new Error("Enter a quest title of up to 200 characters.");
  if (input.dmId && !await prisma.userRole.findUnique({ where: { userId_role: { userId: input.dmId, role: "DM" } } })) {
    throw new Error("Choose a registered DM.");
  }
  return prisma.questingNightSession.upsert({
    where: { night_date: { night: input.night, date: input.date } },
    create: { ...input, questTitle: input.questTitle.trim(), startsAt },
    update: { questTitle: input.questTitle.trim(), dmId: input.dmId, tier: input.tier, status: input.status },
  });
}
