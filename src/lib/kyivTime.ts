// Older Android WebViews do not know 'Europe/Kyiv', the legacy name works everywhere
const KYIV_FORMAT = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Europe/Kiev',
  hourCycle: 'h23',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
});

/** Kyiv wall-clock time of a timestamp, encoded as if it were UTC. */
function toKyivWall(ms: number): number {
  const p: Record<string, number> = {};
  for (const { type, value } of KYIV_FORMAT.formatToParts(ms)) p[type] = Number(value);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}

/** Current Kyiv date and time in the local fields of a Date, whatever the device time zone is. */
export function kyivNow(): Date {
  const nowMs = Date.now();
  const wall = new Date(toKyivWall(nowMs));
  return new Date(
    wall.getUTCFullYear(),
    wall.getUTCMonth(),
    wall.getUTCDate(),
    wall.getUTCHours(),
    wall.getUTCMinutes(),
    wall.getUTCSeconds(),
    nowMs % 1000
  );
}

/** Timestamp of a Kyiv clock time, given as minutes from the start of a calendar day. */
export function kyivTimeToMs(day: Date, minutes: number): number {
  const wall = Date.UTC(day.getFullYear(), day.getMonth(), day.getDate(), 0, minutes);
  const approx = wall - (toKyivWall(wall) - wall);
  return wall - (toKyivWall(approx) - approx);
}

export function formatKyivClock(ms: number): string {
  return new Date(toKyivWall(ms)).toISOString().slice(11, 16);
}
