// Trending — the tab's VIEW, read on the server (OP6, 2026-12-07 — Bartolic: "Load on scroll"; brief
// /mnt/project-files/audit-1207/op6-trending-on-scroll-brief.md). SERVER-ONLY (the read); `viewOf` is pure.
// Until now the browser read the whole kind (pages of 50, up to 1,000) because the filters, the per-character Status,
// the counts and the option lists were all computed there. The view computes them HERE, with the page's own pure
// functions (components/trending/trendingModel.ts: reelRowsOf, filterRows, todoCount, countsOf, topTags, addedChoices,
// regionsOf) — never a second copy of a rule — over the same rows the page had:
//   1. the kind whole, every Status, in the list's order: the stored source's light index (stored.ts `index`: the
//      reader's fields minus media and caption, today's filters and order.ts), else the source's own pages (the agency,
//      the mock) up to today's cap;
//   2. the account's context as the browser read it: its characters (not retired, newest first) and its done marks
//      (source_marks, newest 5,000) — service role, scoped by the account;
//   3. the filters as the page's URL says them (readTrUrl — the same query string the page shows).
// The answer: `ids` = every tile the filters leave, in order (the page loads them on scroll — itemsOf, ≤ 100 a call),
// `items` = the first page's full items as GET /api/trending answers them (copies, saved counts), `summary` = what the
// header and the filter row show, `asOf` = the newest updated_at seen; asked with `since` (the last asOf), `changed` =
// the kind's ids updated after it (the page re-reads those it has loaded). Nothing is cached: one light
// read of a few hundred rows is ~0.3 s and stays correct the moment a mark lands. SP-W5 13 (2026-12-12): the last first
// page per account + query is remembered per instance ONLY to choose which rows round 2 starts beside round 1 (see
// firstPages); every answer is still its own read's rows, for exactly the ids its fresh view keeps. SP-W5 14
// (2026-12-13): the answer also names the first tiles' first files (`stills`, lib/tileStill.ts) for the early boot.

import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/server";
import { isRetired } from "@/lib/charactersServer";
import { withCopies } from "@/lib/trending/copies";
import { withSaved } from "@/lib/saved/store";
import { getSource, hasIndex, type TrendingFeed, type TrendingIndex, type TrendingLibraryQuery } from "@/lib/trending/source";
import { inLibrary } from "@/lib/trending/shape";
import { settled, valueOf } from "@/lib/settled";
import { tileStillsOf } from "@/lib/tileStill";
import { NO_MADE, type MadeById } from "@/lib/trending/made";
import { clearMadeCache, madeContextOf, madeOf } from "@/lib/trending/madeServer";
import {
  DEFAULT_SORT,
  addedChoices,
  agencyIndex,
  characterOfProfile,
  countsOf,
  filterRows,
  inWindow,
  libRows,
  ourCharactersOf,
  reelRowsOf,
  regionsOf,
  readTrUrl,
  statusOfRow,
  todoCount,
  topTags,
  trSortOf,
  type LibFilters,
  type MarkLite,
  type OurCharacter,
  type TrFilters,
} from "@/components/trending/trendingModel";
import { TRENDING_MAX_LIMIT, type TrendingItem, type TrendingListSort, type TrendingSourceKind, type TrendingType } from "@/lib/trending/types";

/** the ids answered at most (a kind past this says `truncated`) */
export const VIEW_ID_CAP = 5000;
/** a source without an index is read page by page up to this many rows — the page's cap before OP6 */
export const VIEW_PAGES_CAP = 1000;
/** the first page's items (the query's `limit`, ≤ TRENDING_MAX_LIMIT) */
export const VIEW_FIRST_PAGE = 60;
/** the marks read, newest first — the browser's own limit (useTrendingContext useDoneMarks) */
const MARKS_LIMIT = 5000;

export type TrendingViewSummary = {
  /** the kind's rows (every Status — the Type control's count) */
  total: number;
  /** the tiles the filters leave (the summary line's count) */
  shown: number;
  /** `To do · N` — every filter but Status, to do for the chosen character */
  todo: number;
  /** the header: reels added in the last 7 days · recreated by us */
  tracked: number;
  recreated: number;
  /** the region codes in the kind (the page adds the meta's) */
  countries: string[];
  /** the top 40 tags by count */
  tags: string[];
  /** the Added by choices, members first */
  added: { key: string; label: string }[];
  /** the other kind's count (null = it could not be read) */
  other: number | null;
};

export type TrendingViewAnswer = {
  ids: string[];
  /** more tiles than VIEW_ID_CAP — the ids stop there */
  truncated: boolean;
  items: TrendingItem[];
  summary: TrendingViewSummary;
  /** the newest updated_at in the kind — the poll's `since` */
  asOf: string | null;
  source: TrendingSourceKind;
  /** the order the source gave (the page never re-sorts it) */
  sorted?: TrendingListSort;
  /** asked with `since`: the kind's ids updated after it (≤ VIEW_CHANGED_CAP; more → null = re-read everything shown) —
   *  the page re-reads the ones it has loaded (a quiet refresh, the doorbell) */
  changed?: string[] | null;
  /** a library's view: the character its Status was read for (the URL's, else the profile's own, else `last`) — the
   *  page re-filters its held tiles for the same one */
  character?: string | null;
  /** HD1: the kind's (the library's) items made from — lib/trending/made.ts; the page re-filters its held tiles with it */
  made?: MadeById;
  /** SP-W5 14, the Trending tab's view only: the first tiles' first files (lib/tileStill.ts tileStillsOf over `items`,
   *  null = that tile loads none) — the early boot starts the first screenful of them as soon as the answer lands; the
   *  page never reads them */
  stills?: (string | null)[];
};

/** the changed ids answered at most (a refresh past this re-reads the tiles it shows) */
export const VIEW_CHANGED_CAP = 300;
/** asked with `since`: the kind's ids updated after it, with VIEW_SINCE_OVERLAP_MS of overlap (a row written in the
 *  same instant as the last answer's newest one is not missed — asOf is that row's stamp; re-reading an unchanged item
 *  costs nothing, it keeps its identity on the page); more than VIEW_CHANGED_CAP → null (re-read everything shown);
 *  no or an unreadable `since` → undefined. Pure. */
export function changedSince(items: readonly Pick<TrendingItem, "id" | "updated_at">[], sinceIso: string | null | undefined): string[] | null | undefined {
  const since = Date.parse(sinceIso ?? "");
  if (!Number.isFinite(since)) return undefined;
  const out = items.filter((it) => Date.parse(it.updated_at) > since - VIEW_SINCE_OVERLAP_MS).map((it) => it.id);
  return out.length > VIEW_CHANGED_CAP ? null : out;
}
/** `since` is read this much earlier (the old poll's since was inclusive; a millisecond stamp is not a version) */
export const VIEW_SINCE_OVERLAP_MS = 5_000;

/** The view of a kind under the filters — pure (the golden runs it against the browser's own computation). `list` =
 *  the kind whole in its order; `now` the one clock every date test reads. */
export function viewOf(
  list: TrendingIndex,
  f: TrFilters,
  chars: readonly OurCharacter[],
  marks: readonly MarkLite[],
  now: number,
  made: MadeById = NO_MADE,
): { ids: string[]; summary: Omit<TrendingViewSummary, "other"> } {
  const rows = reelRowsOf(list.items, chars, null, marks, made);
  const c = f.character ? (chars.find((x) => x.id === f.character) ?? null) : null;
  const shown = filterRows(rows, f, c, !!list.sorted && list.sorted === trSortOf(f), now);
  return {
    ids: shown.map((r) => r.item.id),
    summary: {
      total: rows.length,
      shown: shown.length,
      todo: todoCount(rows, f, c, now),
      ...countsOf(rows, now),
      countries: regionsOf(rows.map((r) => r.item.country)),
      tags: topTags(rows),
      added: addedChoices(rows),
    },
  };
}

/** OP6 PR 3: a followed profile's library under its bar's filters — pure, the page's own rule (libRows: the window, the
 *  Status for the library's character, the order). `list` = the library whole in its order (a row the agency calls a
 *  trend is never in a library — inLibrary, as the page read it). The summary: `total` = the library, `shown` = the
 *  tiles, `todo` = the To do count (every filter but Status), the rest as the Trending view's (the page reads `todo`). */
export function libraryViewOf(
  list: TrendingIndex,
  f: LibFilters,
  chars: readonly OurCharacter[],
  marks: readonly MarkLite[],
  now: number,
  made: MadeById = NO_MADE,
): { ids: string[]; summary: Omit<TrendingViewSummary, "other"> } {
  const rows = reelRowsOf(list.items.filter(inLibrary), chars, null, marks, made);
  const c = f.character ? (chars.find((x) => x.id === f.character) ?? null) : null;
  const shown = libRows(rows, f, c, !!list.sorted && list.sorted === (f.sort ?? DEFAULT_SORT), now);
  return {
    ids: shown.map((r) => r.item.id),
    summary: {
      total: rows.length,
      shown: shown.length,
      todo: rows.filter((r) => inWindow(r, f.win, now) && statusOfRow(r, c) === "todo").length,
      ...countsOf(rows, now),
      countries: regionsOf(rows.map((r) => r.item.country)),
      tags: topTags(rows),
      added: addedChoices(rows),
    },
  };
}

/** the newest updated_at of the items (ISO strings compare as times only when parsed) */
function newestUpdate(items: readonly TrendingItem[]): string | null {
  let best: string | null = null;
  let at = -Infinity;
  for (const it of items) {
    const t = Date.parse(it.updated_at);
    if (Number.isFinite(t) && t > at) {
      at = t;
      best = it.updated_at;
    }
  }
  return best;
}

/** SP-W5 4 (2026-12-12): where the view's time goes on the server, ms per part, sent as Server-Timing so a walk sees
 *  it: the gate (the route's session check) and the whole read; round 1, side by side: the kind's light index, the
 *  characters, the done marks, the other kind's count; the view computed; round 2, side by side: the first page's full
 *  rows, their copies, their saved counts; SP-W5 13: `kept` = the first page's ids read early (a count, in the dur field)
 *  and `again` = the read of the ids the early reads missed; the body's JSON and its size (`bytes`, in the dur field, as
 *  History's read) */
export const VIEW_TIMING_PARTS = ["gate", "read", "index", "chars", "marks", "made", "other", "view", "rows", "copies", "saved", "kept", "again", "json", "bytes"] as const;
export type ViewTimings = Partial<Record<(typeof VIEW_TIMING_PARTS)[number], number>>;
/** the Server-Timing header's value: `name;dur=ms` per part measured, in the parts' order. Pure. */
export const viewTimingOf = (t: ViewTimings): string =>
  VIEW_TIMING_PARTS.filter((k) => typeof t[k] === "number" && Number.isFinite(t[k]))
    .map((k) => `${k};dur=${Math.round(t[k]! * 10) / 10}`)
    .join(", ");
/** `read()`'s answer, its time kept as t[k] (no timings = the read as it was; a failure keeps none and throws as before) */
export async function timed<T>(t: ViewTimings | undefined, k: keyof ViewTimings, read: () => Promise<T>, now: () => number = () => performance.now()): Promise<T> {
  if (!t) return read();
  const t0 = now();
  const v = await read();
  t[k] = now() - t0;
  return v;
}

/** the kind whole: the source's light index, else its pages (100 at a time, up to VIEW_PAGES_CAP) */
async function indexOf(source: TrendingFeed, type: TrendingType, sort: TrendingListSort): Promise<TrendingIndex> {
  if (hasIndex(source)) return source.index({ type, sort });
  const items: TrendingItem[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  let sorted: TrendingListSort | null = null;
  do {
    const page = await source.list({ type, status: "all", sort, limit: TRENDING_MAX_LIMIT, ...(cursor ? { cursor } : {}) });
    sorted = page.sorted ?? null;
    for (const it of page.items) {
      if (seen.has(it.id) || it.source === "profile") continue;
      seen.add(it.id);
      items.push(it);
    }
    cursor = page.next_cursor ?? undefined;
  } while (cursor && items.length < VIEW_PAGES_CAP);
  return { items, sorted };
}

/** the account's characters as the page lists them (/api/characters: not retired, newest first) */
async function charactersOf(accountId: string): Promise<OurCharacter[]> {
  const { data, error } = await viewAdmin().from("characters").select("id, name, settings, agency_names").eq("user_id", accountId).order("created_at", { ascending: false });
  if (error) throw new Error(`The characters didn't load (${error.message}).`);
  const rows = (data ?? []) as { id: string; name: string; settings: unknown; agency_names?: unknown }[];
  return ourCharactersOf(rows.filter((r) => !isRetired(r.settings)));
}

/** HD1: the account's uses (madeServer.ts, kept a few seconds), started early; a failure is met — and answered as
 *  nothing made — where it is awaited (madeOf), never unhandled when nobody awaits it */
function usesRead(accountId: string): ReturnType<typeof madeContextOf> {
  const p = madeContextOf(viewAdmin(), accountId);
  p.catch(() => {});
  return p;
}

/** the account's done marks as the page read them (newest MARKS_LIMIT) */
async function marksOf(accountId: string): Promise<MarkLite[]> {
  const { data, error } = await viewAdmin()
    .from("source_marks")
    .select("source_key, character_id, run_id, marked_at, handle, network")
    .eq("user_id", accountId)
    .order("marked_at", { ascending: false })
    .limit(MARKS_LIMIT);
  if (error) throw new Error(`The done marks didn't load (${error.message}).`);
  return (data ?? []) as MarkLite[];
}

/** The full items of `ids`, in that order, as GET /api/trending answers a page: the account's copies (the tiles'
 *  Queued / Done) and how many Saved folders hold each. An id gone since the index was read is left out. */
export async function itemsOf(accountId: string, ids: readonly string[], source: TrendingFeed = getSource(accountId), t?: ViewTimings): Promise<TrendingItem[]> {
  if (!ids.length) return [];
  return withAccount(accountId, ids, () => source.getMany([...ids]).then((m) => ids.map((id) => m.get(id)).filter((it): it is TrendingItem => !!it)), t);
}

/** the items `read` answers (in `ids`' order) with the account's copies and saved counts: the three reads need only the
 *  ids, side by side (one round trip, not two). No ids → no read at all (never a started read nobody awaits) */
async function withAccount(accountId: string, ids: readonly string[], read: () => Promise<TrendingItem[]>, t?: ViewTimings): Promise<TrendingItem[]> {
  if (!ids.length) return [];
  const keys = ids.map((id) => ({ id }));
  const [got, copied, saved] = await Promise.all([timed(t, "rows", read), timed(t, "copies", () => withCopies(accountId, keys)), timed(t, "saved", () => withSaved(accountId, keys))]);
  const copiesOf = new Map(copied.map((c) => [c.id, c.copies]));
  const savedOf = new Map(saved.map((x) => [x.id, x.saved]));
  return got.map((it) => {
    const copies = copiesOf.get(it.id);
    const n = savedOf.get(it.id);
    return copies || n ? { ...it, ...(copies ? { copies } : {}), ...(n ? { saved: n } : {}) } : it;
  });
}

/** The view's source and service-role client — injectable (scripts/trending-view-golden.mts drives readView on a fake
 *  source and database; null = getSource and createAdminClient). Forgets every remembered first page. */
export type ViewDeps = { source?: (accountId: string) => TrendingFeed; admin?: () => SupabaseClient };
let viewDeps: ViewDeps | null = null;
export function setViewDeps(d: ViewDeps | null): void {
  viewDeps = d;
  firstPages.clear();
  clearMadeCache();
}
const viewAdmin = (): SupabaseClient => viewDeps?.admin?.() ?? createAdminClient();
const viewSource = (accountId: string): TrendingFeed => viewDeps?.source?.(accountId) ?? getSource(accountId);

/** SP-W5 13: the first page each account + query was last answered on this instance — the ids only, kept ONLY to choose
 *  which rows round 2 starts beside round 1 (never an answer: the answer is the read's own rows for the ids its fresh
 *  view keeps). Capped by count (the oldest leaves first) and by age. */
export const FIRST_PAGE_MAX = 200;
export const FIRST_PAGE_TTL_MS = 10 * 60_000;
const firstPages = new Map<string, { at: number; ids: string[] }>();
/** the key: the account and the query as asked, but `since` (it chooses `changed`, never the page). Pure. */
export const firstPageKeyOf = (accountId: string, sp: URLSearchParams): string => {
  const q = new URLSearchParams(sp);
  q.delete("since");
  return `${accountId}?${q.toString()}`;
};
function rememberedPage(key: string): string[] | null {
  const hit = firstPages.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at >= FIRST_PAGE_TTL_MS) {
    firstPages.delete(key);
    return null;
  }
  return hit.ids;
}
function rememberPage(key: string, ids: readonly string[]): void {
  firstPages.delete(key);
  firstPages.set(key, { at: Date.now(), ids: [...ids] });
  while (firstPages.size > FIRST_PAGE_MAX) firstPages.delete(firstPages.keys().next().value as string);
}

/** round 2's three reads for `ids`, side by side (each timed): the full rows, the account's copies, its saved counts */
type PageParts = { got: Map<string, TrendingItem>; copies: Map<string, TrendingItem["copies"]>; saved: Map<string, number> };
async function pagePartsOf(accountId: string, ids: readonly string[], source: TrendingFeed, t?: ViewTimings): Promise<PageParts> {
  const keys = ids.map((id) => ({ id }));
  const [got, copied, saved] = await Promise.all([
    timed(t, "rows", () => source.getMany([...ids])),
    timed(t, "copies", () => withCopies(accountId, keys, viewAdmin())),
    timed(t, "saved", () => withSaved(accountId, keys, viewAdmin())),
  ]);
  return {
    got,
    copies: new Map(copied.flatMap((c) => (c.copies ? [[c.id, c.copies] as const] : []))),
    saved: new Map(saved.flatMap((x) => (x.saved ? [[x.id, x.saved] as const] : []))),
  };
}
/** the items of `ids`, in that order, from the parts that read them (an id no part found — gone — is left out) */
function itemsFrom(ids: readonly string[], parts: readonly PageParts[]): TrendingItem[] {
  return ids.flatMap((id) => {
    const p = parts.find((x) => x.got.has(id));
    if (!p) return [];
    const it = p.got.get(id)!;
    const copies = p.copies.get(id);
    const n = p.saved.get(id);
    return [copies || n ? { ...it, ...(copies ? { copies } : {}), ...(n ? { saved: n } : {}) } : it];
  });
}

/** GET /api/trending/view — the page's query string (trSearch) + `limit` → the view (`t`: each part's time, SP-W5 4) */
export async function readView(accountId: string, sp: URLSearchParams, t?: ViewTimings): Promise<TrendingViewAnswer | null> {
  // a library's query (libSearch: profile=…) is its view (PR 3)
  if (sp.get("profile")) return readLibraryView(accountId, sp, t);
  const f = readTrUrl(sp).tr;
  const sort = trSortOf(f);
  const n = Number(sp.get("limit"));
  const limit = Number.isInteger(n) && n >= 1 ? Math.min(n, TRENDING_MAX_LIMIT) : VIEW_FIRST_PAGE;
  const source = viewSource(accountId);
  const other: TrendingType = f.type === "reel" ? "carousel" : "reel";
  // SP-W5 13: the first page this account + query was last answered here → its round 2 starts NOW, beside round 1
  // (settled: an early read nobody uses never rejects unseen). Only the summary needs the other kind's count, so it is
  // read beside both rounds and met at the end.
  const key = firstPageKeyOf(accountId, sp);
  const known = rememberedPage(key)?.slice(0, limit) ?? [];
  const early = known.length ? settled(pagePartsOf(accountId, known, source, t)) : null;
  const otherTotal = settled(
    timed(t, "other", () =>
      source
        .list({ type: other, status: "all", limit: 1 })
        .then((p) => p.total)
        .catch(() => null),
    ),
  );
  // HD1: the account's uses start beside round 1; what was made of the kind is met once its items are known
  const uses = usesRead(accountId);
  const [list, chars, marks] = await Promise.all([
    timed(t, "index", () => indexOf(source, f.type, sort)),
    timed(t, "chars", () => charactersOf(accountId)),
    timed(t, "marks", () => marksOf(accountId)),
  ]);
  const made = await timed(t, "made", () => madeOf(viewAdmin(), source, accountId, list.items, uses));
  const v0 = performance.now();
  const v = viewOf(list, f, chars, marks, Date.now(), made);
  if (t) t.view = performance.now() - v0;
  const ids = v.ids.slice(0, VIEW_ID_CAP);
  const page = ids.slice(0, limit);
  // the early reads serve the ids the fresh view keeps; the rest (a changed page) are read now. An early read that
  // failed → the whole page read as before.
  const ahead = early ? await early : null;
  let items: TrendingItem[];
  if (ahead?.ok) {
    const have = new Set(known);
    const missing = page.filter((id) => !have.has(id));
    if (t) t.kept = page.length - missing.length;
    const again = missing.length ? await timed(t, "again", () => pagePartsOf(accountId, missing, source)) : null;
    items = itemsFrom(page, again ? [ahead.value, again] : [ahead.value]);
  } else items = page.length ? itemsFrom(page, [await pagePartsOf(accountId, page, source, t)]) : [];
  rememberPage(key, page);
  const changed = changedSince(list.items, sp.get("since"));
  return {
    ids,
    truncated: v.ids.length > ids.length,
    items,
    summary: { ...v.summary, other: valueOf(await otherTotal) },
    made,
    asOf: newestUpdate(list.items),
    source: source.kind,
    ...(list.sorted ? { sorted: list.sorted } : {}),
    ...(changed !== undefined ? { changed } : {}),
    stills: tileStillsOf(items),
  };
}

// ── OP6 PR 3: a followed profile's library on the same contract ──

/** the library a query names (the page's libSearch: profile, network, kind, sort, the bar's filters) — null = no
 *  usable handle / a highlights tab (no view). `character` absent from the query (the URL names none) → `given` false:
 *  the profile's own For character is used, else `last` (the page's last used — readTrUrl's rule) */
export function libraryQueryOf(sp: URLSearchParams): (TrendingLibraryQuery & { f: LibFilters; given: boolean }) | null {
  const last = sp.get("last");
  const u = readTrUrl(sp, last && /^[0-9a-f-]{36}$/i.test(last) ? last : null);
  if (!u.profile || u.lib.kind === "highlights") return null;
  return { handle: u.profile.handle, ...(u.profile.network ? { network: u.profile.network } : {}), library: u.lib.kind, sort: u.lib.sort ?? DEFAULT_SORT, f: u.lib, given: u.characterGiven };
}

/** the library whole: the source's light index, else its pages (100 at a time, up to VIEW_PAGES_CAP — the page's cap
 *  before OP6; those items are full, so the answer then carries every one) — null = not followed */
async function libraryIndexOf(source: TrendingFeed, q: TrendingLibraryQuery): Promise<{ list: TrendingIndex; full: boolean; models: string[] | null } | null> {
  if (hasIndex(source)) {
    const ix = await source.libraryIndex(q);
    return ix ? { list: ix, full: false, models: ix.profile.models } : null;
  }
  const items: TrendingItem[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  let sorted: TrendingListSort | null = null;
  do {
    const read = q.library === "posts" ? source.profilePosts : source.profileReels;
    const page = await read.call(source, q.handle, { ...(q.network ? { network: q.network } : {}), sort: q.sort, limit: TRENDING_MAX_LIMIT, ...(cursor ? { cursor } : {}) });
    if (!page) return null;
    sorted = page.sorted ?? null;
    for (const it of page.items) if (!seen.has(it.id) && (seen.add(it.id), true)) items.push(it);
    cursor = page.next_cursor ?? undefined;
  } while (cursor && items.length < VIEW_PAGES_CAP);
  // (the agency's page names no models: the profile's own character is not known here — the URL's or the last used)
  return { list: { items, sorted }, full: true, models: null };
}

/** GET /api/trending/profiles/[handle]/view — the page's library query (libSearch) + `limit` → the view (as the
 *  Trending view's answer; `summary.other` null). null = not followed. */
export async function readLibraryView(accountId: string, sp: URLSearchParams, t?: ViewTimings): Promise<TrendingViewAnswer | null> {
  const q = libraryQueryOf(sp);
  if (!q) return null;
  const n = Number(sp.get("limit"));
  const limit = Number.isInteger(n) && n >= 1 ? Math.min(n, TRENDING_MAX_LIMIT) : VIEW_FIRST_PAGE;
  const source = getSource(accountId);
  const uses = usesRead(accountId);
  const [ix, chars, marks] = await Promise.all([timed(t, "index", () => libraryIndexOf(source, q)), timed(t, "chars", () => charactersOf(accountId)), timed(t, "marks", () => marksOf(accountId))]);
  if (!ix) return null;
  const made = await timed(t, "made", () => madeOf(viewAdmin(), source, accountId, ix.list.items.filter(inLibrary), uses));
  // the page's rule (TrendingPage libCharId): the URL's character, else the profile's own, else the last used
  const own = !q.given && ix.models ? characterOfProfile({ models: ix.models }, agencyIndex(chars)) : null;
  const f: LibFilters = own ? { ...q.f, character: own.id } : q.f;
  const v0 = performance.now();
  const v = libraryViewOf(ix.list, f, chars, marks, Date.now(), made);
  if (t) t.view = performance.now() - v0;
  const ids = v.ids.slice(0, VIEW_ID_CAP);
  const first = ix.full ? ids : ids.slice(0, limit);
  const by = ix.full ? new Map(ix.list.items.map((it) => [it.id, it])) : null;
  const items = await withAccount(
    accountId,
    first,
    by ? async () => first.map((id) => by.get(id)).filter((it): it is TrendingItem => !!it) : () => readLibraryItemsRaw(source, q, first),
    t,
  );
  return {
    ids,
    truncated: v.ids.length > ids.length,
    items,
    summary: { ...v.summary, other: null },
    made,
    asOf: newestUpdate(ix.list.items),
    source: source.kind,
    ...(ix.list.sorted ? { sorted: ix.list.sorted } : {}),
    character: f.character,
  };
}

const readLibraryItemsRaw = async (source: TrendingFeed, q: TrendingLibraryQuery, ids: readonly string[]): Promise<TrendingItem[]> =>
  hasIndex(source) ? ((await source.libraryItems(q, ids)) ?? []) : [];

/** GET /api/trending/profiles/[handle]/view/items — the next tiles of a library view, as its page answers them (the
 *  account's copies and saved counts). null = not followed / a source without an index (its view carried them all). */
export async function readLibraryItems(accountId: string, sp: URLSearchParams, ids: readonly string[]): Promise<TrendingItem[] | null> {
  const q = libraryQueryOf(sp);
  const source = getSource(accountId);
  if (!q || !hasIndex(source)) return null;
  const got = await source.libraryItems(q, ids);
  return got ? withAccount(accountId, ids, async () => got) : null;
}
