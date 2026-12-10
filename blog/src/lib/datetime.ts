/* Publication timestamps are authored in St. Louis / US Central time and
 * rendered in the same zone. A post may write:
 *
 *   pubDate: "2026-12-09 14:40"              (US Central, preferred)
 *   pubDate: "2026-12-09T14:40"              (also US Central; quote it)
 *   pubDate: "2026-12-09T14:40:00-06:00"     (explicit offset, honored as-is)
 *   pubDate: "2026-12-09"                    (midnight US Central)
 *
 * Astro's frontmatter parser turns an *unquoted* ISO timestamp into a Date,
 * using UTC when no offset is present. Quote timestamps that should be read as
 * Central, or use the space form the template and `npm run new` produce. A bare
 * date arrives as a UTC-midnight Date and is treated as midnight Central so
 * the calendar date never shifts backward during rendering.
 */
export const CENTRAL_TIME_ZONE = 'America/Chicago';

const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const LOCAL_TIME_RE = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/;
const EXPLICIT_ZONE_RE = /(?:Z|[+-]\d{2}:?\d{2})$/i;

type WallTime = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

const WALL_PARTS = new Intl.DateTimeFormat('en-US', {
  timeZone: CENTRAL_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

const SHORT_DATE = new Intl.DateTimeFormat('en-US', {
  timeZone: CENTRAL_TIME_ZONE,
  year: 'numeric',
  month: 'short',
  day: 'numeric',
});

const LONG_DATE = new Intl.DateTimeFormat('en-US', {
  timeZone: CENTRAL_TIME_ZONE,
  year: 'numeric',
  month: 'long',
  day: 'numeric',
});

const TIME_OF_DAY = new Intl.DateTimeFormat('en-US', {
  timeZone: CENTRAL_TIME_ZONE,
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

const ZONE_NAME = new Intl.DateTimeFormat('en-US', {
  timeZone: CENTRAL_TIME_ZONE,
  timeZoneName: 'short',
});

function wallPartsAt(instant: number): WallTime {
  const parts = WALL_PARTS.formatToParts(new Date(instant));
  const value = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value);

  return {
    year: value('year'),
    month: value('month'),
    day: value('day'),
    hour: value('hour'),
    minute: value('minute'),
    second: value('second'),
  };
}

/* Milliseconds the zone is ahead of UTC at a given instant. Central is
 * negative, and this follows CST/CDT automatically. */
function offsetAt(instant: number): number {
  const wall = wallPartsAt(instant);
  const asUtc = Date.UTC(
    wall.year,
    wall.month - 1,
    wall.day,
    wall.hour,
    wall.minute,
    wall.second,
  );
  return asUtc - instant;
}

function sameWallTime(a: WallTime, b: WallTime): boolean {
  return (
    a.year === b.year &&
    a.month === b.month &&
    a.day === b.day &&
    a.hour === b.hour &&
    a.minute === b.minute &&
    a.second === b.second
  );
}

/** Convert a Central wall-clock time to its UTC instant. Returns null for
 * impossible dates and for the skipped hour of the spring DST transition. */
function centralWallTimeToDate(wall: WallTime): Date | null {
  const wallUtc = Date.UTC(
    wall.year,
    wall.month - 1,
    wall.day,
    wall.hour,
    wall.minute,
    wall.second,
  );

  // Date.UTC normalizes 2026-02-30 to March 2. Reject that instead of
  // silently publishing a timestamp that was never typed.
  const normalized = new Date(wallUtc);
  const normalizedWall: WallTime = {
    year: normalized.getUTCFullYear(),
    month: normalized.getUTCMonth() + 1,
    day: normalized.getUTCDate(),
    hour: normalized.getUTCHours(),
    minute: normalized.getUTCMinutes(),
    second: normalized.getUTCSeconds(),
  };
  if (!sameWallTime(wall, normalizedWall)) return null;

  // Two passes settle times near a DST boundary, where the offset at the
  // guessed instant differs from the offset at the requested wall time.
  let instant = wallUtc - offsetAt(wallUtc);
  instant = wallUtc - offsetAt(instant);

  const result = new Date(instant);
  return sameWallTime(wall, wallPartsAt(instant)) ? result : null;
}

/** Parse a frontmatter date into the exact instant it names. */
export function parseCentralDate(value: string | Date): Date | null {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;

    // A bare `YYYY-MM-DD` is parsed by YAML as UTC midnight. Treat that as a
    // date in Central so December 9 does not render as December 8, 6:00 PM.
    if (
      value.getUTCHours() === 0 &&
      value.getUTCMinutes() === 0 &&
      value.getUTCSeconds() === 0 &&
      value.getUTCMilliseconds() === 0
    ) {
      return centralWallTimeToDate({
        year: value.getUTCFullYear(),
        month: value.getUTCMonth() + 1,
        day: value.getUTCDate(),
        hour: 0,
        minute: 0,
        second: 0,
      });
    }

    return value;
  }

  const text = value.trim();

  const dateOnly = DATE_ONLY_RE.exec(text);
  if (dateOnly) {
    return centralWallTimeToDate({
      year: Number(dateOnly[1]),
      month: Number(dateOnly[2]),
      day: Number(dateOnly[3]),
      hour: 0,
      minute: 0,
      second: 0,
    });
  }

  const local = LOCAL_TIME_RE.exec(text);
  if (local) {
    return centralWallTimeToDate({
      year: Number(local[1]),
      month: Number(local[2]),
      day: Number(local[3]),
      hour: Number(local[4]),
      minute: Number(local[5]),
      second: local[6] ? Number(local[6]) : 0,
    });
  }

  if (EXPLICIT_ZONE_RE.test(text)) {
    const parsed = new Date(text);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  return null;
}

/** Date only, e.g. "Dec 9, 2026" or "December 9, 2026". */
export function formatDate(date: Date, long = false): string {
  return (long ? LONG_DATE : SHORT_DATE).format(date);
}

/** 12-hour clock, e.g. "7:39 PM". */
export function formatTime(date: Date): string {
  return TIME_OF_DAY.format(date);
}

/** Local zone abbreviation for the date, e.g. "CST" or "CDT". */
export function formatZone(date: Date): string {
  return (
    ZONE_NAME.formatToParts(date).find((part) => part.type === 'timeZoneName')
      ?.value ?? 'CT'
  );
}

/** Clock plus zone, e.g. "7:39 PM CST". */
export function formatClock(date: Date): string {
  return `${formatTime(date)} ${formatZone(date)}`;
}

/** Full timestamp, e.g. "Dec 9, 2026 · 7:39 PM CST". */
export function formatTimestamp(date: Date, long = false): string {
  return `${formatDate(date, long)} · ${formatClock(date)}`;
}
