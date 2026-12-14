// The date filter of Media's pages (FL1, 2026-12-14: Saved; the Library next): Any time · Today · Last 7 days · Last 30
// days, in the viewer's own calendar — a window starts at a local midnight ("Last 7 days" = today and the six days
// before). PURE (scripts/saved-golden.mts (fl1)); the live day: components/ui/filters/useDayStart.ts.

export type DateWindow = "today" | "7d" | "30d";
export const DATE_WINDOWS: readonly (readonly [DateWindow, string])[] = [
  ["today", "Today"],
  ["7d", "Last 7 days"],
  ["30d", "Last 30 days"],
];
export const ANY_TIME = "Any time";
const DAYS_BEFORE: Record<DateWindow, number> = { today: 0, "7d": 6, "30d": 29 };

/** a URL's value → the window, or null (anything else) */
export const readDateWindow = (v: unknown): DateWindow | null => DATE_WINDOWS.find(([k]) => k === v)?.[0] ?? null;
/** the local midnight `days` days before the day of `now` (the calendar's days: a 23 or 25 h one counts as one) */
export function dayStartOf(now: number, days = 0): number {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - days).getTime();
}
/** the first moment of a window, on the day of `now` */
export const windowStartOf = (w: DateWindow, now: number): number => dayStartOf(now, DAYS_BEFORE[w]);
/** is this time in the window? No window = always; a time that does not parse = only without one */
export function inWindow(iso: string | null | undefined, w: DateWindow | null, now: number): boolean {
  if (!w) return true;
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) && t >= windowStartOf(w, now);
}
