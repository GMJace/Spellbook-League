import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
async function main() {
  await prisma.$transaction(async (tx) => {
    const games = await tx.$queryRawUnsafe<Array<{ name: string }>>('PRAGMA table_info("Game")');
    if (!games.some((column) => column.name === "generateLootChestCodes")) {
      await tx.$executeRawUnsafe('ALTER TABLE "Game" ADD COLUMN "generateLootChestCodes" BOOLEAN NOT NULL DEFAULT true');
    }
    const participants = await tx.$queryRawUnsafe<Array<{ name: string }>>('PRAGMA table_info("GameParticipant")');
    if (!participants.some((column) => column.name === "chestTier")) {
      await tx.$executeRawUnsafe('ALTER TABLE "GameParticipant" ADD COLUMN "chestTier" TEXT');
    }
    await tx.$executeRawUnsafe('UPDATE "GameParticipant" SET "chestTier" = (SELECT "tier" FROM "Game" WHERE "Game"."id" = "GameParticipant"."gameId") WHERE "chestCode" IS NOT NULL AND "chestTier" IS NULL');
  });
  console.log("Game loot chest settings and tier snapshots are ready.");
}
main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
