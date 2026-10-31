// Trending — what the agency's webhook does with an event (T1, 2026-10-14; BRIEF §3). SERVER-ONLY. The route
// (src/app/api/trending/webhook/route.ts) checks the bearer and hands the body here with the real writer; the store
// golden hands it fakes.
//   item.created / item.updated → read with shape.readItem (the one reader; `media: []` kept as a skipped row) →
//                                 upsertItem → enqueueCopies([id]) when its copy is pending AND it is a trend
//                                 (shape.inTrendingTab) → 200. A library item (source "profile") is never queued here
//                                 (CP1, 2026-10-17: the 10-16 push of ≈ 48 000 library items queued one run each) — it
//                                 is stored `lazy` and copied when displayed / used (store.ts askCopies).
//   item.deleted                → markDeleted (the row and its files stay, hidden) → 200
//   profile.updated             → upsertProfile (a profile new to us: its library comes with the next walk — never walked
//                                 here) → 200
//   anything else               → 200 { ok: true, ignored: true } (the agency: "please ignore any unknown event value")
//   a malformed body            → 400 (no event; no item.id; no profile.handle)
// The agency sends each event ONCE with no retry: a write that fails is logged and still answered 200 (a 5xx would buy
// nothing) — the daily walk (reconcile.ts) is what makes the store complete. Each event keeps its one log line.
// RT1 (2026-10-31, docs/TRENDING.md "Live (RT1)"): after a SUCCESSFUL write the writer's `ring` tells the open Trending
// pages to re-read (live.ts ringTrendingLive — a public Realtime Broadcast doorbell, no data). It rings for item.created
// of an item the Trending tab shows (shape.inTrendingTab, with media — a `media: []` row is never listed) whose row
// changed (upsertItem's action new / changed — an unchanged row has nothing new to show), and for item.deleted when a
// row was marked; item.updated ONLY when it creates the row (a trend first seen through an update — the ≈ 36 000 daily
// updates of known rows never ring; the page's 3-minute / focus poll keeps covering those), never a library item (source
// "profile"), never profile.updated. One ring per call at most, after the write and the queue (a
// queue that fails does not stop it — the row landed); a ring that fails is one log line and the answer stays 200.
// The mirror (SY1, 2026-10-31 — the agency's contract; docs/TRENDING.md "The mirror (SY1)"):
//   item.created / item.updated  the row keeps the item's `etag`; an item.updated whose etag equals the stored one writes
//                                NOTHING (no seen_at, no queue, no ring) — its one log line says "unchanged (etag)"
//   profile.updated              + the /profiles fields and the etag (store.profileColumns); a changed etag marks the
//                                library dirty (the hourly mirror refreshes it)
//   profile.deleted              { profile: { id, handle, network } } → removed_at + its library items deleted_at + its
//                                highlights removed_at (store.removeProfiles — soft)
//   account_type.updated / .deleted   { account_type } → upsert / { account_type: { id } } → removed_at
//   model_brief.updated / .deleted    { model_brief } → upsert / { model_brief: { id } } → deleted_at
// A malformed body of a known event is a 400 (no id / handle); every other rule above is unchanged. The hourly mirror
// (mirror.ts) is the net for what a webhook missed.

import type { TrendingItem, TrendingProfile } from "@/lib/trending/types";
import { inTrendingTab, readEtag, readItem } from "@/lib/trending/shape";
import type { TrendingLiveEvent } from "@/lib/trending/liveTopic";

export const ITEM_EVENTS: ReadonlySet<string> = new Set(["item.created", "item.updated", "item.deleted"]);
export const PROFILE_EVENT = "profile.updated";
/** SY1 (2026-10-31): the mirror contract's events */
export const PROFILE_DELETED = "profile.deleted";
export const ACCOUNT_TYPE_EVENTS: ReadonlySet<string> = new Set(["account_type.updated", "account_type.deleted"]);
export const MODEL_BRIEF_EVENTS: ReadonlySet<string> = new Set(["model_brief.updated", "model_brief.deleted"]);

/** the writer, as the webhook uses it (store.ts with the admin client bound; the golden's fakes) */
export type WebhookWriter = {
  upsertItem(item: TrendingItem, raw: unknown): Promise<{ action: string; pending: boolean }>;
  markDeleted(id: string): Promise<boolean>;
  upsertProfile(raw: unknown): Promise<{ created: boolean; dirty?: boolean; profile: TrendingProfile } | null>;
  enqueueCopies(ids: string[]): Promise<number>;
  /** RT1: ring the open Trending pages (the route: live.ts ringTrendingLive, after the answer) */
  ring(event: Extract<TrendingLiveEvent, "item.created" | "item.deleted">): Promise<void>;
  log(line: string): void;
  /** SY1: the etag stored for an item (null = none) — an item.updated carrying the same one writes nothing */
  storedEtag(id: string): Promise<string | null>;
  /** SY1: profile.deleted — the profile removed_at, its library deleted_at, its highlights removed_at (no network = every
   *  network of the handle) */
  removeProfile(p: { handle: string; network: string | null }): Promise<{ profiles: number; items: number; highlights: number }>;
  upsertAccountType(raw: unknown): Promise<{ created: boolean } | null>;
  removeAccountType(id: string): Promise<boolean>;
  upsertModelBrief(raw: unknown): Promise<{ created: boolean } | null>;
  deleteModelBrief(id: string): Promise<boolean>;
};

export type WebhookAnswer = { status: number; body: Record<string, unknown> };

const clean = (s: string, n = 80) => s.replace(/[^\w.:@-]/g, "_").slice(0, n);
const why = (e: unknown) => (e instanceof Error ? e.message : String(e));
type Obj = Record<string, unknown>;
const objOf = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null);
/** an object's id as the agency sends it (a string, 1–200) — "" when unusable */
const idOf = (o: Obj | null): string => {
  const id = typeof o?.id === "string" ? o.id.trim() : "";
  return id.length <= 200 ? id : "";
};

/** One webhook body → the answer (see the header). Never throws. */
export async function handleWebhook(body: unknown, w: WebhookWriter): Promise<WebhookAnswer> {
  const b = body && typeof body === "object" && !Array.isArray(body) ? (body as { event?: unknown; item?: unknown; profile?: unknown; account_type?: unknown; model_brief?: unknown }) : null;
  if (!b || typeof b.event !== "string" || !b.event.trim()) {
    return { status: 400, body: { error: "the body is { event, item }, { event, profile }, { event, account_type } or { event, model_brief }" } };
  }
  if (b.event === PROFILE_EVENT) {
    const p = b.profile && typeof b.profile === "object" ? (b.profile as { handle?: unknown; network?: unknown; models?: unknown }) : null;
    const handle = typeof p?.handle === "string" ? p.handle : "";
    if (!handle || handle.length > 200) return { status: 400, body: { error: "profile.handle missing" } };
    const network = typeof p?.network === "string" ? p.network : "?";
    const models = Array.isArray(p?.models) ? p.models.length : 0;
    w.log(`trending webhook: ${PROFILE_EVENT} ${clean(network, 20)}:${clean(handle)} models ${models}`);
    try {
      const r = await w.upsertProfile(p);
      if (!r) w.log(`trending webhook: ${PROFILE_EVENT} ${clean(handle)} not stored (not a readable profile)`);
      else if (r.created) w.log(`trending webhook: ${PROFILE_EVENT} ${clean(handle)} is new — its library comes with the next walk`);
    } catch (e) {
      w.log(`trending webhook: ${PROFILE_EVENT} ${clean(handle)} not stored (${why(e)})`);
    }
    return { status: 200, body: { ok: true } };
  }
  if (b.event === PROFILE_DELETED) {
    // SY1: { profile: { id: "network:handle", handle, network } } — the handle, else the id's
    const p = objOf(b.profile);
    const fromId = /^([a-z][a-z0-9_-]{0,23}):(.+)$/.exec(idOf(p));
    const handle = (typeof p?.handle === "string" && p.handle.trim() ? p.handle : (fromId?.[2] ?? "")).trim().replace(/^@/, "");
    if (!handle || handle.length > 200) return { status: 400, body: { error: "profile.handle missing" } };
    const network = typeof p?.network === "string" && p.network.trim() ? p.network.trim().toLowerCase() : (fromId?.[1] ?? null);
    w.log(`trending webhook: ${PROFILE_DELETED} ${clean(network ?? "?", 20)}:${clean(handle)}`);
    try {
      await w.removeProfile({ handle, network });
    } catch (e) {
      w.log(`trending webhook: ${PROFILE_DELETED} ${clean(handle)} not stored (${why(e)})`);
    }
    return { status: 200, body: { ok: true } };
  }
  if (ACCOUNT_TYPE_EVENTS.has(b.event) || MODEL_BRIEF_EVENTS.has(b.event)) {
    // SY1: { account_type } / { model_brief } — upsert on .updated, removed_at / deleted_at on .deleted
    const types = ACCOUNT_TYPE_EVENTS.has(b.event);
    const what = types ? "account_type" : "model_brief";
    const o = objOf(types ? b.account_type : b.model_brief);
    const id = idOf(o);
    if (!id) return { status: 400, body: { error: `${what}.id missing` } };
    w.log(`trending webhook: ${b.event} ${clean(id)}`);
    try {
      if (b.event.endsWith(".deleted")) await (types ? w.removeAccountType(id) : w.deleteModelBrief(id));
      else if (!(await (types ? w.upsertAccountType(o) : w.upsertModelBrief(o)))) w.log(`trending webhook: ${b.event} ${clean(id)} not stored (not a readable ${what.replace("_", " ")})`);
    } catch (e) {
      w.log(`trending webhook: ${b.event} ${clean(id)} not stored (${why(e)})`);
    }
    return { status: 200, body: { ok: true } };
  }
  if (!ITEM_EVENTS.has(b.event)) {
    w.log(`trending webhook: ignored event ${clean(b.event, 40)}`);
    return { status: 200, body: { ok: true, ignored: true } };
  }
  const raw = b.item && typeof b.item === "object" ? (b.item as { id?: unknown; etag?: unknown }) : null;
  const id = typeof raw?.id === "string" || typeof raw?.id === "number" ? String(raw.id) : "";
  if (!id || id.length > 200) return { status: 400, body: { error: "item.id missing" } };
  const shown = id.replace(/[^\w.:-]/g, "_").slice(0, 80);
  // SY1: an item.updated carrying the etag we already hold is a version we have — nothing written, queued or rung (a
  // failed read of the stored etag → written as usual)
  const etag = b.event === "item.updated" ? readEtag(raw?.etag) : null;
  if (etag) {
    const had = await w.storedEtag(id).catch(() => null);
    if (had === etag) {
      w.log(`trending webhook: ${b.event} ${shown} unchanged (etag)`);
      return { status: 200, body: { ok: true } };
    }
  }
  w.log(`trending webhook: ${b.event} ${shown}`);
  /** RT1: set once the write landed (see the header) */
  let ring: "item.created" | "item.deleted" | null = null;
  try {
    if (b.event === "item.deleted") {
      if (await w.markDeleted(id)) ring = "item.deleted";
    } else {
      const item = readItem(raw, undefined, { keepEmpty: true });
      if (!item) w.log(`trending webhook: ${clean(id)} not stored (not a readable item)`);
      else {
        const r = await w.upsertItem(item, raw);
        // RT1: a created event whose row is new or changed — or an UPDATED event that creates the row (a trend we first see
        // through an update; rare, and the ≈ 36 000 daily updates of known rows never ring)
        const fresh = b.event === "item.created" ? r.action !== "unchanged" : r.action === "new";
        if (fresh && inTrendingTab(item) && item.media.length > 0) ring = "item.created";
        // CP1: eager for a trend only — a library item's copy waits to be asked for
        if (r.pending && inTrendingTab(item)) await w.enqueueCopies([item.id]);
      }
    }
  } catch (e) {
    w.log(`trending webhook: ${clean(id)} not stored (${why(e)})`);
  }
  if (ring) {
    try {
      await w.ring(ring);
    } catch (e) {
      w.log(`trending live: ring failed (${why(e)})`);
    }
  }
  return { status: 200, body: { ok: true } };
}
