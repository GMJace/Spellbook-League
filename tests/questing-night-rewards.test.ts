import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

test("completed Questing Nights issue one tiered chest per seated player's accepted character", async () => {
  const directory = mkdtempSync(path.join(tmpdir(), "spellbook-night-rewards-"));
  const previousUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = `file:${path.join(directory, "test.db").replaceAll("\\", "/")}`;
  writeFileSync(path.join(directory, "test.db"), "");
  let disconnect: (() => Promise<void>) | undefined;
  try {
    execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "db", "push", "--schema", "prisma/schema.prisma", "--skip-generate"], { env: process.env, stdio: "pipe" });
    const { prisma } = await import("../lib/prisma");
    disconnect = () => prisma.$disconnect();
    const [gameSchema] = await prisma.$queryRawUnsafe<Array<{ sql: string }>>("SELECT sql FROM sqlite_master WHERE type='table' AND name='Game'");
    const legacyGameSql = gameSchema.sql.split("\n").filter((line) => !line.includes('"questingNightSessionId"') && !line.includes('"Game_questingNightSessionId_fkey"')).join("\n").replace(/,\s*\)$/, "\n)");
    await prisma.$executeRawUnsafe('DROP TABLE "Game"');
    await prisma.$executeRawUnsafe(legacyGameSql);
    await prisma.$executeRawUnsafe('ALTER TABLE "QuestingNightSession" DROP COLUMN "generateLootChestCodes"');
    for (let repeat = 0; repeat < 2; repeat++) execFileSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "prisma/migrate-questing-nights.ts"], { env: process.env, stdio: "pipe" });
    await prisma.user.create({ data: { id: "dm", name: "Weaver", email: "night-weaver@example.invalid", roles: { create: { role: "DM" } } } });
    for (let index = 0; index < 8; index++) {
      await prisma.user.create({ data: { id: `player-${index}`, name: `Player ${index}`, email: `night-reward-${index}@example.invalid`, roles: { create: { role: "PLAYER" } } } });
      await prisma.character.create({ data: { id: `agent-${index}`, userId: `player-${index}`, name: `Agent ${index}`, class1Name: "Wizard", class1Level: 20 } });
    }
    await prisma.character.create({ data: { id: "other-agent", userId: "player-0", name: "Other Agent", class1Name: "Wizard", class1Level: 1 } });
    const { nextQuestingDates } = await import("../lib/questing-nights");
    const { editQuestingNight, joinQuestingNight } = await import("../lib/questing-nights-server");
    const { acceptCompletedQuestingNight } = await import("../lib/questing-night-rewards");
    const { redeemCharacterChest } = await import("../lib/redeem-loot-chest");
    const date = nextQuestingDates("wednesday")[0];
    const settings = { night: "wednesday", date, questTitle: "Reward Night", adventureCode: "NIGHT-01", dmId: "dm", tier: "TIER_2" as const, generateLootChestCodes: true };
    await editQuestingNight({ ...settings, status: "SCHEDULED" });
    for (let index = 0; index < 7; index++) await joinQuestingNight("wednesday", date, `player-${index}`);
    await assert.rejects(acceptCompletedQuestingNight("wednesday", date, "player-0", "agent-0"), /not available/);
    await assert.rejects(editQuestingNight({ ...settings, dmId: null, status: "COMPLETED" }), /Choose a DM/);
    assert.equal((await prisma.questingNightSession.findUniqueOrThrow({ where: { night_date: { night: "wednesday", date } } })).status, "SCHEDULED", "Invalid completion rolls back");
    await editQuestingNight({ ...settings, status: "COMPLETED" });
    assert.equal(await prisma.notification.count(), 6, "Only seated players receive completion notifications");
    await editQuestingNight({ ...settings, status: "COMPLETED" });
    assert.equal(await prisma.notification.count(), 6, "Ordinary edits do not repeat completion notifications");
    await assert.rejects(acceptCompletedQuestingNight("wednesday", date, "player-6", "agent-6"), /Waitlisted/);
    await assert.rejects(acceptCompletedQuestingNight("wednesday", date, "player-7", "agent-7"), /Only seated/);
    await assert.rejects(acceptCompletedQuestingNight("wednesday", date, "player-0", "agent-1"), /one of your characters/);
    const accepts = await Promise.all(Array.from({ length: 4 }, () => acceptCompletedQuestingNight("wednesday", date, "player-0", "agent-0")));
    assert.equal(new Set(accepts.map((entry) => entry.gameId)).size, 1);
    assert.equal((await acceptCompletedQuestingNight("wednesday", date, "player-0", "other-agent")).characterId, "agent-0", "Repeated acceptance cannot move or duplicate the reward");
    await acceptCompletedQuestingNight("wednesday", date, "player-1", "agent-1");
    assert.equal(await prisma.game.count(), 1);
    assert.equal(await prisma.gameParticipant.count(), 2);
    const game = await prisma.game.findFirstOrThrow();
    assert.equal(game.adventureCode, "NIGHT-01");
    assert.equal(game.tier, "TIER_2");
    const participant = await prisma.gameParticipant.findFirstOrThrow({ where: { userId: "player-0" } });
    assert.equal(participant.logStatus, "APPROVED");
    assert.equal(participant.chestTier, "TIER_2");
    assert.ok(participant.chestCode);
    assert.equal(participant.logDowntimeDaysAwarded, 10);
    await prisma.magicItemCardDefinition.create({ data: { itemName: "Night reward", rarity: "Rare", frontImagePath: "/front.png", backImagePath: "/back.png" } });
    assert.equal((await redeemCharacterChest("player-0", "agent-0", participant.chestCode!)).status, "redeemed");
    await editQuestingNight({ ...settings, generateLootChestCodes: false, status: "COMPLETED" });
    assert.equal((await prisma.game.findFirstOrThrow()).generateLootChestCodes, false);
    await assert.rejects(acceptCompletedQuestingNight("wednesday", date, "player-2", "agent-2"), /not available/);
    assert.equal((await prisma.gameParticipant.findUniqueOrThrow({ where: { id: participant.id } })).chestCode, participant.chestCode);
    await editQuestingNight({ ...settings, status: "CANCELLED" });
    await assert.rejects(acceptCompletedQuestingNight("wednesday", date, "player-2", "agent-2"), /not available/);
    assert.equal((await prisma.game.findFirstOrThrow()).status, "CANCELLED");
  } finally {
    await disconnect?.();
    if (previousUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousUrl;
    rmSync(directory, { recursive: true, force: true });
  }
});
