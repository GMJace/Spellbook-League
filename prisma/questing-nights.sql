CREATE TABLE IF NOT EXISTS "QuestingNightSession" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "night" TEXT NOT NULL,
  "date" TEXT NOT NULL,
  "startsAt" DATETIME NOT NULL,
  "questTitle" TEXT NOT NULL DEFAULT 'Quest to be announced',
  "adventureImagePath" TEXT,
  "gameSummary" TEXT,
  "themes" TEXT,
  "contentAdvisories" TEXT,
  "adventureCode" TEXT,
  "duration" TEXT,
  "source" TEXT,
  "dmId" TEXT,
  "tier" TEXT,
  "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
  "generateLootChestCodes" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  FOREIGN KEY ("dmId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "QuestingNightSession_night_date_key" ON "QuestingNightSession"("night", "date");
CREATE INDEX IF NOT EXISTS "QuestingNightSession_startsAt_idx" ON "QuestingNightSession"("startsAt");
CREATE TABLE IF NOT EXISTS "QuestingNightSignup" (
  "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  "sessionId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "joinedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("sessionId") REFERENCES "QuestingNightSession" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "QuestingNightSignup_sessionId_userId_key" ON "QuestingNightSignup"("sessionId", "userId");
