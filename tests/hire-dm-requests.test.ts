import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

test("hiring sends the supplied Discord handle only to a listed DM and rejects invalid requests", async () => {
  const directory = mkdtempSync(path.join(tmpdir(), "spellbook-hire-dm-"));
  const previousUrl = process.env.DATABASE_URL;
  const previousCwd = process.cwd();
  process.env.DATABASE_URL = `file:${path.join(directory, "test.db").replaceAll("\\", "/")}`;
  writeFileSync(path.join(directory, "test.db"), "");
  let disconnect: (() => Promise<void>) | undefined;
  try {
    execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "db", "push", "--schema", "prisma/schema.prisma", "--skip-generate"], { env: process.env, stdio: "pipe" });
    mkdirSync(path.join(directory, "data"));
    writeFileSync(path.join(directory, "data", "pro-dm-roster.json"), JSON.stringify([
      { userId: "listed", isListed: true },
      { userId: "unlisted", isListed: false },
      { userId: "player", isListed: true },
    ]));
    process.chdir(directory);
    const { prisma } = await import("../lib/prisma");
    disconnect = () => prisma.$disconnect();
    for (const id of ["listed", "unlisted", "player"]) {
      await prisma.user.create({ data: { id, name: id, email: `${id}@example.invalid`, roles: { create: { role: id === "player" ? "PLAYER" : "DM" } } } });
    }
    const { sendDmHireRequest } = await import("../lib/hire-dm-requests");
    assert.equal((await sendDmHireRequest("listed", "  @table.contact  ")).success, true);
    const notification = await prisma.notification.findFirstOrThrow();
    assert.equal(notification.userId, "listed");
    assert.equal(notification.type, "PRO_DM_ROSTER");
    assert.equal(notification.isRead, false);
    assert.deepEqual(JSON.parse(notification.detailsJson), [{ label: "Discord handle", value: "@table.contact" }]);
    for (const id of ["unlisted", "player", "missing"]) assert.equal((await sendDmHireRequest(id, "@contact")).success, false);
    for (const handle of [" ", "x".repeat(101), "bad\nhandle"]) assert.equal((await sendDmHireRequest("listed", handle)).success, false);
    assert.equal(await prisma.notification.count(), 1);
  } finally {
    await disconnect?.();
    process.chdir(previousCwd);
    if (previousUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousUrl;
    rmSync(directory, { recursive: true, force: true });
  }
});
