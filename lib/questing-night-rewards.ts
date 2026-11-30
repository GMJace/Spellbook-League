import { chestAwardForGame } from "@/lib/loot-chest";
import { getQuestingNightPresentation } from "@/lib/questing-nights-server";
import { QUESTING_SEATS, questingNightStart } from "@/lib/questing-nights";
import { serializeGameSummarySections } from "@/lib/game-summary";
import { withRewardTransaction } from "@/lib/reward-transactions";

export async function acceptCompletedQuestingNight(night: string, date: string, userId: string, characterId: string) {
  questingNightStart(night, date);
  return withRewardTransaction(async (tx) => {
    // Serialize acceptance for this night before reading or creating its shared game record.
    const locked = await tx.questingNightSession.updateMany({ where: { night, date }, data: { updatedAt: new Date() } });
    if (!locked.count) throw new Error("This quest was not found.");
    const session = await tx.questingNightSession.findUniqueOrThrow({
      where: { night_date: { night, date } },
      include: { signups: { orderBy: { id: "asc" }, take: QUESTING_SEATS } },
    });
    if (session.status !== "COMPLETED" || !session.generateLootChestCodes) throw new Error("Loot chest rewards are not available for this quest.");
    if (!session.signups.some((signup) => signup.userId === userId)) throw new Error("Only seated players can accept this completed quest. Waitlisted players are not eligible.");
    if (!session.dmId || !session.tier) throw new Error("The quest needs a DM and adventure tier before rewards can be accepted.");
    const player = await tx.userRole.findUnique({ where: { userId_role: { userId, role: "PLAYER" } } });
    if (!player) throw new Error("A player account is required.");
    const existing = await tx.gameParticipant.findFirst({ where: { userId, game: { questingNightSessionId: session.id } } });
    if (existing?.characterId) return { characterId: existing.characterId, gameId: existing.gameId };
    const character = await tx.character.findFirst({ where: { id: characterId, userId }, select: { id: true } });
    if (!character) throw new Error("Choose one of your characters to accept this quest.");
    const details = await getQuestingNightPresentation(session, tx);
    const game = await tx.game.upsert({
      where: { questingNightSessionId: session.id },
      update: {},
      create: {
        questingNightSessionId: session.id,
        dmId: session.dmId,
        title: session.questTitle,
        adventureCode: details.adventureCode || `NIGHT-${night}-${date}`,
        source: details.source,
        gameSummary: serializeGameSummarySections(details),
        adventureImagePath: details.adventureImagePath,
        datePlayed: session.startsAt,
        tier: session.tier,
        duration: details.duration,
        status: "COMPLETED",
        generateLootChestCodes: true,
        downtimeDaysAwarded: 10,
        rewardsSummary: "0 GP",
        consequencesSummary: "",
        sessionNotes: "Completed Questing Night.",
      },
    });
    await tx.gameParticipant.create({
      data: {
        gameId: game.id, userId, characterId: character.id,
        logStatus: "APPROVED", approvedAt: new Date(), logDowntimeDaysAwarded: 10,
        ...chestAwardForGame({ generateLootChestCodes: true, tier: session.tier }, { chestCode: null, chestTier: null }),
      },
    });
    return { characterId: character.id, gameId: game.id };
  });
}
