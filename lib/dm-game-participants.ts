import type { Prisma } from "@prisma/client";

export async function syncDmGameParticipants(
  tx: Prisma.TransactionClient,
  gameId: string,
  participants: Array<{ userId: string; characterId: string | null }>,
  logData: { logStatus: "PENDING" | "APPROVED"; approvedAt: null; logRewardsSummary: string | null; logMagicItemsAwarded: string | null; logConsumablesAwarded: string | null; logSpellbookAwarded: string | null; logSessionNotes: string | null },
) {
  const existing = await tx.gameParticipant.findMany({ where: { gameId } });
  const retained = new Set<string>();
  for (const requested of participants) {
    const current = existing.find((entry) => !retained.has(entry.id) && entry.userId === requested.userId && entry.characterId === requested.characterId)
      ?? existing.find((entry) => !retained.has(entry.id) && entry.userId === requested.userId && entry.characterId === null);
    if (current) {
      retained.add(current.id);
      // Accepted logs and chest awards survive ordinary edits to the DM's game.
      const accepted = current.approvedAt !== null || current.chestCode !== null;
      await tx.gameParticipant.update({ where: { id: current.id }, data: { characterId: requested.characterId, ...(accepted ? {} : logData) } });
    } else {
      const created = await tx.gameParticipant.create({ data: { gameId, ...requested, ...logData } });
      retained.add(created.id);
    }
  }
  await tx.gameParticipant.deleteMany({ where: { gameId, id: { notIn: [...retained] } } });
}
