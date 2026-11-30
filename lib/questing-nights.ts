import { gameDateToUtc } from "@/lib/game-time-zone";
import { effectiveTimeZone } from "@/lib/alberta-time";

export const QUESTING_TIME_ZONE = "America/Edmonton";
export const QUESTING_SEATS = 6;
export const questingNightDetailDefaults = {
  adventureImagePath: null, gameSummary: null, themes: null, contentAdvisories: null,
  adventureCode: null, duration: null, source: null,
};
export const questingNights = [
  { slug: "wednesday", title: "1SHOT Wednesdays", weekday: 3, image: "/banner-Wednesday.png" },
  { slug: "friday", title: "Beginner Friendly Fridays", weekday: 5, image: "/banner-Friday.png" },
  { slug: "saturday", title: "Saturday Night Quests", weekday: 6, image: "/banner-Saturday.png" },
] as const;

export function findQuestingNight(slug: string) {
  return questingNights.find((night) => night.slug === slug);
}

export function hasQuestingNightTitle(title: string) {
  const normalized = title.trim();
  return normalized.length > 0 && normalized.toLowerCase() !== "quest to be announced";
}

export function questingNightDetailsHref(night: string, date: string) {
  return `/questing-nights/${encodeURIComponent(night)}/${encodeURIComponent(date)}`;
}

export function questingNightStart(night: string, date: string) {
  const series = findQuestingNight(night);
  if (!series || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Choose a valid questing night and date.");
  const utc = new Date(`${date}T12:00:00Z`);
  if (!Number.isFinite(utc.getTime()) || utc.toISOString().slice(0, 10) !== date || utc.getUTCDay() !== series.weekday) {
    throw new Error(`Choose a ${series.title} date.`);
  }
  return new Date(gameDateToUtc(`${date}T19:00`, QUESTING_TIME_ZONE));
}

export function nextQuestingDates(night: string, now = new Date(), count = 3) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: effectiveTimeZone(QUESTING_TIME_ZONE, now), year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const part = (name: string) => parts.find((p) => p.type === name)!.value;
  const cursor = new Date(`${part("year")}-${part("month")}-${part("day")}T12:00:00Z`);
  const series = findQuestingNight(night);
  if (!series) throw new Error("Unknown questing night.");
  const dates: string[] = [];
  while (dates.length < count) {
    const date = cursor.toISOString().slice(0, 10);
    if (cursor.getUTCDay() === series.weekday && questingNightStart(night, date) > now) dates.push(date);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}
