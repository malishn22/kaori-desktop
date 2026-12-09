// Dates are plain 'YYYY-MM-DD' strings in the user's local time zone — a daily log is about
// the user's day, not UTC's. Parsing goes through local midnight to avoid off-by-one days.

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

export function longLabel(key: string): string {
  return fromKey(key)
    .toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
    .toLowerCase();
}

export function shortLabel(key: string): string {
  return fromKey(key)
    .toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
    .toLowerCase();
}

/** 'today', 'yesterday', 'tomorrow', or null. */
export function relativeLabel(key: string): string | null {
  const t = today();
  if (key === t) return 'today';
  if (key === addDays(t, -1)) return 'yesterday';
  if (key === addDays(t, 1)) return 'tomorrow';
  return null;
}
