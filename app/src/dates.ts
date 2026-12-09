// Dates are plain 'YYYY-MM-DD' strings in the user's local time zone — a daily log is about
// the user's day, not UTC's. Parsing goes through local midnight to avoid off-by-one days.
// A month is keyed by its first day ('YYYY-MM-01'), matching how the core stores it.

export function toKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function fromKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function today(): string {
  return toKey(new Date());
}

export function addDays(key: string, n: number): string {
  const d = fromKey(key);
  d.setDate(d.getDate() + n);
  return toKey(d);
}

export function monthStart(key: string): string {
  return `${key.slice(0, 7)}-01`;
}

export function addMonths(key: string, n: number): string {
  const d = fromKey(monthStart(key));
  d.setMonth(d.getMonth() + n);
  return toKey(d);
}

/** Every day of `key`'s month, as keys. */
export function daysOfMonth(key: string): string[] {
  const start = fromKey(monthStart(key));
  const out: string[] = [];
  for (const d = new Date(start); d.getMonth() === start.getMonth(); d.setDate(d.getDate() + 1)) {
    out.push(toKey(d));
  }
  return out;
}

/** "Tuesday, 9 December" */
export function longLabel(key: string): string {
  return fromKey(key).toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

/** "9 Dec" */
export function shortLabel(key: string): string {
  return fromKey(key).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** "December 2026", or "December" without the year. */
export function monthLabel(key: string, withYear = true): string {
  return fromKey(key).toLocaleDateString(undefined, {
    month: 'long',
    ...(withYear ? { year: 'numeric' } : {}),
  });
}

/** Day number and one-letter weekday, the way a hand-drawn monthly calendar lists days. */
export function calendarDay(key: string): { num: number; weekday: string } {
  const d = fromKey(key);
  return { num: d.getDate(), weekday: d.toLocaleDateString(undefined, { weekday: 'narrow' }) };
}

/** 'Today', 'Yesterday', 'Tomorrow', or null. */
export function relativeLabel(key: string): string | null {
  const t = today();
  if (key === t) return 'Today';
  if (key === addDays(t, -1)) return 'Yesterday';
  if (key === addDays(t, 1)) return 'Tomorrow';
  return null;
}
