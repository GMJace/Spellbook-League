import assert from "node:assert/strict";
import test from "node:test";
import { formatZonedDate } from "../lib/alberta-time";
import { formatDateTime } from "../lib/utils";

const options = { hour: "numeric", minute: "2-digit", timeZoneName: "short" } as const;
test("Alberta timestamps show the correct hour and ABT name across the site", () => {
  const instant = new Date("2027-01-09T01:00:00Z");
  for (const timeZone of ["America/Edmonton", "Canada/Mountain"]) {
    assert.match(formatZonedDate(instant, { ...options, timeZone }), /7:00\s*PM ABT/);
  }
  assert.match(formatDateTime(instant), /7:00\s*PM ABT/);
  assert.match(formatZonedDate(new Date("2026-01-09T02:00:00Z"), { ...options, timeZone: "America/Edmonton" }), /7:00\s*PM MST/);
  assert.match(formatZonedDate(new Date("2026-07-09T01:00:00Z"), { ...options, timeZone: "America/Edmonton" }), /7:00\s*PM MDT/);
});

test("other timezones and explicit UTC calendar dates retain their own rules", () => {
  const instant = new Date("2027-01-09T01:00:00Z");
  assert.match(formatZonedDate(instant, { ...options, timeZone: "America/New_York" }), /8:00\s*PM EST/);
  assert.match(formatZonedDate(instant, { ...options, timeZone: "America/Denver" }), /6:00\s*PM MST/);
  assert.match(formatZonedDate(instant, { ...options, timeZone: "Asia/Tokyo" }), /10:00\s*AM GMT\+9/);
  assert.equal(formatZonedDate(new Date("2027-01-09T00:00:00Z"), { timeZone: "UTC", year: "numeric", month: "2-digit", day: "2-digit" }, "en-CA"), "2027-01-09");
});

test("browser-default Alberta formatting uses ABT even if bundled timezone data is older", () => {
  const original = process.env.TZ;
  try {
    process.env.TZ = "America/Edmonton";
    assert.match(formatZonedDate(new Date("2027-01-09T01:00:00Z"), options), /7:00\s*PM ABT/);
  } finally {
    if (original === undefined) delete process.env.TZ; else process.env.TZ = original;
  }
});
