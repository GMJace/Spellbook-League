import { randomInt } from "node:crypto";
import { isRarityAllowedForChest } from "@/lib/loot-chest";
import { withRewardTransaction } from "@/lib/reward-transactions";

class EmptyChestPool extends Error {}

export async function redeemCharacterChest(userId: string, characterId: string, code: string) {
  try {
    return await withRewardTransaction(async (tx) => {
      // Claim the code before drawing, so concurrent submissions cannot award twice.
      const claimed = await tx.gameParticipant.updateMany({
        where: { chestCode: code, userId, characterId, logStatus: "APPROVED", chestCodeRedeemedAt: null, game: { status: "COMPLETED" } },
        data: { chestCodeRedeemedAt: new Date() },
      });
      if (!claimed.count) {
        const existing = await tx.gameParticipant.findFirst({
          where: { chestCode: code, userId, characterId, logStatus: "APPROVED", game: { status: "COMPLETED" } },
          select: { chestCodeRedeemedAt: true },
        });
        return { status: existing?.chestCodeRedeemedAt ? "already-redeemed" : "invalid-code" } as const;
      }
      const participant = await tx.gameParticipant.findUniqueOrThrow({ where: { chestCode: code }, include: { game: true } });
      const tier = participant.chestTier ?? participant.game.tier;
      const definitions = await tx.magicItemCardDefinition.findMany();
      const eligible = definitions.filter((definition) =>
        isRarityAllowedForChest(definition.rarity, tier)
        && definition.frontImagePath.trim() && definition.backImagePath.trim()
        && (definition.limitedEditionLimit === null || definition.awardedCount < definition.limitedEditionLimit),
      );
      if (!eligible.length) throw new EmptyChestPool();
      const definition = eligible[randomInt(eligible.length)];
      const reserved = await tx.magicItemCardDefinition.updateMany({
        where: { id: definition.id, awardedCount: definition.awardedCount },
        data: { awardedCount: { increment: 1 } },
      });
      if (!reserved.count) throw new EmptyChestPool();
      const card = await tx.magicItemCard.create({
        data: {
          definitionId: definition.id,
          characterId,
          gameParticipantId: participant.id,
          itemName: definition.itemName,
          countsAs: definition.countsAs,
          minorProperty: definition.minorProperty,
          rarity: definition.rarity,
          flavorNotes: definition.flavorNotes,
          frontImagePath: definition.frontImagePath,
          backImagePath: definition.backImagePath,
          adventureTitle: participant.game.title,
          limitedEditionNumber: definition.awardedCount + 1,
          limitedEditionLimit: definition.limitedEditionLimit,
          isCarried: false,
        },
      });
      await tx.gameParticipant.update({ where: { id: participant.id }, data: { chestTier: tier } });
      return { status: "redeemed", cardId: card.id } as const;
    });
  } catch (error) {
    if (error instanceof EmptyChestPool) return { status: "no-rewards" } as const;
    throw error;
  }
}
