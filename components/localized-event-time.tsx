"use client";

import { useEffect, useState } from "react";
import { effectiveTimeZone } from "@/lib/alberta-time";

function formatEventTime(isoString: string, compact: boolean, timeZone?: string) {
  const instant = new Date(isoString);
  const requestedZone = timeZone ?? new Intl.DateTimeFormat().resolvedOptions().timeZone;
  const resolvedZone = effectiveTimeZone(requestedZone, instant);
  const formatted = new Intl.DateTimeFormat("en-US", {
    weekday: compact ? undefined : "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: resolvedZone,
    timeZoneName: compact ? undefined : "short",
  }).format(instant);
  return resolvedZone !== requestedZone ? formatted.replace("GMT-6", "ABT") : formatted;
}

export function LocalizedEventTime({
  isoString,
  className,
  compact = false,
}: {
  isoString: string;
  className?: string;
  compact?: boolean;
}) {
  const [label, setLabel] = useState(() =>
    compact ? "\u00a0" : formatEventTime(isoString, compact, "America/Edmonton"),
  );

  useEffect(() => {
    setLabel(formatEventTime(isoString, compact));
  }, [isoString, compact]);

  return (
    <time className={className} dateTime={isoString} suppressHydrationWarning>
      {label}
    </time>
  );
}
