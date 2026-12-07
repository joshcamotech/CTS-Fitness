/** Returns the ISO week number (1 to 53) for a given date */
export function getISOWeek(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil((((d.getTime() - yearStart.getTime()) / 86_400_000) + 1) / 7);
}

/**
 * Returns the Monday of the current ISO week, offset by `weekOffset` weeks.
 * weekOffset = 0  → this week
 * weekOffset = -1 → last week
 */
export function getWeekStart(weekOffset = 0): Date {
  const now = new Date();
  const dow = now.getDay(); // 0=Sun … 6=Sat
  const daysToMon = dow === 0 ? -6 : 1 - dow;
  const monday = new Date(now);
  monday.setDate(now.getDate() + daysToMon + weekOffset * 7);
  monday.setHours(0, 0, 0, 0);
  return monday;
}

/** Returns an array of 7 Date objects for Mon to Sun of the given week */
export function getWeekDays(weekStart: Date): Date[] {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart);
    d.setDate(weekStart.getDate() + i);
    return d;
  });
}

/** Subtract N calendar months, clamping the day-of-month to the target
 *  month's last day instead of letting a native `setMonth` call silently
 *  roll into the month after. For example, May 31 minus 3 months would otherwise
 *  normalize to Mar 2/3 (Feb has no 31st), same for Feb 29 minus 12 months
 *  landing on a non-leap year. */
function subtractMonths(date: Date, months: number): Date {
  const result = new Date(date);
  const day = result.getDate();
  result.setDate(1);
  result.setMonth(result.getMonth() - months);
  const lastDayOfTargetMonth = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate();
  result.setDate(Math.min(day, lastDayOfTargetMonth));
  return result;
}

/** Lower date bound ('YYYY-MM-DD') for a Progress screen TimeRange, or null for 'ALL'. */
export function sinceDateForRange(range: 'ALL' | '4W' | '3M' | '1Y'): string | null {
  if (range === 'ALL') return null;
  if (range === '4W') {
    const since = new Date();
    since.setDate(since.getDate() - 28);
    return toDateStr(since);
  }
  return toDateStr(subtractMonths(new Date(), range === '3M' ? 3 : 12));
}

/** 'YYYY-MM-DD' */
export function toDateStr(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Parse a 'YYYY-MM-DD' string at midday, avoiding timezone day-rollover */
export function parseDateStr(dateStr: string): Date {
  return new Date(`${dateStr}T12:00:00`);
}

/** 'May 19 - May 25, 2024' */
export function fmtWeekRange(weekStart: Date): string {
  const end = new Date(weekStart);
  end.setDate(weekStart.getDate() + 6);
  const s = weekStart.toLocaleDateString('en-GB', { month: 'short', day: 'numeric' });
  const e = end.toLocaleDateString('en-GB', { month: 'short', day: 'numeric', year: 'numeric' });
  return `${s} - ${e}`;
}

const SHORT_DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;
const FULL_DAYS  = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

export function getDayShort(date: Date): string { return SHORT_DAYS[date.getDay()]; }
export function getDayFull(date: Date):  string { return FULL_DAYS[date.getDay()]; }

export function isToday(date: Date): boolean {
  const t = new Date();
  return (
    date.getDate()     === t.getDate()  &&
    date.getMonth()    === t.getMonth() &&
    date.getFullYear() === t.getFullYear()
  );
}

/** '2m', '5h', '3d', or a short date beyond a week, for post/comment timestamps. */
export function timeAgo(isoString: string): string {
  const minutes = Math.floor((Date.now() - new Date(isoString).getTime()) / 60_000);
  if (minutes < 1)  return 'now';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return new Date(isoString).toLocaleDateString('en-GB', { month: 'short', day: 'numeric' });
}

export function isPastDay(date: Date): boolean {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d < today;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;

/** Full month name for a 0-based month index. */
export function getMonthName(month: number): string { return MONTH_NAMES[month]; }

/** 'YYYY-MM-DD' for a 1-based day in a 0-based month, built without Date to avoid timezone drift. */
export function ymdStr(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Calendar grid for a month: rows of 7 cells, Monday first (matching the
 * Workout week view). Cells are the day of month, or null for padding.
 */
export function getMonthMatrix(year: number, month: number): (number | null)[][] {
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const lead = (new Date(year, month, 1).getDay() + 6) % 7; // Mon=0 … Sun=6
  const cells: (number | null)[] = [
    ...Array<null>(lead).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  const rows: (number | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  return rows;
}
