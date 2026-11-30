/** Timezone helpers that work without external date libraries. */

function partsFor(date: Date, timezone: string): Record<string, string> {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const parts: Record<string, string> = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') parts[part.type] = part.value;
  }
  return parts;
}

export function timezoneOffsetMs(date: Date, timezone: string): number {
  const parts = partsFor(date, timezone);
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  return asUtc - date.getTime();
}

/**
 * Convert a wall-clock date/time in a named timezone to an ISO instant.
 * Handles DST by re-evaluating the offset once.
 */
export function zonedDateTimeToIso(date: string, time: string, timezone: string): string {
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  if (
    [year, month, day, hour, minute].some((value) => !Number.isFinite(value)) ||
    year === undefined ||
    month === undefined ||
    day === undefined ||
    hour === undefined ||
    minute === undefined
  ) {
    return new Date().toISOString();
  }
  const guess = Date.UTC(year, month - 1, day, hour, minute, 0);
  let candidate = guess - timezoneOffsetMs(new Date(guess), timezone);
  const second = guess - timezoneOffsetMs(new Date(candidate), timezone);
  if (second !== candidate) candidate = second;
  return new Date(candidate).toISOString();
}

export function formatTimeInZone(iso: string, timezone: string): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toISOString().slice(11, 16);
  }
}

export function todayInZone(timezone: string, now = new Date()): string {
  try {
    const parts = partsFor(now, timezone);
    return `${parts.year}-${parts.month}-${parts.day}`;
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

export function addMinutesIso(iso: string, minutes: number): string {
  return new Date(new Date(iso).getTime() + minutes * 60_000).toISOString();
}

export function hourInZone(iso: string, timezone: string): number {
  try {
    return Number(
      new Intl.DateTimeFormat('en-GB', {
        timeZone: timezone,
        hour: '2-digit',
        hour12: false,
      }).format(new Date(iso)),
    );
  } catch {
    return new Date(iso).getUTCHours();
  }
}
