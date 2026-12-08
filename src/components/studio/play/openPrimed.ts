// OP9 A2 (2026-12-08): what the Studio's open read (/api/studio/open — the sessions, the open session's first strip page
// and its tries' states in ONE same-origin request) brought, held for the hooks that would otherwise read it again
// one after the other (useStudioRuns' first page, useTries' first round). Each piece is taken once, and only while
// fresh: a later read (a session switch, a poll, a new visit) always goes to the database as before.

import type { StripPage } from "@/lib/studio/stripRead";
import type { TryView } from "@/components/blueprints/triesView";

const FRESH_MS = 15_000;
let strip: { key: string; page: StripPage; at: number } | null = null;
let views: { ids: Set<string>; byId: Record<string, TryView>; at: number } | null = null;

/** the open read's answer, kept for the hooks */
export function primeOpen(p: { stripKey: string; strip: StripPage; viewIds: readonly string[]; views: Record<string, TryView> }, now = Date.now()): void {
  strip = { key: p.stripKey, page: p.strip, at: now };
  views = { ids: new Set(p.viewIds), byId: p.views, at: now };
}

/** the first strip page for this key, once (null: none, another key, or stale) */
export function takeStrip(key: string, now = Date.now()): StripPage | null {
  const s = strip;
  if (!s || s.key !== key || now - s.at > FRESH_MS) return null;
  strip = null;
  return s.page;
}

/** the states the open read made for these ids, each id once: `got` = the ids it read (absent from `byId` = no row yet, as a
 *  read here would answer), `rest` = the ids it did not read (read here). Nothing primed / stale → every id is `rest`. */
export function takeViews(ids: readonly string[], now = Date.now()): { byId: Record<string, TryView>; got: string[]; rest: string[] } {
  const v = views;
  if (!v || now - v.at > FRESH_MS) return { byId: {}, got: [], rest: [...ids] };
  const got = ids.filter((id) => v.ids.has(id));
  const rest = ids.filter((id) => !v.ids.has(id));
  const byId: Record<string, TryView> = {};
  // each id once (two readers of the same id — the strip's and the voice pass' — : the second reads it itself)
  for (const id of got) {
    if (v.byId[id]) byId[id] = v.byId[id];
    v.ids.delete(id);
  }
  return { byId, got, rest };
}

/** for the golden: forget everything */
export function resetPrimed(): void {
  strip = null;
  views = null;
}
