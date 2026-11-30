// Alberta adopted permanent UTC-6 on November 1, 2026. Some Node/browser ICU
// releases still contain the former winter UTC-7 rule for America/Edmonton.
// https://www.alberta.ca/albertas-new-time-system-abt
export function effectiveTimeZone(timeZone: string, instant: Date) {
  const alberta = timeZone === "America/Edmonton" || timeZone === "Canada/Mountain";
  return alberta && instant.getTime() >= Date.parse("2026-11-01T08:00:00Z")
    ? "Etc/GMT+6"
    : timeZone;
}

export function formatZonedDate(date: Date, options: Intl.DateTimeFormatOptions, locale = "en-US") {
  const requestedZone = options.timeZone ?? new Intl.DateTimeFormat().resolvedOptions().timeZone;
  const timeZone = effectiveTimeZone(requestedZone, date);
  const formatter = new Intl.DateTimeFormat(locale, { ...options, timeZone });
  return formatter.formatToParts(date).map((part) =>
    part.type === "timeZoneName" && timeZone !== requestedZone ? "ABT" : part.value
  ).join("");
}
