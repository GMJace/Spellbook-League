import { chestAwardForGame } from "@/lib/loot-chest";
import { withRewardTransaction } from "@/lib/reward-transactions";

export async function approveCompletedGameLog(input: {
  userId: string;
  characterId: string;
  participantId: string;
  log: { downtimeDaysAwarded: number; rewardsSummary: string; magicItemsAwarded?: string; consumablesAwarded?: string; spellbookAwarded?: string; sessionNotes?: string };
}) {
  return withRewardTransaction(async (tx) => {
    const participant = await tx.gameParticipant.findFirst({
      where: { id: input.participantId, characterId: input.characterId, userId: input.userId, logStatus: "PENDING", game: { status: "COMPLETED" } },
      include: { game: true },
    });
    if (!participant) return null;
    const updated = await tx.gameParticipant.updateMany({
      where: { id: participant.id, logStatus: "PENDING" },
      data: {
        logStatus: "APPROVED",
        approvedAt: new Date(),
        ...chestAwardForGame(participant.game, participant),
        logDowntimeDaysAwarded: input.log.downtimeDaysAwarded,
        logRewardsSummary: input.log.rewardsSummary,
        logMagicItemsAwarded: input.log.magicItemsAwarded ?? "",
        logConsumablesAwarded: input.log.consumablesAwarded ?? "",
        logSpellbookAwarded: input.log.spellbookAwarded ?? "",
        logSessionNotes: input.log.sessionNotes ?? "",
      },
    });
    return updated.count ? participant.gameId : null;
  });
}
