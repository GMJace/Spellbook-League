import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { build } from "esbuild";
import { nextQuestingDates, questingNightStart, QUESTING_SEATS } from "../lib/questing-nights";

test("weekly dates respect Alberta's permanent time, historical DST, UTC date changes, and today's cutoff", () => {
  assert.equal(questingNightStart("wednesday", "2027-01-06").toISOString(), "2027-01-07T01:00:00.000Z");
  assert.equal(questingNightStart("wednesday", "2027-07-07").toISOString(), "2027-07-08T01:00:00.000Z");
  assert.equal(questingNightStart("wednesday", "2027-03-10").toISOString(), "2027-03-11T01:00:00.000Z");
  assert.equal(questingNightStart("wednesday", "2027-03-17").toISOString(), "2027-03-18T01:00:00.000Z");
  assert.equal(questingNightStart("wednesday", "2027-11-03").toISOString(), "2027-11-04T01:00:00.000Z");
  assert.equal(questingNightStart("wednesday", "2027-11-10").toISOString(), "2027-11-11T01:00:00.000Z");
  assert.equal(questingNightStart("wednesday", "2026-03-04").toISOString(), "2026-03-05T02:00:00.000Z");
  assert.equal(questingNightStart("wednesday", "2026-03-11").toISOString(), "2026-03-12T01:00:00.000Z");
  assert.deepEqual(nextQuestingDates("wednesday", new Date("2027-01-07T00:59:00Z")), ["2027-01-06", "2027-01-13", "2027-01-20"]);
  assert.deepEqual(nextQuestingDates("wednesday", new Date("2027-01-07T01:00:00Z")), ["2027-01-13", "2027-01-20", "2027-01-27"]);
  assert.throws(() => questingNightStart("friday", "2027-01-06"));
  assert.throws(() => questingNightStart("wednesday", "2027-02-31"));
  assert.throws(() => nextQuestingDates("unknown"));
});

test("persistent signups enforce six seats, FIFO waitlists, duplicate prevention, roles, session status, and admin-only editing", async () => {
  const parent = path.resolve("tmp");
  mkdirSync(parent, { recursive: true });
  const directory = mkdtempSync(path.join(parent, "questing-night-test-"));
  const previousUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = `file:${path.join(directory, "test.db").replaceAll("\\", "/")}`;
  writeFileSync(path.join(directory, "test.db"), "");
  let disconnect: (() => Promise<void>) | undefined;
  try {
    execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "db", "push", "--schema", "prisma/schema.prisma", "--skip-generate"], { env: process.env, stdio: "pipe" });
    const { prisma } = await import("../lib/prisma");
    disconnect = () => prisma.$disconnect();
    // Exercise the deployable additive migration, including repeat runs.
    await prisma.$executeRawUnsafe('DROP TABLE "QuestingNightSignup"');
    await prisma.$executeRawUnsafe('DROP TABLE "QuestingNightSession"');
    const legacySql = readFileSync("prisma/questing-nights.sql", "utf8").replace(/^\s*"(?:adventureImagePath|gameSummary|themes|contentAdvisories|adventureCode|duration|source)" TEXT,\r?\n/gm, "");
    await prisma.$transaction(legacySql.split(";").map((s) => s.trim()).filter(Boolean).map((s) => prisma.$executeRawUnsafe(s)));
    for (let repeat = 0; repeat < 2; repeat++) execFileSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "prisma/migrate-questing-nights.ts"], { env: process.env, stdio: "pipe" });
    const columns = await prisma.$queryRawUnsafe<Array<{ name: string }>>('PRAGMA table_info("QuestingNightSession")');
    assert.ok(columns.some((column) => column.name === "gameSummary"));
    for (let i = 0; i < 9; i++) await prisma.user.create({ data: {
      id: `player-${i}`, name: `Player ${i}`, email: `night-${i}@example.invalid`, roles: { create: { role: "PLAYER" } },
    } });
    await prisma.user.create({ data: { id: "dm-only", name: "DM", email: "night-dm@example.invalid", roles: { create: { role: "DM" } } } });
    const { joinQuestingNight, leaveQuestingNight, editQuestingNight, getUpcomingNightSessions, getQuestingNightNotices, getPublicQuestingNightSession, getQuestingNightPresentation } = await import("../lib/questing-nights-server");
    const date = nextQuestingDates("wednesday")[0];
    const initial = await getUpcomingNightSessions("wednesday");
    assert.equal(initial.length, 3);
    assert.equal(await prisma.questingNightSession.count(), 0, "Reading a public page must not create records");
    assert.equal(await getPublicQuestingNightSession("wednesday", date), null);
    assert.equal(await getPublicQuestingNightSession("unknown", date), null);
    assert.equal(await getPublicQuestingNightSession("friday", date), null);
    await assert.rejects(joinQuestingNight("wednesday", date, "dm-only"), /registered players/);
    await assert.rejects(joinQuestingNight("wednesday", "2000-01-05", "player-0"), /closed/);
    for (let i = 0; i < 6; i++) await joinQuestingNight("wednesday", date, `player-${i}`);
    await Promise.all([joinQuestingNight("wednesday", date, "player-6"), joinQuestingNight("wednesday", date, "player-7")]);
    await Promise.all(Array.from({ length: 4 }, () => joinQuestingNight("wednesday", date, "player-7")));
    let session = (await getUpcomingNightSessions("wednesday"))[0];
    assert.equal(session.signups.length, 8);
    assert.equal(await getPublicQuestingNightSession("wednesday", date), null, "Untitled sessions do not have a public details page");
    assert.equal(session.signups.slice(0, QUESTING_SEATS).length, 6);
    const firstWaiting = session.signups[6].userId;
    await leaveQuestingNight("wednesday", date, "player-0");
    session = (await getUpcomingNightSessions("wednesday"))[0];
    assert.equal(session.signups[5].userId, firstWaiting, "Next waiting player moves into the vacated seat");
    assert.equal(session.signups.slice(6).length, 1);
    await editQuestingNight({ night: "wednesday", date, questTitle: "Test quest", dmId: "dm-only", tier: "TIER_2", status: "CANCELLED" });
    await assert.rejects(joinQuestingNight("wednesday", date, "player-8"), /not open/);
    await assert.rejects(editQuestingNight({ night: "wednesday", date, questTitle: "Invalid DM", dmId: "player-0", tier: null, status: "SCHEDULED" }), /registered DM/);

    const globals = globalThis as typeof globalThis & { nightTestAdmin?: boolean; nightTestPlayer?: string };
    const loadAction = async (entry: string, filename: string) => {
      const outfile = path.join(directory, filename);
      await build({ entryPoints: [entry], outfile, bundle: true, packages: "external", platform: "node", format: "cjs",
        plugins: [{ name: "request-context", setup(bundler) {
          bundler.onResolve({ filter: /^(next\/cache|next\/navigation|@\/lib\/admin|@\/lib\/auth)$/ }, (args) => ({ path: args.path, namespace: "test" }));
          bundler.onLoad({ filter: /.*/, namespace: "test" }, (args) => ({ loader: "js", contents:
            args.path === "@/lib/admin" ? 'export async function requireAdminUser(){if(!globalThis.nightTestAdmin)throw Error("Admin required");return {id:"admin"};}' :
            args.path === "@/lib/auth" ? 'export async function requireRole(){if(!globalThis.nightTestPlayer)throw Error("Player required");return {id:globalThis.nightTestPlayer};}' :
            args.path === "next/navigation" ? 'export function redirect(url){throw Error("REDIRECT:"+url);}' : 'export function revalidatePath(){}',
          }));
        } }],
      });
      return createRequire(import.meta.url)(outfile);
    };
    const { manageQuestingNight } = await loadAction("app/admin/questing-nights/actions.ts", "admin.cjs");
    const form = (values: Record<string, string>) => { const data = new FormData(); for (const [key, value] of Object.entries({ night: "wednesday", date, ...values })) data.set(key, value); return data; };
    globals.nightTestAdmin = false;
    await assert.rejects(manageQuestingNight(form({ intent: "remove", userId: "player-1" })), /Admin required/);
    globals.nightTestAdmin = true;
    await assert.rejects(manageQuestingNight(form({ intent: "save", questTitle: "Admin quest", dmId: "dm-only", tier: "TIER_3", status: "SCHEDULED" })), /REDIRECT:/);
    await assert.rejects(manageQuestingNight(form({ intent: "add", userId: "player-8" })), /REDIRECT:/);
    session = (await getUpcomingNightSessions("wednesday"))[0];
    assert.equal(session.questTitle, "Admin quest");
    assert.equal(session.tier, "TIER_3");
    assert.equal(session.signups.length, 8);
    await assert.rejects(manageQuestingNight(form({ intent: "remove", userId: "player-1" })), /REDIRECT:/);
    const { updateNightSignup } = await loadAction("app/questing-nights/actions.ts", "signup.cjs");
    globals.nightTestPlayer = undefined;
    await assert.rejects(updateNightSignup(form({})), /Player required/);
    globals.nightTestPlayer = "player-2";
    await assert.rejects(updateNightSignup(form({ intent: "leave", userId: "player-3" })), /REDIRECT:/);
    session = (await getUpcomingNightSessions("wednesday"))[0];
    assert.ok(!session.signups.some((s) => s.userId === "player-2"));
    assert.ok(session.signups.some((s) => s.userId === "player-3"), "A player cannot remove another player's signup");
    assert.equal((await getPublicQuestingNightSession("wednesday", date))?.questTitle, "Admin quest");
    globals.nightTestPlayer = "player-3";
    await assert.rejects(updateNightSignup(form({ returnTo: "details" })), (error: Error) => error.message.startsWith(`REDIRECT:/questing-nights/wednesday/${date}?message=`));

    await prisma.adventureCatalog.create({ data: {
      id: "details-module", adventureCode: "CAT-DETAILS", lookupCode: "cat details", title: "Admin quest", lookupTitle: "admin quest", tier: "TIER_3",
      adventureImagePath: "/catalog.png", gameSummary: "Catalog summary", duration: "4 hours", sourceSheet: "https://example.invalid/catalog",
    } });
    session = (await getUpcomingNightSessions("wednesday"))[0];
    assert.equal((await getQuestingNightPresentation(session)).gameSummary, "Catalog summary");
    const saveDetails = (overrides: Record<string, string>) => form({ intent: "save", questTitle: "Admin quest", dmId: "dm-only", tier: "TIER_3", status: "SCHEDULED", ...overrides });
    await assert.rejects(manageQuestingNight(saveDetails({
      artworkMode: "custom", adventureImagePath: "/custom.png", gameSummary: "Custom quest summary", themes: "Mystery\nExploration",
      contentAdvisories: "Fantasy combat", adventureCode: "CUSTOM-01", duration: "3 hours", source: "https://example.invalid/custom",
    })), /REDIRECT:/);
    session = (await getUpcomingNightSessions("wednesday"))[0];
    const edited = await getQuestingNightPresentation(session);
    assert.equal(edited.adventureImagePath, "/custom.png");
    assert.equal(edited.gameSummary, "Custom quest summary");
    assert.deepEqual(edited.themes, ["Mystery", "Exploration"]);
    assert.equal(edited.duration, "3 hours");
    assert.equal(edited.source, "https://example.invalid/custom");
    await assert.rejects(manageQuestingNight(saveDetails({ artworkMode: "banner", gameSummary: "" })), /REDIRECT:/);
    session = (await getUpcomingNightSessions("wednesday"))[0];
    assert.equal((await getQuestingNightPresentation(session)).isDefaultArtwork, true);
    assert.equal((await getQuestingNightPresentation(session)).gameSummary, "", "Clearing a custom summary must not restore the catalog summary");
    const uploadForm = saveDetails({ artworkMode: "custom", adventureImagePath: "" });
    uploadForm.set("artworkUpload", new File([Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+cThsAAAAASUVORK5CYII=", "base64")], "art.png", { type: "image/png" }));
    await assert.rejects(manageQuestingNight(uploadForm), /REDIRECT:/);
    session = (await getUpcomingNightSessions("wednesday"))[0];
    assert.ok(session.adventureImagePath?.startsWith("data:image/png;base64,"));
    await assert.rejects(manageQuestingNight(saveDetails({ artworkMode: "custom", adventureImagePath: "javascript:alert(1)" })), /valid\+image/);
    assert.equal((await getUpcomingNightSessions("wednesday"))[0].adventureImagePath, session.adventureImagePath);

    const boardNow = new Date("2030-01-01T12:00:00Z");
    const wednesdays = nextQuestingDates("wednesday", boardNow, 4);
    const fridays = nextQuestingDates("friday", boardNow);
    const saturdays = nextQuestingDates("saturday", boardNow);
    const schedule = async (night: string, date: string, questTitle: string, status: "SCHEDULED" | "CANCELLED" | "COMPLETED" = "SCHEDULED") =>
      editQuestingNight({ night, date, questTitle, dmId: "dm-only", tier: "TIER_1", status });
    await schedule("wednesday", wednesdays[0], "Wednesday quest");
    await schedule("friday", fridays[0], "Friday quest");
    await schedule("saturday", saturdays[0], "Saturday quest");
    await schedule("wednesday", wednesdays[1], "Cancelled quest", "CANCELLED");
    await schedule("friday", fridays[1], "Completed quest", "COMPLETED");
    await schedule("saturday", saturdays[1], "Quest to be announced");
    await schedule("wednesday", wednesdays[3], "Not yet on signup page");
    await schedule("wednesday", "2029-12-26", "Past quest");
    const notices = await getQuestingNightNotices(boardNow);
    assert.deepEqual(notices.map((notice) => notice.title), ["Wednesday quest", "Friday quest", "Saturday quest"]);
    assert.ok(notices.every((notice) => notice.gm === "DM"));
    assert.equal(notices[0].href, `/questing-nights/wednesday/${wednesdays[0]}`);
    assert.equal(notices[0].dateTime, questingNightStart("wednesday", wednesdays[0]).toISOString());
    delete globals.nightTestAdmin;
    delete globals.nightTestPlayer;
  } finally {
    await disconnect?.();
    if (previousUrl === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = previousUrl;
    assert.equal(path.dirname(path.resolve(directory)), parent);
    rmSync(directory, { recursive: true, force: true });
  }
});
