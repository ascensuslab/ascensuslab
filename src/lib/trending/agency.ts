// Trending — the agency's read API as a TrendingSource. SERVER-ONLY.
// Base = TRENDING_API_URL, `Authorization: Bearer TRENDING_API_KEY` (never logged, never echoed),
// 15 s per call. Every answer is read through shape.ts: an item that can't be shown (the live feed's
// `media: []` + `unavailable_reason`, an unknown type, no usable id) is skipped, never shown half-read —
// ONE summary line per list call ("trending (agency): skipped 3 of 50 (no media)"), not one per item.
// Failures become TrendingSourceError: 401 / 403 → 502 "refused our key", other non-2xx → 502 with the
// agency's own `{ error }` text appended (passthrough, capped), timeout → 504, unreachable → 502.
// RT1 (2026-12-16): a READ the agency answers 503 (its "Trend Hub storage unavailable, retry later." — the CRM's storage
// blinking; All content failed on it for Adam) is asked ONCE more after a short pause (its Retry-After, capped) before it
// fails; a write (PATCH) never is. One log line when it happens.
// get(id) asks GET /api/v1/trending/{id} (404 = gone); only a 405 / 501 (the route missing) falls back to scanning the
// newest SCAN_PAGES pages of both states — the copy route re-reads an item by id so the client never sends a URL.
// PATCH answering 404 / 405 / 501 = "unsupported" (the page keeps its local state and says so).
// All content (TH-AC1b): feed(q) = GET /api/v1/profiles/feed (agencyFeed — the CRM orders the whole list; link-only
// Reels dropped). Profiles: profiles() = GET /api/v1/profiles; profileReels(handle) / profilePosts(handle) =
// GET /api/v1/profiles/{handle}/reels | posts?network&cursor&limit (404 = not followed → null) — the same reader and
// page (library()); each library keeps only its own type (posts = "carousel", reels = "reel"), anything else is
// skipped into the one summary line ("not a carousel") — posts and reels never mix.
// getMany(ids) — the remembered items, then get() for the rest (4 at a time). The items every list call read are kept
// for SEEN_TTL_MS (this server instance's memory, globalThis — each route is its own bundle), so the copy that follows
// a page's Send finds them without asking again.
// The source rule (/trending holds team-submitted trends only; a followed profile's reels are in /profiles/{h}/reels
// only): list() leaves out any `source: "profile"` item (shape.inTrendingTab — defensive; `total` loses the ones left
// out of the page), a library leaves out an item the agency calls a trend (inLibrary) — both into the one summary line.
// NOT the id prefix: a "profile:instagram:CODE" id submitted on Telegram is a trend. The SAME id can answer differently
// per endpoint (/trending's copy is source telegram + the submitter + their note, /reels' copy is source profile,
// older) — `seen` keeps the copy with the NEWER updated_at, so a library read never overwrites the trend the copy route /
// the MCP tools get back by id. scan() reads the raw pages (no rule): it looks for an id, not for a tab.
// Highlights: profileHighlights(handle) = GET /api/v1/profiles/{handle}/highlights?network (404 → null;
// shape.readHighlights — a highlight with no media skipped, one log line); every answer is kept per handle + network
// (HL_MAX entries) and `maxAgeMs` reuses one that young (the copy route: 60 s) — the page's own read is always fresh.
// The favorites (2026-12-21): /profiles names a profile's account types without saying which are favorites, so profiles()
// joins them from GET /api/v1/account-types — asked beside it, held TYPES_HOLD_MS per instance, one read in flight shared,
// waited for at most TYPES_WAIT_MS once the profiles are there; late or failed → the refs without favorites (by name).

import type { TrendingFeed } from "@/lib/trending/source";
import { crmFeedSearch, encodeFeedCursor, feedProfileOf, labSortOf, profileKey, type FeedItem, type FeedProfile, type FeedQuery, type TrendingFeedPage } from "@/lib/trending/feed";
import { TrendingSourceError } from "@/lib/trending/errors";
import { inLibrary, inTrendingTab, querySearch, readHighlights, readItem, readMeta, readProfile, type SkipReason } from "@/lib/trending/shape";
import { parallel } from "@/lib/parallel";
import { heldMeta, type MetaHoldTimings } from "@/lib/trending/metaHold";
import { readAccountTypes, sortAccountTypes } from "@/lib/trending/accountTypes";
import { favoriteOf } from "@/lib/trending/typeChoices";
import type {
  AccountType,
  TrendingItem,
  TrendingPage,
  TrendingProfile,
  TrendingProfileHighlights,
  TrendingProfileLibrary,
  TrendingProfileReels,
  TrendingQuery,
  TrendingType,
} from "@/lib/trending/types";

const TIMEOUT_MS = 15_000;
/** RT1: the pause before a read answered 503 is asked again — the agency's Retry-After (seconds) when it sends one, capped */
const RETRY_PAUSE_MS = 1_000;
const RETRY_PAUSE_MAX_MS = 3_000;
/** get(id)'s fallback: how many newest pages (100 items each, both states) it scans */
const SCAN_PAGES = 5;
const SEEN_TTL_MS = 60_000;
const SEEN_MAX = 3000;

/** the account types kept for the profiles' favorites, and the longest the profiles wait for them */
const TYPES_HOLD_MS = 10 * 60_000;
const TYPES_WAIT_MS = 1_000;
/** highlights answers kept (per handle + network) */
const HL_MAX = 200;

const G = globalThis as typeof globalThis & {
  __rsTrendingSeen?: Map<string, { at: number; item: TrendingItem }>;
  __rsTrendingHighlights?: Map<string, { at: number; page: TrendingProfileHighlights }>;
  __rsTrendingTypes?: { held: { at: number; types: AccountType[] } | null; flight: Promise<AccountType[]> | null };
};
const seen = (G.__rsTrendingSeen ??= new Map());
const hlSeen = (G.__rsTrendingHighlights ??= new Map());
const typesSeen = (G.__rsTrendingTypes ??= { held: null, flight: null });
/** keep what a read answered; a copy with an OLDER updated_at than the one kept doesn't replace it (the same id
 *  read from /reels after /trending — see the header) */
function remember(items: TrendingItem[]) {
  const now = Date.now();
  for (const it of items) {
    const had = seen.get(it.id);
    const keep = had && Date.parse(had.item.updated_at) > Date.parse(it.updated_at) ? had.item : it;
    seen.delete(it.id); // re-insert: the Map's order is the age order
    seen.set(it.id, { at: now, item: keep });
  }
  while (seen.size > SEEN_MAX) seen.delete(seen.keys().next().value as string);
}
function recall(id: string): TrendingItem | null {
  const hit = seen.get(id);
  return hit && Date.now() - hit.at < SEEN_TTL_MS ? hit.item : null;
}

/** the newest SCAN_PAGES pages (100 each, todo and done) until every id is found */
async function scan(ids: Set<string>): Promise<Map<string, TrendingItem>> {
  const out = new Map<string, TrendingItem>();
  let cursor: string | undefined;
  for (let p = 0; p < SCAN_PAGES && out.size < ids.size; p++) {
    const page = await rawPage({ status: "all", limit: 100, ...(cursor ? { cursor } : {}) });
    for (const it of page.items) if (ids.has(it.id)) out.set(it.id, it);
    if (!page.next_cursor) break;
    cursor = page.next_cursor;
  }
  return out;
}

type Answer = { status: number; data: unknown };
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});

const base = (): string => (process.env.TRENDING_API_URL ?? "").replace(/\/+$/, "");

/** Read a page's items; the ones left out are counted by reason into ONE log line (none → no line).
 *  `where` — the source rule: "trending" leaves out a profile's own items, "library" leaves out trends, "any" (the
 *  id scan) keeps both. `only` (a profile's library): an item of another type is left out too ("not a carousel").
 *  → the items, the raw value each was read from (`from`, index for index), and how many the source rule left out
 *  (`ruled` — the list's total loses them). */
function readItems(raw: unknown[], where: "trending" | "library" | "any", only?: TrendingType): { items: TrendingItem[]; from: unknown[]; ruled: number } {
  const skips: SkipReason[] = [];
  const items: TrendingItem[] = [];
  const from: unknown[] = [];
  let ruled = 0;
  for (const v of raw) {
    const i = readItem(v, (s) => skips.push(s));
    if (!i) continue;
    if (only && i.type !== only) skips.push({ id: i.id, reason: `not a ${only}` });
    else if (where === "trending" && !inTrendingTab(i)) {
      ruled++;
      skips.push({ id: i.id, reason: "a profile's own item (source profile)" });
    } else if (where === "library" && !inLibrary(i)) {
      ruled++;
      skips.push({ id: i.id, reason: "a trend (not source profile)" });
    } else {
      items.push(i);
      from.push(v);
    }
  }
  if (skips.length) {
    const by = new Map<string, number>();
    for (const s of skips) by.set(s.reason, (by.get(s.reason) ?? 0) + 1);
    const why = [...by].map(([r, n]) => (by.size === 1 ? r : `${n} ${r}`)).join(", ");
    console.info(`trending (agency): skipped ${skips.length} of ${raw.length} (${why})`);
  }
  return { items, from, ruled };
}

/** one call; a read answered 503 ("retry later") is asked once more after the pause (RT1, the header) */
async function call(method: "GET" | "PATCH", path: string, body?: unknown): Promise<Answer> {
  const first = await callOnce(method, path, body);
  if (method !== "GET" || first.answer.status !== 503) return first.answer;
  console.info(`trending (agency): ${path.split("?")[0]} answered 503, asked once more`);
  await new Promise((done) => setTimeout(done, first.pauseMs));
  return (await callOnce(method, path, body)).answer;
}

/** the pause a 503 asks for: its Retry-After in seconds (0–RETRY_PAUSE_MAX_MS), else RETRY_PAUSE_MS */
function pauseOf(retryAfter: string | null): number {
  const s = retryAfter === null ? NaN : Number(retryAfter.trim());
  return Number.isFinite(s) && s >= 0 ? Math.min(s * 1000, RETRY_PAUSE_MAX_MS) : RETRY_PAUSE_MS;
}

async function callOnce(method: "GET" | "PATCH", path: string, body?: unknown): Promise<{ answer: Answer; pauseMs: number }> {
  let res: Response;
  try {
    res = await fetch(`${base()}${path}`, {
      method,
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${process.env.TRENDING_API_KEY ?? ""}`,
        Accept: "application/json",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) {
      throw new TrendingSourceError(`The agency feed didn't answer within ${TIMEOUT_MS / 1000} s.`, 504);
    }
    throw new TrendingSourceError(`Couldn't reach the agency feed (${e instanceof Error ? e.message : String(e)}).`, 502);
  }
  const answer = { status: res.status, data: await res.json().catch(() => null) };
  return { answer, pauseMs: res.status === 503 ? pauseOf(res.headers.get("retry-after")) : 0 };
}

/** The agency's own `{ error }` text, capped, as a suffix ("" when it sent none). */
function theirs(a: Answer): string {
  const e = obj(a.data).error;
  return typeof e === "string" && e.trim() ? ` — “${e.trim().slice(0, 240)}”` : "";
}

function fail(a: Answer, what: string): never {
  if (a.status === 401 || a.status === 403) {
    throw new TrendingSourceError(`The agency feed refused our key (HTTP ${a.status})${theirs(a)}.`, 502);
  }
  if (a.status >= 200 && a.status < 300) {
    throw new TrendingSourceError(`The agency feed's ${what} answer wasn't readable JSON.`, 502);
  }
  throw new TrendingSourceError(`The agency feed's ${what} failed (HTTP ${a.status})${theirs(a)}.`, 502);
}

/** one page of /api/v1/trending, read under `where` (the Trending tab's rule, or "any" for the id scan) */
async function rawPage(q: TrendingQuery, where: "trending" | "any" = "any"): Promise<TrendingPage> {
  // TO1: `sort` is the stored source's (the agency's list is newest first) — never forwarded
  const { sort: _sort, ...upstream } = q;
  void _sort;
  const qs = querySearch(upstream);
  const a = await call("GET", `/api/v1/trending${qs ? `?${qs}` : ""}`);
  if (a.status !== 200 || !a.data) fail(a, "list");
  const d = obj(a.data);
  const { items, ruled } = readItems(Array.isArray(d.items) ? d.items : [], where);
  remember(items);
  return {
    items,
    next_cursor: typeof d.next_cursor === "string" && d.next_cursor ? d.next_cursor : null,
    total: typeof d.total === "number" && Number.isFinite(d.total) ? Math.max(items.length, d.total - ruled) : items.length,
  };
}

/** the Trending tab: never a `source: "profile"` item */
const list = (q: TrendingQuery): Promise<TrendingPage> => rawPage(q, "trending");

/** one item by id: remembered, else GET /api/v1/trending/{id} (404 = gone); a missing route (405 / 501)
 *  falls back to the scan */
async function get(id: string): Promise<TrendingItem | null> {
  const known = recall(id);
  if (known) return known;
  const a = await call("GET", `/api/v1/trending/${encodeURIComponent(id)}`);
  if (a.status === 200) {
    const d = obj(a.data);
    const it = readItem("item" in d ? d.item : d);
    if (it && it.id === id) {
      remember([it]);
      return it;
    }
    return null;
  }
  if (a.status === 404) return null;
  if (a.status === 405 || a.status === 501) return (await scan(new Set([id]))).get(id) ?? null;
  fail(a, "item");
}

/** One followed profile's library — GET /api/v1/profiles/{handle}/reels | /posts?network&cursor&limit (404 = not
 *  followed → null); only that library's type is kept (reels "reel", posts "carousel"). */
async function library(lib: TrendingProfileLibrary, handle: string, q: { network?: string; cursor?: string; limit?: number }): Promise<TrendingProfileReels | null> {
  const sp = new URLSearchParams();
  if (q.network) sp.set("network", q.network);
  if (q.cursor) sp.set("cursor", q.cursor);
  if (q.limit) sp.set("limit", String(q.limit));
  const qs = sp.toString();
  const a = await call("GET", `/api/v1/profiles/${encodeURIComponent(handle)}/${lib}${qs ? `?${qs}` : ""}`);
  if (a.status === 404) return null;
  if (a.status !== 200 || !a.data) fail(a, `profile ${lib}`);
  const d = obj(a.data);
  const { items, ruled } = readItems(Array.isArray(d.items) ? d.items : [], "library", lib === "posts" ? "carousel" : "reel");
  remember(items);
  const p = obj(d.profile);
  return {
    profile: { handle: typeof p.handle === "string" && p.handle ? p.handle : handle, network: typeof p.network === "string" ? p.network.toLowerCase() : (q.network ?? ""), country: typeof p.country === "string" ? p.country.toUpperCase() : "" },
    items,
    next_cursor: typeof d.next_cursor === "string" && d.next_cursor ? d.next_cursor : null,
    total: typeof d.total === "number" && Number.isFinite(d.total) ? Math.max(items.length, d.total - ruled) : items.length,
  };
}

/** GET /api/v1/profiles/{handle}/highlights?network — 404 = not followed → null. Kept per handle + network;
*  `maxAgeMs` takes the kept answer while it is that young. */
async function highlights(handle: string, q: { network?: string; maxAgeMs?: number }): Promise<TrendingProfileHighlights | null> {
  const key = `${handle.toLowerCase()}|${q.network ?? ""}`;
  const hit = hlSeen.get(key);
  if (q.maxAgeMs && hit && Date.now() - hit.at < q.maxAgeMs) return hit.page;
  const a = await call("GET", `/api/v1/profiles/${encodeURIComponent(handle)}/highlights${q.network ? `?network=${encodeURIComponent(q.network)}` : ""}`);
  if (a.status === 404) {
    hlSeen.delete(key);
    return null;
  }
  if (a.status !== 200 || !a.data) fail(a, "profile highlights");
  const { skipped, ...page } = readHighlights(a.data, handle, q.network);
  if (skipped) console.info(`trending (agency): skipped ${skipped} of ${skipped + page.highlights.length} highlights of @${handle} (no media)`);
  hlSeen.delete(key);
  hlSeen.set(key, { at: Date.now(), page });
  while (hlSeen.size > HL_MAX) hlSeen.delete(hlSeen.keys().next().value as string);
  return page;
}

/** TH-AC1b — All content's page from the CRM: GET /api/v1/profiles/feed?team&platform&kind&sort&period&offset&limit
 *  (feed.ts crmFeedSearch; the CRM orders the whole list itself, the same index / sort / cache as its own All content).
 *  Each item is read by the SAME reader as a library's (readItems "library", the kind's type), + whose library it is
 *  listed under (the CRM's `profile: { handle, network }`); an item with no readable profile is skipped. The CRM lists
 *  the Reels it has no video for (`media: []`, `unavailable_reason: "link_only"`) — the Lab's libraries leave those
 *  out, so they are dropped here (into the one summary line), and `total` (the CRM's) can therefore be slightly above
 *  what the pages list. `profiles` ("<network>:<handle>" → the /api/v1/profiles profile) → FeedProfile. The cursor =
 *  the CRM's `next_offset` in our "f1." cursor (null at the end). */
export async function agencyFeed(q: FeedQuery): Promise<TrendingFeedPage> {
  const a = await call("GET", `/api/v1/profiles/feed?${crmFeedSearch(q)}`);
  if (a.status !== 200 || !a.data) fail(a, "All content");
  const d = obj(a.data);
  const { items, from } = readItems(Array.isArray(d.items) ? d.items : [], "library", q.kind === "posts" ? "carousel" : "reel");
  remember(items);
  const profiles: Record<string, FeedProfile> = {};
  for (const [k, v] of Object.entries(obj(d.profiles))) {
    // keyed by its own (read) network + handle; the key fills them in when the object leaves them out
    const at = k.indexOf(":");
    const p = readProfile({ ...(at > 0 ? { network: k.slice(0, at), handle: k.slice(at + 1) } : {}), ...obj(v) });
    if (p) profiles[profileKey(p.network, p.handle)] = feedProfileOf(p);
  }
  const out: FeedItem[] = [];
  const used: Record<string, FeedProfile> = {};
  items.forEach((it, n) => {
    const pr = obj(obj(from[n]).profile);
    const handle = typeof pr.handle === "string" ? pr.handle.trim().replace(/^@/, "") : "";
    const network = typeof pr.network === "string" ? pr.network.trim().toLowerCase() : "";
    if (!handle || !network) return;
    const k = profileKey(network, handle);
    out.push({ ...it, profile_handle: handle, profile_network: network });
    if (profiles[k]) used[k] = profiles[k];
  });
  if (out.length < items.length) console.info(`trending (agency): All content skipped ${items.length - out.length} of ${items.length} (no profile)`);
  const next = typeof d.next_offset === "number" && Number.isInteger(d.next_offset) && d.next_offset > 0 ? d.next_offset : null;
  return {
    items: out,
    next_cursor: next === null ? null : encodeFeedCursor(next, q.kind, q.sort),
    total: typeof d.total === "number" && Number.isFinite(d.total) ? Math.max(out.length, d.total) : out.length,
    sorted: labSortOf(d.sorted, q.kind) ?? q.sort,
    profiles: used,
  };
}

/** The agency's API is configured here (TRENDING_API_URL + TRENDING_API_KEY — source.ts getSource's rule) */
export const agencyConfigured = (): boolean => !!process.env.TRENDING_API_URL && !!process.env.TRENDING_API_KEY;

/** The store's walk (src/lib/trending/reconcile.ts): one GET of the agency's API through the same client (key, timeout,
*  the error words), the answer RAW — the walk reads every row through shape.ts itself, because it keeps the agency's
*  row as received. 404 → null (a profile no longer followed); any other failure throws. */
export async function agencyGet(path: string): Promise<unknown | null> {
  const a = await call("GET", path);
  if (a.status === 404) return null;
  if (a.status !== 200 || !a.data) fail(a, "walk");
  return a.data;
}

/** the whole list, live, in the section's order (404 = the agency has none → an empty list); every good answer is held for
 *  the profiles' favorites */
async function liveTypes(): Promise<AccountType[]> {
  const a = await call("GET", "/api/v1/account-types");
  if (a.status !== 404 && (a.status !== 200 || !a.data)) fail(a, "account types");
  const read = readAccountTypes(a.status === 404 ? { account_types: [] } : a.data);
  if (read.skipped.length) console.info(`trending (agency): skipped ${read.skipped.length} account types (no uuid id)`);
  const types = sortAccountTypes(read.entries.map((e) => e.type));
  typesSeen.held = { at: Date.now(), types };
  return types;
}
/** the types the profiles' favorites come from: the held ones, else one shared read. Never rejects ([] on a failure) */
function favoriteTypes(): Promise<AccountType[]> {
  const h = typesSeen.held;
  if (h && Date.now() - h.at <= TYPES_HOLD_MS) return Promise.resolve(h.types);
  return (typesSeen.flight ??= liveTypes()
    .catch((e: unknown): AccountType[] => {
      console.warn(`trending (agency): the account types didn't load (${e instanceof Error ? e.message : String(e)}) — the profiles' types without their favorites`);
      return [];
    })
    .finally(() => {
      typesSeen.flight = null;
    }));
}

export function agencySource(): TrendingFeed {
  return {
    kind: "agency",
    list,
    // MH1: held 10 min per instance, one read in flight shared, a failure never held (lib/trending/metaHold.ts)
    async meta(t?: MetaHoldTimings) {
      return heldMeta(
        "agency",
        async () => {
          const a = await call("GET", "/api/v1/trending/meta");
          if (a.status !== 200 || !a.data) fail(a, "meta");
          return readMeta(a.data);
        },
        t,
      );
    },
    get,
    async getMany(ids) {
      const out = new Map<string, TrendingItem>();
      const rest: string[] = [];
      for (const id of ids) {
        const known = recall(id);
        if (known) out.set(id, known);
        else rest.push(id);
      }
      let first: unknown = null;
      await parallel(rest, 4, async (id) => {
        if (first) return;
        try {
          const it = await get(id);
          if (it) out.set(id, it);
        } catch (e) {
          first ??= e;
        }
      });
      if (first) throw first;
      return out;
    },
    async profiles() {
      const asked = favoriteTypes(); // beside the profiles' read, never after it
      const a = await call("GET", "/api/v1/profiles");
      if (a.status !== 200 || !a.data) fail(a, "profiles");
      const raw = obj(a.data).profiles;
      const list = (Array.isArray(raw) ? raw : []).map(readProfile).filter((p): p is TrendingProfile => p !== null);
      if (!list.some((p) => p.account_types?.length)) return list;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const types = await Promise.race([asked, new Promise<AccountType[]>((r) => (timer = setTimeout(() => r([]), TYPES_WAIT_MS)))]);
      clearTimeout(timer);
      const byId = new Map(types.filter((t) => t.favorite).map((t) => [t.id, t]));
      if (!byId.size) return list;
      return list.map((p) => (p.account_types ? { ...p, account_types: p.account_types.map((r) => ({ ...r, ...favoriteOf(byId.get(r.id)) })) } : p));
    },
    profileReels: (handle, q) => library("reels", handle, q),
    profilePosts: (handle, q) => library("posts", handle, q),
    profileHighlights: highlights,
    // All content (TH-AC1b): the CRM's page as it is (its media, the agency's URLs)
    feed: agencyFeed,
    // the full list, live; read-only
    async accountTypes() {
      return { account_types: await liveTypes(), source: "agency", as_of: new Date().toISOString() };
    },
  };
}
