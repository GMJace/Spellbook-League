"use client";

import { formatZonedDate } from "@/lib/alberta-time";
import { useEffect, useState } from "react";

function formatEventTime(isoString: string, compact: boolean, timeZone?: string) {
  const instant = new Date(isoString);
  return formatZonedDate(instant, {
    weekday: compact ? undefined : "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
    timeZoneName: compact ? undefined : "short",
  }, "en-US");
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
