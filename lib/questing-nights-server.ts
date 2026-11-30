import { randomUUID } from "node:crypto";
import type { Tier, GameStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { normalizeAdventureLookupValue } from "@/lib/adventure-catalog";
import { parseStoredGameSummary } from "@/lib/game-summary";
import { createNotifications } from "@/lib/notifications";
import { withRewardTransaction } from "@/lib/reward-transactions";
import { findQuestingNight, hasQuestingNightTitle, nextQuestingDates, questingNightDetailDefaults, questingNightDetailsHref, questingNightStart, questingNights, QUESTING_SEATS } from "@/lib/questing-nights";

type QuestDetails = { [Key in keyof typeof questingNightDetailDefaults]?: string | null };

export async function getQuestingNightPresentation(session: QuestDetails & { night: string; questTitle: string; tier: Tier | null }, db: Prisma.TransactionClient | typeof prisma = prisma) {
  const matches = await db.adventureCatalog.findMany({
    where: { isActive: true, lookupTitle: normalizeAdventureLookupValue(session.questTitle), ...(session.tier ? { tier: session.tier } : {}) },
    select: { adventureCode: true, adventureImagePath: true, gameSummary: true, duration: true, sourceSheet: true },
    take: 2,
  });
  const catalog = matches.length === 1 ? matches[0] : null;
  const summary = parseStoredGameSummary(catalog?.gameSummary);
  const lines = (value: string) => value.split(/\r?\n/).map((line) => line.trim().replace(/^[•*-]\s*/, "")).filter(Boolean);
  const image = session.adventureImagePath ?? catalog?.adventureImagePath;
  return {
    adventureImagePath: image || findQuestingNight(session.night)!.image,
    isDefaultArtwork: !image,
    catalogArtwork: catalog?.adventureImagePath || findQuestingNight(session.night)!.image,
    gameSummary: session.gameSummary ?? summary.gameSummary,
    themes: lines(session.themes ?? summary.themes.join("\n")),
    contentAdvisories: lines(session.contentAdvisories ?? summary.contentAdvisories.join("\n")),
    adventureCode: session.adventureCode ?? catalog?.adventureCode ?? "",
    duration: session.duration ?? catalog?.duration ?? "",
    source: session.source ?? catalog?.sourceSheet ?? "",
  };
}

export const nightSessionInclude = {
  dm: { select: { id: true, name: true } },
  signups: { orderBy: { id: "asc" as const }, include: { user: { select: { id: true, name: true } } } },
};

export async function getPublicQuestingNightSession(night: string, date: string) {
  try { questingNightStart(night, date); } catch { return null; }
  const session = await prisma.questingNightSession.findUnique({
    where: { night_date: { night, date } }, include: nightSessionInclude,
  });
  return session && hasQuestingNightTitle(session.questTitle) ? session : null;
}

export async function getQuestingNightNotices(now = new Date()) {
  const sessions = await prisma.questingNightSession.findMany({
    where: {
      status: "SCHEDULED",
      startsAt: { gt: now },
      AND: [{ questTitle: { not: "Quest to be announced" } }, { questTitle: { not: "" } }],
      OR: questingNights.map(({ slug }) => ({ night: slug, date: { in: nextQuestingDates(slug, now) } })),
    },
    select: { night: true, date: true, startsAt: true, questTitle: true, dm: { select: { name: true } } },
    orderBy: [{ startsAt: "asc" }, { questTitle: "asc" }],
  });
  return sessions.filter((session) => hasQuestingNightTitle(session.questTitle)).map((session) => ({
    href: questingNightDetailsHref(session.night, session.date),
    title: session.questTitle,
    gm: session.dm?.name ?? "DM to be announced",
    dateTime: session.startsAt.toISOString(),
  }));
}

export async function getUpcomingNightSessions(night: string, now = new Date()) {
  const dates = nextQuestingDates(night, now);
  const saved = await prisma.questingNightSession.findMany({ where: { night, date: { in: dates } }, include: nightSessionInclude });
  return dates.map((date) => saved.find((session) => session.date === date) ?? {
    ...questingNightDetailDefaults,
    generateLootChestCodes: false,
    id: null, night, date, startsAt: questingNightStart(night, date), questTitle: "Quest to be announced",
    dmId: null, dm: null, tier: null, status: "SCHEDULED" as const, signups: [],
  });
}

export async function joinQuestingNight(night: string, date: string, userId: string, admin = false) {
  const startsAt = questingNightStart(night, date);
  if (startsAt <= new Date()) throw new Error("Signup has closed for this session.");
  if (!admin && !nextQuestingDates(night).includes(date)) throw new Error("Choose one of the next three scheduled dates.");
  const player = await prisma.userRole.findUnique({ where: { userId_role: { userId, role: "PLAYER" } } });
  if (!player) throw new Error("Only registered players can join these sessions.");
  const now = Date.now();
  // Short, atomic writes avoid SQLite read-to-write lock upgrades between
  // concurrent interactive transactions. Unique indexes arbitrate duplicates.
  await prisma.$executeRaw`
    INSERT INTO "QuestingNightSession" ("id", "night", "date", "startsAt", "createdAt", "updatedAt")
    VALUES (${randomUUID()}, ${night}, ${date}, ${startsAt.getTime()}, ${now}, ${now})
    ON CONFLICT ("night", "date") DO NOTHING
  `;
  const session = await prisma.questingNightSession.findUniqueOrThrow({ where: { night_date: { night, date } } });
  if (session.status !== "SCHEDULED") throw new Error("This session is not open for signup.");
  // Recheck eligibility, cancellation, and the start cutoff inside the insert
  // itself, rather than trusting the earlier reads while an admin may edit.
  await prisma.$executeRaw`
    INSERT INTO "QuestingNightSignup" ("sessionId", "userId", "joinedAt")
    SELECT "id", ${userId}, ${Date.now()} FROM "QuestingNightSession"
    WHERE "id" = ${session.id} AND "status" = 'SCHEDULED' AND "startsAt" > ${Date.now()}
      AND EXISTS (SELECT 1 FROM "UserRole" WHERE "userId" = ${userId} AND "role" = 'PLAYER')
    ON CONFLICT ("sessionId", "userId") DO NOTHING
  `;
  const queue = await prisma.questingNightSignup.findMany({ where: { sessionId: session.id }, orderBy: { id: "asc" } });
  if (!queue.some((signup) => signup.userId === userId)) throw new Error("This signup is no longer available. Refresh the page and try again.");
  // The first six entries are seated; all remaining entries are waitlisted.
  return queue;
}

export async function leaveQuestingNight(night: string, date: string, userId: string) {
  const session = await prisma.questingNightSession.findUnique({ where: { night_date: { night, date } } });
  if (!session) return;
  if (session.startsAt <= new Date()) throw new Error("Online attendance changes have closed for this session.");
  await prisma.questingNightSignup.deleteMany({ where: { sessionId: session.id, userId } });
}

export async function editQuestingNight(input: QuestDetails & { night: string; date: string; questTitle: string; dmId: string | null; tier: Tier | null; status: GameStatus; generateLootChestCodes?: boolean }) {
  const startsAt = questingNightStart(input.night, input.date);
  if (!input.questTitle.trim() || input.questTitle.length > 200) throw new Error("Enter a quest title of up to 200 characters.");
  if (input.dmId && !await prisma.userRole.findUnique({ where: { userId_role: { userId: input.dmId, role: "DM" } } })) {
    throw new Error("Choose a registered DM.");
  }
  const { night, date, ...values } = input;
  return withRewardTransaction(async (tx) => {
    const previous = await tx.questingNightSession.findUnique({ where: { night_date: { night, date } }, select: { status: true, generateLootChestCodes: true } });
    const session = await tx.questingNightSession.upsert({
      where: { night_date: { night: input.night, date: input.date } },
      create: { ...input, questTitle: input.questTitle.trim(), startsAt },
      update: { ...values, questTitle: input.questTitle.trim() },
    });
    if (session.status === "COMPLETED" && session.generateLootChestCodes && (!session.dmId || !session.tier)) {
      throw new Error("Choose a DM and adventure tier before completing a quest with loot chest rewards.");
    }
    await tx.game.updateMany({
      where: { questingNightSessionId: session.id },
      data: { status: session.status, generateLootChestCodes: session.generateLootChestCodes, ...(session.tier ? { tier: session.tier } : {}) },
    });
    if (session.status === "COMPLETED" && session.generateLootChestCodes && (previous?.status !== "COMPLETED" || !previous.generateLootChestCodes)) {
      const seats = await tx.questingNightSignup.findMany({ where: { sessionId: session.id }, orderBy: { id: "asc" }, take: QUESTING_SEATS });
      await createNotifications(tx, seats.map((seat) => ({
        userId: seat.userId, type: "GAME_LOGGED" as const,
        title: `Completed quest: ${session.questTitle}`,
        body: "Accept this completed quest into one of your character logs to receive your Loot Chest Code.",
        actionLabel: "Accept completed quest", actionHref: questingNightDetailsHref(night, date),
      })));
    }
    return session;
  });
}
