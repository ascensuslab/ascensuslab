// Trending — a followed profile's library LIVE from the CRM (VL1, 2026-12-20). SERVER-ONLY (the read; the rest is pure).
// Why: the CRM's Trend Hub re-reads the views / likes of every followed profile's Reels and posts and imports new ones all
// day; the store's copy of a library catches up only through the hourly mirror. All content already takes its order and
// stats from the CRM (stored.ts feed); a profile's own page (its Reels, its posts) now does too:
//   read      GET /api/v1/sync/profiles/{id}?full=1 (id = "<network>:<handle>", the CRM's) — ONE call answers the
//             profile's whole library (reels + posts + highlights, each item the very object of /api/v1/profiles/{handle}/
//             reels | posts, etag included). Kept LIVE_MS per profile and server instance (the Reels and the Posts tabs
//             share it; a failed read is never kept); a page waits for it at most LIVE_WAIT_MS — past that, or on any
//             failure / a 404, the page answers from the store alone (as before VL1) and the read, when it lands, serves
//             the next view.
//   merge     (pure, stored.ts) every stored row the CRM lists takes the CRM's raw `stats`, merged as the writer does
//             (store.mergeStats: a null keeps the held value) — the order, the ↗ multipliers and the tiles all read
//             them; an item the CRM lists that the store does not hold at all
//             (the mirror's lag: a new Reel) is answered from the CRM's card (its URLs, the profile's current models).
//             A row the store holds but hides (deleted, files gone for good) stays hidden; a row the CRM no longer lists
//             keeps its stored stats (KP1). Media, copies, marks: always the store's.

import { agencyConfigured, agencyGet } from "@/lib/trending/agency";
import { inLibrary, readItem } from "@/lib/trending/shape";
import { mergeStats } from "@/lib/trending/store";
import type { TrendingItem } from "@/lib/trending/types";

/** a profile's live library kept this long per server instance (the same as All content's first page) */
export const LIVE_MS = 60_000;
const LIVE_MAX = 100;
/** a page waits this long for the CRM's answer before it answers from the store alone */
export const LIVE_WAIT_MS = 8_000;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});

export type LiveKind = "reel" | "carousel";
export type LiveEntry = { item: TrendingItem; raw: Obj };
export type LiveLibrary = {
  /** id → the CRM's raw `stats` object, for every listed item that carries one */
  stats: Map<string, Obj>;
  /** the listed items a library can show (readable, of this kind, source profile, a file), by id */
  items: Map<string, LiveEntry>;
};
export type LiveProfileLibrary = Record<LiveKind, LiveLibrary>;

/** one kind's list of the sync answer → its live library. Pure. */
function readKind(list: unknown[], kind: LiveKind): LiveLibrary {
  const stats = new Map<string, Obj>();
  const items = new Map<string, LiveEntry>();
  for (const v of list) {
    const o = obj(v);
    const id = typeof o.id === "string" ? o.id : "";
    if (!id) continue;
    if (o.stats && typeof o.stats === "object" && !Array.isArray(o.stats)) stats.set(id, o.stats as Obj);
    const it = readItem(o);
    if (it && it.id === id && it.type === kind && inLibrary(it) && it.media.length > 0) items.set(id, { item: it, raw: o });
  }
  return { stats, items };
}

/** GET /api/v1/sync/profiles/{id}?full=1's answer → the live library (null = no reels / posts list: not readable). Pure. */
export function readLiveLibrary(data: unknown): LiveProfileLibrary | null {
  const d = obj(data);
  if (!Array.isArray(d.reels) || !Array.isArray(d.posts)) return null;
  return { reel: readKind(d.reels, "reel"), carousel: readKind(d.posts, "carousel") };
}

/** the CRM's id of a followed profile: the one its /profiles row carries, else "<network>:<handle>" (the CRM's rule) */
export function crmProfileId(p: { handle: string; network: string; raw?: unknown }): string {
  const id = obj(p.raw).id;
  return typeof id === "string" && id.includes(":") ? id : `${p.network}:${p.handle}`;
}

/** a stored agency row with the CRM's live stats (the row itself when the CRM lists none for it) — merged as the writer
 *  merges a new version (store.mergeStats, KP1: a stat the CRM sends null keeps the held one). Pure. */
export function withLiveStats<R extends { id: string; raw: unknown }>(row: R, live: LiveLibrary | null | undefined): R {
  const s = live?.stats.get(row.id);
  return s ? { ...row, raw: { ...obj(row.raw), stats: mergeStats(obj(row.raw).stats, s) } } : row;
}

/** an item only the CRM holds, as a library answers it (stored.ts itemOut's library form: source profile, the profile,
 *  its current models). Pure. */
export function crmLibraryItem(e: LiveEntry, p: { handle: string; models?: string[] | null }): TrendingItem {
  const models = p.models ?? e.item.profile_models;
  const out: TrendingItem = { ...e.item, source: "profile", profile: { handle: p.handle } };
  if (models) out.profile_models = models;
  else delete out.profile_models;
  return out;
}

/** The live ids the store does not show: those listed by the CRM, not among `held` (the store's visible rows) → the
 *  candidates to answer from the CRM's card (the caller drops the ones the store holds but hides). Pure. */
export function liveOnlyIds(live: LiveLibrary | null | undefined, held: ReadonlySet<string>): string[] {
  return live ? [...live.items.keys()].filter((id) => !held.has(id)) : [];
}

// ── the read (kept, bounded) ──

const kept = new Map<string, { at: number; p: Promise<LiveProfileLibrary | null> }>();

/** the profile's live library: kept LIVE_MS, else one GET (a 404 / an unreadable answer = null — kept as well; a failed
 *  read is never kept). Never throws: a failure is one log line and null. */
export function liveProfileLibrary(p: { handle: string; network: string; raw?: unknown }): Promise<LiveProfileLibrary | null> {
  if (!agencyConfigured()) return Promise.resolve(null);
  const key = `${p.network}:${p.handle}`.toLowerCase();
  const hit = kept.get(key);
  if (hit && Date.now() - hit.at < LIVE_MS) return hit.p;
  if (kept.size >= LIVE_MAX) for (const k of [...kept.keys()].slice(0, LIVE_MAX / 2)) kept.delete(k);
  const read = agencyGet(`/api/v1/sync/profiles/${encodeURIComponent(crmProfileId(p))}?full=1`).then(readLiveLibrary);
  kept.set(key, { at: Date.now(), p: read });
  return read.catch((e: unknown) => {
    if (kept.get(key)?.p === read) kept.delete(key);
    console.warn(`trending (live): @${p.handle}'s library from the CRM failed (${e instanceof Error ? e.message : String(e)}) — from the store`);
    return null;
  });
}

/** what a page waits for: the live library, or null once LIVE_WAIT_MS have passed (the read goes on and is kept) */
export function liveWithin<T>(read: Promise<T | null>, ms = LIVE_WAIT_MS): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((done) => {
    timer = setTimeout(() => done(null), ms);
  });
  return Promise.race([read, late]).finally(() => clearTimeout(timer));
}
