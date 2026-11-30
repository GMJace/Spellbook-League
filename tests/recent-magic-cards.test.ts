import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

test("homepage shows the six latest chest card awards, excluding manual and unredeemed awards", async () => {
  const parent = path.resolve("tmp");
  mkdirSync(parent, { recursive: true });
  const directory = mkdtempSync(path.join(parent, "recent-magic-cards-"));
  const previousUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = `file:${path.join(directory, "test.db").replaceAll("\\", "/")}`;
  writeFileSync(path.join(directory, "test.db"), "");
  let disconnect: (() => Promise<void>) | undefined;
  try {
    execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "db", "push", "--schema", "prisma/schema.prisma", "--skip-generate"], { env: process.env, stdio: "pipe" });
    const { prisma } = await import("../lib/prisma");
    disconnect = () => prisma.$disconnect();
    const { getRecentLootChestCards } = await import("../lib/data");
    assert.deepEqual(await getRecentLootChestCards(), []);
    await prisma.user.create({ data: { id: "owner", name: "Test player", email: "cards@example.invalid" } });
    await prisma.character.create({ data: { id: "character", userId: "owner", name: "Test agent", class1Name: "Wizard", class1Level: 1 } });
    for (const source of ["redeemed", "unredeemed", "no-code"]) {
      await prisma.game.create({ data: {
        id: source, title: "Test quest", adventureCode: "TEST", datePlayed: new Date(), tier: "TIER_1",
        status: "COMPLETED", rewardsSummary: "", consequencesSummary: "", sessionNotes: "",
      } });
      await prisma.gameParticipant.create({ data: {
        id: source, gameId: source, userId: "owner", characterId: "character",
        chestCode: source === "no-code" ? null : `CHEST-${source}`,
        chestCodeRedeemedAt: source === "unredeemed" ? null : new Date(),
      } });
    }
    const cardData = { characterId: "character", itemName: "Test treasure", rarity: "Rare", frontImagePath: "/front.png", backImagePath: "/back.png" };
    for (let index = 0; index < 9; index++) await prisma.magicItemCard.create({ data: {
      ...cardData, id: `pull-${index}`, gameParticipantId: "redeemed", createdAt: new Date(Date.UTC(2026, 0, index + 1)),
    } });
    for (const source of ["manual", "unredeemed", "no-code"]) await prisma.magicItemCard.create({ data: {
      ...cardData, id: source, gameParticipantId: source === "manual" ? null : source, createdAt: new Date("2026-12-01T00:00:00Z"),
    } });
    const cards = await getRecentLootChestCards();
    assert.deepEqual(cards.map((card) => card.id), ["pull-8", "pull-7", "pull-6", "pull-5", "pull-4", "pull-3"]);
    assert.deepEqual(Object.keys(cards[0]).sort(), ["id", "itemName", "frontImagePath", "rarity"].sort());
    await prisma.magicItemCard.delete({ where: { id: "pull-8" } });
    assert.deepEqual((await getRecentLootChestCards()).map((card) => card.id), ["pull-7", "pull-6", "pull-5", "pull-4", "pull-3", "pull-2"]);
  } finally {
    await disconnect?.();
    if (previousUrl === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = previousUrl;
    assert.equal(path.dirname(path.resolve(directory)), parent);
    rmSync(directory, { recursive: true, force: true });
  }
});
