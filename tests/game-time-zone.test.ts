import assert from "node:assert/strict";
import test from "node:test";
import { formatGameDateInZone, gameDateToUtc, parseZonedDateTimeInput } from "../lib/game-time-zone";

test("game times use the selected timezone and seasonal offset", () => {
  assert.equal(gameDateToUtc("2026-01-15T19:00", "America/Edmonton"), "2026-01-16T02:00:00.000Z");
  assert.equal(gameDateToUtc("2026-07-15T19:00", "America/Edmonton"), "2026-07-16T01:00:00.000Z");
  assert.equal(gameDateToUtc("2026-07-15T19:00", "Asia/Kathmandu"), "2026-07-15T13:15:00.000Z");
  assert.equal(gameDateToUtc("2026-07-15T19:00", "UTC"), "2026-07-15T19:00:00.000Z");
});

test("skipped daylight-saving times and invalid calendar inputs are rejected", () => {
  assert.throws(() => gameDateToUtc("2026-03-08T02:30", "America/Edmonton"), /does not exist/);
  assert.throws(() => gameDateToUtc("2026-02-30T19:00", "UTC"), /valid game date/);
  assert.throws(() => gameDateToUtc("", "UTC"), /valid game date/);
  assert.throws(() => gameDateToUtc("2026-07-15T19:00", "Not/AZone"));
});

test("repeated hours choose the first occurrence while unchanged edits preserve the saved instant", () => {
  assert.equal(gameDateToUtc("2025-11-02T01:30", "America/Edmonton"), "2025-11-02T07:30:00.000Z");
  const saved = "2025-11-02T08:30:00.000Z";
  const local = formatGameDateInZone(saved, "America/Edmonton");
  assert.equal(local, "2025-11-02T01:30");
  assert.equal(gameDateToUtc(local, "America/Edmonton", saved), saved);
  assert.equal(gameDateToUtc("2025-11-02T03:30", "America/Edmonton", saved), "2025-11-02T10:30:00.000Z");
});

test("Alberta's permanent UTC-6 rule works even with older ICU timezone data", () => {
  assert.equal(gameDateToUtc("2026-11-01T02:30", "America/Edmonton"), "2026-11-01T08:30:00.000Z");
  assert.equal(gameDateToUtc("2027-01-06T19:00", "America/Edmonton"), "2027-01-07T01:00:00.000Z");
  assert.equal(gameDateToUtc("2027-07-07T19:00", "Canada/Mountain"), "2027-07-08T01:00:00.000Z");
  assert.equal(formatGameDateInZone("2027-01-07T01:00:00Z", "America/Edmonton"), "2027-01-06T19:00");
});

test("admin datetime inputs use Alberta time while absolute timestamps keep their instant", () => {
  assert.equal(parseZonedDateTimeInput("2027-01-08T19:00", "America/Edmonton")?.toISOString(), "2027-01-09T01:00:00.000Z");
  assert.equal(parseZonedDateTimeInput("2027-01-08T19:00:00-05:00", "America/Edmonton")?.toISOString(), "2027-01-09T00:00:00.000Z");
  assert.equal(parseZonedDateTimeInput("2027-01-09T01:00:00.123Z", "America/Edmonton")?.toISOString(), "2027-01-09T01:00:00.123Z");
  assert.equal(parseZonedDateTimeInput("2026-03-08T02:30", "America/Edmonton"), null);
  assert.equal(parseZonedDateTimeInput("2027-02-30T19:00", "America/Edmonton"), null);
  assert.equal(parseZonedDateTimeInput("", "America/Edmonton"), null);
});
