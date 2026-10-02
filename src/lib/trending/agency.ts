// Trending (2026-09-30) — the agency's read API as a TrendingSource. SERVER-ONLY.
// Base = TRENDING_API_URL, `Authorization: Bearer TRENDING_API_KEY` (never logged, never echoed),
// 15 s per call. Every answer is read through shape.ts: an item that can't be shown (the live feed's
// `media: []` + `unavailable_reason`, an unknown type, no usable id) is skipped, never shown half-read —
// ONE summary line per list call ("trending (agency): skipped 3 of 50 (no media)"), not one per item.
// Failures become TrendingSourceError: 401 / 403 → 502 "refused our key", other non-2xx → 502 with the
// agency's own `{ error }` text appended (passthrough, capped), timeout → 504, unreachable → 502.
// get(id) is not in Daniel's spec: it asks GET /api/v1/trending/{id} first (harmless when that
// route doesn't exist) and else scans the newest SCAN_PAGES pages of both states for the id — the
// copy route re-reads an item by id so the client never sends a URL. PATCH (v1.1) answering 404 / 405
// / 501 = "unsupported" (the page keeps its local state and says so).
// Profiles (2026-09-30, Adam's second tab): profiles() = GET /api/v1/profiles; profileReels(handle) =
// GET /api/v1/profiles/{handle}/reels?network&cursor&limit (404 = not followed → null). GET
// /api/v1/trending/{id} now answers for every id, telegram and profile ("profile:instagram:CODE") alike:
// get() takes its 404 as "gone"; only a 405 / 501 (the route missing) falls back to the scan.
// Profile posts (2026-10-02): profilePosts(handle) = GET /api/v1/profiles/{handle}/posts — the same reader and
// page as the reels (library()); each library keeps only its own type (posts = "carousel", reels = "reel"),
// anything else is skipped into the one summary line ("not a carousel") — posts and reels never mix.
// Multi-select (2026-09-30): getMany(ids) — the remembered items, then get() for the rest (4 at a time). The items every list call
// read are kept for SEEN_TTL_MS (this server instance's memory, globalThis — each route is its own bundle),
// so the copy that follows a page's Send finds them without asking again. (The live feed answers
// GET /api/v1/trending/{id} with 405 — the route exists for PATCH — so without that it would scan.)

import type { TrendingSource } from "@/lib/trending/source";
import { TrendingSourceError } from "@/lib/trending/errors";
import { querySearch, readItem, readMeta, readProfile, type SkipReason } from "@/lib/trending/shape";
import { parallel } from "@/lib/parallel";
import type { TrendingItem, TrendingPage, TrendingProfile, TrendingProfileLibrary, TrendingProfileReels, TrendingQuery, TrendingType } from "@/lib/trending/types";

const TIMEOUT_MS = 15_000;
/** get(id)'s fallback: how many newest pages (100 items each, both states) it scans */
const SCAN_PAGES = 5;
const SEEN_TTL_MS = 60_000;
const SEEN_MAX = 3000;

const G = globalThis as typeof globalThis & { __rsTrendingSeen?: Map<string, { at: number; item: TrendingItem }> };
const seen = (G.__rsTrendingSeen ??= new Map());
function remember(items: TrendingItem[]) {
  const now = Date.now();
  for (const it of items) {
    seen.delete(it.id); // re-insert: the Map's order is the age order
    seen.set(it.id, { at: now, item: it });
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
    const page = await list({ status: "all", limit: 100, ...(cursor ? { cursor } : {}) });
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
 *  `only` (a profile's library): an item of another type is left out too ("not a carousel"). */
function readItems(raw: unknown[], only?: TrendingType): TrendingItem[] {
  const skips: SkipReason[] = [];
  const items = raw
    .map((v) => readItem(v, (s) => skips.push(s)))
    .filter((i): i is TrendingItem => {
      if (i && only && i.type !== only) skips.push({ id: i.id, reason: `not a ${only}` });
      return i !== null && (!only || i.type === only);
    });
  if (skips.length) {
    const by = new Map<string, number>();
    for (const s of skips) by.set(s.reason, (by.get(s.reason) ?? 0) + 1);
    const why = [...by].map(([r, n]) => (by.size === 1 ? r : `${n} ${r}`)).join(", ");
    console.info(`trending (agency): skipped ${skips.length} of ${raw.length} (${why})`);
  }
  return items;
}

async function call(method: "GET" | "PATCH", path: string, body?: unknown): Promise<Answer> {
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
  return { status: res.status, data: await res.json().catch(() => null) };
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

async function list(q: TrendingQuery): Promise<TrendingPage> {
  const qs = querySearch(q);
  const a = await call("GET", `/api/v1/trending${qs ? `?${qs}` : ""}`);
  if (a.status !== 200 || !a.data) fail(a, "list");
  const d = obj(a.data);
  const items = readItems(Array.isArray(d.items) ? d.items : []);
  remember(items);
  return {
    items,
    next_cursor: typeof d.next_cursor === "string" && d.next_cursor ? d.next_cursor : null,
    total: typeof d.total === "number" && Number.isFinite(d.total) ? d.total : items.length,
  };
}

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
  const items = readItems(Array.isArray(d.items) ? d.items : [], lib === "posts" ? "carousel" : "reel");
  remember(items);
  const p = obj(d.profile);
  return {
    profile: { handle: typeof p.handle === "string" && p.handle ? p.handle : handle, network: typeof p.network === "string" ? p.network.toLowerCase() : (q.network ?? ""), country: typeof p.country === "string" ? p.country.toUpperCase() : "" },
    items,
    next_cursor: typeof d.next_cursor === "string" && d.next_cursor ? d.next_cursor : null,
    total: typeof d.total === "number" && Number.isFinite(d.total) ? d.total : items.length,
  };
}

export function agencySource(): TrendingSource {
  return {
    kind: "agency",
    list,
    async meta() {
      const a = await call("GET", "/api/v1/trending/meta");
      if (a.status !== 200 || !a.data) fail(a, "meta");
      return readMeta(a.data);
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
      const a = await call("GET", "/api/v1/profiles");
      if (a.status !== 200 || !a.data) fail(a, "profiles");
      const raw = obj(a.data).profiles;
      return (Array.isArray(raw) ? raw : []).map(readProfile).filter((p): p is TrendingProfile => p !== null);
    },
    profileReels: (handle, q) => library("reels", handle, q),
    profilePosts: (handle, q) => library("posts", handle, q),
    async setModelsDone(id, names) {
      // Fable's contract, pending Adam's word (2026-09-30): PATCH { models_done } replaces the list. A 400 /
      // 422 is his validation — its text goes to the page verbatim.
      const a = await call("PATCH", `/api/v1/trending/${encodeURIComponent(id)}`, { models_done: names });
      if (a.status >= 200 && a.status < 300) return "ok";
      if (a.status === 404 || a.status === 405 || a.status === 501) return "unsupported";
      if (a.status === 400 || a.status === 422) {
        const e = obj(a.data).error;
        throw new TrendingSourceError(typeof e === "string" && e.trim() ? e.trim().slice(0, 300) : `The agency refused the done-by list (HTTP ${a.status}).`, 400);
      }
      fail(a, "done-by update");
    },
    async setStatus(id, status) {
      const a = await call("PATCH", `/api/v1/trending/${encodeURIComponent(id)}`, { status });
      if (a.status >= 200 && a.status < 300) return "ok";
      if (a.status === 404 || a.status === 405 || a.status === 501) return "unsupported";
      fail(a, "status update");
    },
  };
}
