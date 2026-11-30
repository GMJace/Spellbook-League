import { randomBytes } from "node:crypto";
import type { Tier } from "@prisma/client";

export const CHEST_MAX_RARITY: Record<Tier, string> = {
  TIER_1: "Uncommon",
  TIER_2: "Rare",
  TIER_3: "Very Rare",
  TIER_4: "Legendary",
};

export function isRarityAllowedForChest(rarity: string, tier: Tier) {
  const rarities = ["common", "uncommon", "rare", "very rare", "legendary"];
  const rank = rarities.indexOf(rarity.trim().toLowerCase().replace(/\s+/g, " "));
  return rank >= 0 && rank <= rarities.indexOf(CHEST_MAX_RARITY[tier].toLowerCase());
}

export function chestAwardForGame(
  game: { generateLootChestCodes: boolean; tier: Tier },
  existing: { chestCode: string | null; chestTier: Tier | null },
) {
  if (existing.chestCode) return { chestCode: existing.chestCode, chestTier: existing.chestTier ?? game.tier };
  return game.generateLootChestCodes
    ? { chestCode: generateChestCode(), chestTier: game.tier }
    : { chestCode: null, chestTier: null };
}

const CHEST_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CHEST_CODE_LENGTH = 12;

export function generateChestCode() {
  const bytes = randomBytes(CHEST_CODE_LENGTH);
  const code = Array.from(bytes, (byte) => CHEST_CODE_ALPHABET[byte % CHEST_CODE_ALPHABET.length]).join("");

  return `CHEST-${code.match(/.{1,4}/g)?.join("-") ?? code}`;
}
