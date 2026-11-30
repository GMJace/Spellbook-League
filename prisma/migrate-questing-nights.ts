import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
async function main() {
  const statements = readFileSync("prisma/questing-nights.sql", "utf8").split(";").map((s) => s.trim()).filter(Boolean);
  await prisma.$transaction(statements.map((sql) => prisma.$executeRawUnsafe(sql)));
  const columns = await prisma.$queryRaw<Array<{ name: string }>>`PRAGMA table_info("QuestingNightSession")`;
  for (const name of ["adventureImagePath", "gameSummary", "themes", "contentAdvisories", "adventureCode", "duration", "source"]) {
    if (!columns.some((column) => column.name === name)) {
      await prisma.$executeRawUnsafe(`ALTER TABLE "QuestingNightSession" ADD COLUMN "${name}" TEXT`);
    }
  }
  console.log("Questing Nights tables and indexes are ready.");
}
main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
