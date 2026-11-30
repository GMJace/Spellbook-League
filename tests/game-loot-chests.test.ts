import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { CHEST_MAX_RARITY, isRarityAllowedForChest } from "../lib/loot-chest";

test("chest rarity limits follow adventure tiers", () => {
  const rarities = ["Common", "Uncommon", "Rare", "Very Rare", "Legendary", "Artifact", "unknown"];
  for (const [index, tier] of (["TIER_1", "TIER_2", "TIER_3", "TIER_4"] as const).entries()) {
    assert.equal(CHEST_MAX_RARITY[tier], rarities[index + 1]);
    for (const [rank, rarity] of rarities.entries()) assert.equal(isRarityAllowedForChest(rarity, tier), rank <= index + 1);
  }
});

test("acceptance issues one tier-locked code only for enabled completed games, and edits preserve it", async () => {
  const directory = mkdtempSync(path.join(tmpdir(), "spellbook-game-chests-"));
  const previousUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = `file:${path.join(directory, "test.db").replaceAll("\\", "/")}`;
  writeFileSync(path.join(directory, "test.db"), "");
  let disconnect: (() => Promise<void>) | undefined;
  try {
    execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "db", "push", "--schema", "prisma/schema.prisma", "--skip-generate"], { env: process.env, stdio: "pipe" });
    const { prisma } = await import("../lib/prisma");
    disconnect = () => prisma.$disconnect();
    await prisma.user.create({ data: { id: "player", name: "Player", email: "chest@example.invalid" } });
    await prisma.character.create({ data: { id: "character", userId: "player", name: "Agent", class1Name: "Wizard", class1Level: 20 } });
    await prisma.game.create({ data: { id: "legacy", title: "Legacy quest", adventureCode: "LEGACY", datePlayed: new Date(), tier: "TIER_2", status: "COMPLETED", rewardsSummary: "0", consequencesSummary: "", sessionNotes: "" } });
    await prisma.gameParticipant.create({ data: { id: "legacy", gameId: "legacy", userId: "player", characterId: "character", chestCode: "CHEST-LEGACY" } });
    await prisma.$executeRawUnsafe('ALTER TABLE "Game" DROP COLUMN "generateLootChestCodes"');
    await prisma.$executeRawUnsafe('ALTER TABLE "GameParticipant" DROP COLUMN "chestTier"');
    for (let repeat = 0; repeat < 2; repeat++) execFileSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "prisma/migrate-game-loot-chests.ts"], { env: process.env, stdio: "pipe" });
    assert.equal((await prisma.game.findUniqueOrThrow({ where: { id: "legacy" } })).generateLootChestCodes, true);
    assert.equal((await prisma.gameParticipant.findUniqueOrThrow({ where: { id: "legacy" } })).chestTier, "TIER_2");
    const { approveCompletedGameLog } = await import("../lib/game-log-approval");
    const { syncDmGameParticipants } = await import("../lib/dm-game-participants");
    const { redeemCharacterChest } = await import("../lib/redeem-loot-chest");
    for (const rarity of ["Common", "Uncommon", "Rare", "Very Rare", "Legendary", "Artifact"]) {
      await prisma.magicItemCardDefinition.create({ data: { itemName: `Card ${rarity}`, rarity, frontImagePath: "/front.png", backImagePath: "/back.png" } });
    }
    await prisma.magicItemCardDefinition.create({ data: { id: "sold-out", itemName: "Sold out", rarity: "Common", frontImagePath: "/front.png", backImagePath: "/back.png", limitedEditionLimit: 1, awardedCount: 1 } });
    const log = { downtimeDaysAwarded: 10, rewardsSummary: "0" };
    for (const [index, tier] of (["TIER_1", "TIER_2", "TIER_3", "TIER_4", "TIER_1", "TIER_1"] as const).entries()) {
      const id = `game-${index}`;
      await prisma.game.create({ data: { id, title: id, adventureCode: id, datePlayed: new Date(), tier, status: index === 5 ? "SCHEDULED" : "COMPLETED", generateLootChestCodes: index !== 4, rewardsSummary: "0", consequencesSummary: "", sessionNotes: "" } });
      await prisma.gameParticipant.create({ data: { id, gameId: id, userId: "player", characterId: "character", logStatus: "PENDING" } });
      const input = { userId: "player", characterId: "character", participantId: id, log };
      assert.equal(await approveCompletedGameLog({ ...input, userId: "not-owner" }), null);
      assert.equal(await approveCompletedGameLog({ ...input, characterId: "not-character" }), null);
      assert.equal(await approveCompletedGameLog(input), index === 5 ? null : id);
      const participant = await prisma.gameParticipant.findUniqueOrThrow({ where: { id } });
      if (index < 4) {
        assert.match(participant.chestCode!, /^CHEST-(?:[A-Z2-9]{4}-){2}[A-Z2-9]{4}$/);
        assert.equal(participant.chestTier, tier);
        assert.equal(await approveCompletedGameLog(input), null);
        await prisma.game.update({ where: { id }, data: { tier: "TIER_4", generateLootChestCodes: false } });
        await prisma.$transaction((tx) => syncDmGameParticipants(tx, id, [{ userId: "player", characterId: "character" }], { logStatus: "PENDING", approvedAt: null, logRewardsSummary: "Changed", logMagicItemsAwarded: "", logConsumablesAwarded: "", logSpellbookAwarded: "", logSessionNotes: "" }));
        const edited = await prisma.gameParticipant.findUniqueOrThrow({ where: { id } });
        assert.equal(edited.chestCode, participant.chestCode);
        assert.equal(edited.chestTier, tier);
        assert.equal(edited.logStatus, "APPROVED");
        assert.equal(edited.logDowntimeDaysAwarded, 10);
        assert.equal((await redeemCharacterChest("wrong-owner", "character", participant.chestCode!)).status, "invalid-code");
        assert.equal((await redeemCharacterChest("player", "wrong-character", participant.chestCode!)).status, "invalid-code");
        const results = await Promise.all(Array.from({ length: index === 0 ? 5 : 1 }, () => redeemCharacterChest("player", "character", participant.chestCode!)));
        assert.equal(results.filter((result) => result.status === "redeemed").length, 1);
        const awards = await prisma.magicItemCard.findMany({ where: { gameParticipantId: id } });
        assert.equal(awards.length, 1);
        assert.equal(isRarityAllowedForChest(awards[0].rarity, tier), true, "Redemption uses the issued tier despite later game or character level changes");
        assert.notEqual(awards[0].definitionId, "sold-out");
        assert.equal(awards[0].adventureTitle, id);
        assert.equal(awards[0].characterId, "character");
        assert.equal((await redeemCharacterChest("player", "character", participant.chestCode!)).status, "already-redeemed");
      } else assert.equal(participant.chestCode, null);
    }
    const codes = await prisma.gameParticipant.findMany({ where: { chestCode: { not: null } }, select: { chestCode: true } });
    assert.equal(new Set(codes.map((entry) => entry.chestCode)).size, 5);
    assert.equal((await prisma.magicItemCardDefinition.findUniqueOrThrow({ where: { id: "sold-out" } })).awardedCount, 1);
    assert.equal(await prisma.magicItemCard.count(), 4);
    await prisma.magicItemCardDefinition.deleteMany();
    assert.equal((await redeemCharacterChest("player", "character", "CHEST-LEGACY")).status, "no-rewards");
    assert.equal((await prisma.gameParticipant.findUniqueOrThrow({ where: { id: "legacy" } })).chestCodeRedeemedAt, null, "Empty pools do not consume a code");
    await prisma.magicItemCardDefinition.create({ data: { itemName: "Retry reward", rarity: "Uncommon", frontImagePath: "/front.png", backImagePath: "/back.png", limitedEditionLimit: 1 } });
    assert.equal((await redeemCharacterChest("player", "character", "CHEST-LEGACY")).status, "redeemed");
    const retry = await prisma.magicItemCard.findFirstOrThrow({ where: { gameParticipantId: "legacy" } });
    assert.equal(retry.limitedEditionNumber, 1);
    assert.equal(retry.limitedEditionLimit, 1);
  } finally {
    await disconnect?.();
    if (previousUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousUrl;
    rmSync(directory, { recursive: true, force: true });
  }
});
