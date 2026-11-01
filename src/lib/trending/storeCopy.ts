// Trending — the store's copier (T1, 2026-10-14; BRIEF §4): what the Trigger.dev task trending-copy runs
// (src/trigger/trendingCopy.ts). SERVER-ONLY.
// For each id: read the row; copy only a `pending` one, or a `failed` one tried fewer than MAX_COPY_ATTEMPTS times; every
// media index through copy.ts (the one copier: originals byte for byte, never re-encoded, the TRENDING_MAX_COPY_BYTES cap,
// the DNS check on every hop, HEAD-and-reuse, immutable puts, the video's poster via ensurePoster) to the SHARED key
// (copy.ts sharedItemKey — trending/{network}/{id}/{n}.{ext}); then `files`, copy_status done, copied_at. A failure (an
// expired link, over the cap, a 404) → failed, copy_attempts + 1, the words in copy_error — and the next id goes on (one
// item never fails the task). Every write is conditional on the version read (agency_updated_at / scraped_at): a row
// the webhook changed meanwhile is left pending for its own task.
// Media changed since the last copy (a new media[].url): the new files go under NEW indexes (max n + 1 …) — the old
// keys stay (originals are sacred; nothing is ever deleted).
// Highlights the same (sharedHighlightKey — trending/highlights/{handle}/{id.stamp}/{n}.{ext}, + the cover), profile
// avatars to sharedAvatarKey (trending/profiles/{network}/{handle}/avatar-{hash}.{ext}).
// CP1 (2026-10-17, docs/TRENDING.md "Copies on demand (CP1)"): the TASK never copies a `lazy` row (a library item nobody
// asked for — askCopies flips it to pending before queueing it; a run queued before phase-bf finds its library rows lazy
// and leaves them). copyStoredNow is the in-process path for an item USED (the Copy sheet's run, copyRun.ts): lazy rows
// too, the row done at once, and copy.ts copyMany then answers from the shared copy (no per-user download).
// One storage (OS1, 2026-11-01 — docs/TRENDING.md "One storage (OS1)"): the agency's files sit in OUR bucket under its own
// keys (trends/…, on our host — own storage by media.ts's host rule). copy.ts passes such a file through (nothing fetched,
// nothing put) and its `files` entry records the agency's key; a pass-through video whose poster is on our host too records
// THAT poster (posterForStored) — no still is made, nothing is written into the agency's trends/ namespace. A pass-through
// with no poster on our host, and every video copied from another host, get the still as before (d.poster).

import type { SupabaseClient } from "@supabase/supabase-js";
import { R2_PUBLIC } from "@/lib/r2";
import { isOwnStorageUrl } from "@/lib/media";
import { ensurePoster } from "@/lib/posterServer";
import { parallel } from "@/lib/parallel";
import { MAX_COPY_FILES, copyMany, extOf, sharedAvatarKey, sharedCoverKey, sharedHighlightKey, sharedItemKey, type KeyFor } from "@/lib/trending/copy";
import { highlightAsItem, readItem } from "@/lib/trending/shape";
import { MAX_COPY_ATTEMPTS, dbError, type CopyPayload, type CopyStatus, type StoredFile } from "@/lib/trending/store";
import type { TrendingCopiedItemFile, TrendingHighlight, TrendingHighlightMedia, TrendingItem, TrendingMedia } from "@/lib/trending/types";

/** items copied side by side inside one task (each copies its own files through copy.ts's 4 lanes) */
const ITEM_LANES = 3;

export type CopyOutcome = { id: string; result: "done" | "failed" | "skipped" | "changed"; files?: number; error?: string };
export type CopySummary = { done: number; failed: number; skipped: number; changed: number; outcomes: CopyOutcome[] };

/** the copier's tools (the golden passes fakes) */
export type CopyDeps = { copy: typeof copyMany; poster: (url: string) => Promise<string | null> };
const realDeps: CopyDeps = { copy: copyMany, poster: async (url) => (await ensurePoster(url))?.url ?? null };

const words = (e: unknown): string => (e instanceof Error ? e.message : String(e)).slice(0, 500);
const keyOf = (url: string, fallback: string): string => (url.startsWith(`${R2_PUBLIC()}/`) ? url.slice(R2_PUBLIC().length + 1) : fallback);
/** a copy this call makes: pending, failed with attempts left — and `lazy` only when the caller USES the item (copyStoredNow) */
const due = (status: CopyStatus, attempts: number, lazy = false): boolean =>
  status === "pending" || (status === "failed" && attempts < MAX_COPY_ATTEMPTS) || (lazy && status === "lazy");

/** What a stored file records as its poster (OS1). `use` = this poster as it is: a picture has none; a PASS-THROUGH video
 *  (the media's URL is on our storage and the file IS that URL — copy.ts copyOne) whose media carries a poster on our
 *  storage too → the agency's (the source's thumbnail, saved beside the video). `make` = the still is made next to this
 *  file (d.poster → posterServer.ensurePoster): a video copied from another host, a pass-through with no poster on our
 *  storage (today's behaviour, both). Pure. */
export type PosterChoice = { use: string | null } | { make: string };
export function posterForStored(m: Pick<TrendingMedia, "kind" | "url" | "poster_url">, fileUrl: string): PosterChoice {
  if (m.kind !== "video") return { use: null };
  if (fileUrl === m.url && isOwnStorageUrl(m.url) && isOwnStorageUrl(m.poster_url)) return { use: m.poster_url };
  return { make: fileUrl };
}

/** Copy `media` of `item` (≤ MAX_COPY_FILES per call) with `keyFor` → our files, positional. Throws the first failure. */
async function copyAll(d: CopyDeps, item: TrendingItem, keyFor: KeyFor, n0: number): Promise<StoredFile[]> {
  const out: StoredFile[] = [];
  const all = item.media.map((_, i) => i);
  for (let i = 0; i < all.length; i += MAX_COPY_FILES) {
    const which = all.slice(i, i + MAX_COPY_FILES);
    const got: TrendingCopiedItemFile[] = await d.copy("store", [{ item, which }], { keyFor });
    for (let k = 0; k < which.length; k++) {
      const m = item.media[which[k]];
      const f = got[k];
      const poster = posterForStored(m, f.url);
      out.push({
        n: n0 + which[k],
        key: keyOf(f.url, keyFor(item, which[k], extOf(m))),
        url: f.url,
        poster_url: "make" in poster ? await d.poster(poster.make) : poster.use,
        bytes: f.bytes,
        content_type: m.content_type,
        src: m.url,
      });
    }
  }
  return out;
}

/** the files already there when every one was copied from the URL the media has now (nothing to do) */
const current = (files: StoredFile[] | null, media: readonly { url: string }[]): boolean =>
  !!files && files.length === media.length && media.every((m, k) => files[k]?.src === m.url && !!files[k]?.url);

type ItemRow = { id: string; network: string; raw: unknown; media: TrendingMedia[]; files: StoredFile[] | null; copy_status: CopyStatus; copy_attempts: number; agency_updated_at: string; deleted_at: string | null };

async function copyItemRow(admin: SupabaseClient, d: CopyDeps, row: ItemRow, lazy = false): Promise<CopyOutcome> {
  if (!due(row.copy_status, row.copy_attempts, lazy) || !row.media.length) return { id: row.id, result: "skipped" };
  const write = async (patch: Record<string, unknown>): Promise<boolean> => {
    const { data, error } = await admin.from("trending_items").update(patch).eq("id", row.id).eq("agency_updated_at", row.agency_updated_at).select("id");
    if (error) throw dbError(error, "copy write");
    return !!data?.length;
  };
  try {
    const read = readItem(row.raw, undefined, { keepEmpty: true });
    if (!read) throw new Error("the stored agency row is not readable any more");
    const item: TrendingItem = { ...read, media: row.media };
    if (current(row.files, row.media)) {
      const ok = await write({ copy_status: "done", copy_error: null, copied_at: new Date().toISOString() });
      return { id: row.id, result: ok ? "done" : "changed", files: row.files!.length };
    }
    const n0 = row.files?.length ? Math.max(...row.files.map((f) => f.n)) + 1 : 0;
    const files = await copyAll(d, item, (it, k, ext) => sharedItemKey(it.network, it.id, n0 + k, ext), n0);
    const ok = await write({ files, copy_status: "done", copy_error: null, copied_at: new Date().toISOString() });
    return { id: row.id, result: ok ? "done" : "changed", files: files.length };
  } catch (e) {
    const error = words(e);
    const ok = await write({ copy_status: "failed", copy_attempts: row.copy_attempts + 1, copy_error: error }).catch(() => false);
    return { id: row.id, result: ok ? "failed" : "changed", error };
  }
}

type HighlightRow = {
  id: string;
  handle: string;
  network: string;
  title: string;
  cover_url: string | null;
  cover_key: string | null;
  original_url: string;
  scraped_at: string | null;
  scraped_by: string;
  media: TrendingHighlightMedia[];
  files: StoredFile[] | null;
  copy_status: CopyStatus;
  copy_attempts: number;
};

/** a lone picture as an item for copy.ts (a cover, an avatar) */
const pictureItem = (id: string, network: string, handle: string, url: string): TrendingItem => ({
  id,
  type: "carousel",
  network,
  country: "",
  status: "todo",
  author_handle: `@${handle}`,
  original_url: "",
  caption: null,
  tags: [],
  model: null,
  models: [],
  models_done: [],
  added_by: { id: "", name: "—" },
  created_at: new Date(0).toISOString(),
  updated_at: new Date(0).toISOString(),
  media: [{ kind: "image", url, poster_url: null, width: 0, height: 0, duration_seconds: null, bytes: null, content_type: /\.png(\?|$)/i.test(url) ? "image/png" : /\.webp(\?|$)/i.test(url) ? "image/webp" : "image/jpeg" }],
});

async function copyHighlightRow(admin: SupabaseClient, d: CopyDeps, row: HighlightRow): Promise<CopyOutcome> {
  if (!due(row.copy_status, row.copy_attempts) || !row.media.length) return { id: row.id, result: "skipped" };
  const write = async (patch: Record<string, unknown>): Promise<boolean> => {
    let q = admin.from("trending_highlights").update(patch).eq("id", row.id);
    q = row.scraped_at ? q.eq("scraped_at", row.scraped_at) : q.is("scraped_at", null);
    const { data, error } = await q.select("id");
    if (error) throw dbError(error, "highlight copy write");
    return !!data?.length;
  };
  try {
    const h: TrendingHighlight = { id: row.id, title: row.title, cover_url: row.cover_url, original_url: row.original_url, scraped_at: row.scraped_at ?? "", scraped_by: row.scraped_by, media: row.media };
    const item = highlightAsItem({ handle: row.handle, network: row.network, country: "" }, h);
    const files = current(row.files, row.media) ? row.files! : await copyAll(d, item, (it, k, ext) => sharedHighlightKey(row.handle, it.id, k, ext), 0);
    // the cover: a picture next to the stories — its failure never fails the highlight
    let cover: Record<string, unknown> = {};
    if (row.cover_url && !row.cover_key && !isOwnStorageUrl(row.cover_url)) {
      try {
        const pic = pictureItem(item.id, row.network, row.handle, row.cover_url);
        const [f] = await d.copy("store", [{ item: pic, which: [0] }], { keyFor: (it, _k, ext) => sharedCoverKey(row.handle, it.id, ext) });
        cover = { cover_key: keyOf(f.url, sharedCoverKey(row.handle, item.id, extOf(pic.media[0]))) };
      } catch (e) {
        console.warn(`trending copy: the cover of ${row.id} was not copied (${words(e)})`);
      }
    }
    const ok = await write({ files, ...cover, copy_status: "done", copy_error: null, copied_at: new Date().toISOString() });
    return { id: row.id, result: ok ? "done" : "changed", files: files.length };
  } catch (e) {
    const error = words(e);
    const ok = await write({ copy_status: "failed", copy_attempts: row.copy_attempts + 1, copy_error: error }).catch(() => false);
    return { id: row.id, result: ok ? "failed" : "changed", error };
  }
}

type ProfileRow = { handle: string; network: string; avatar_url: string | null; avatar_key: string | null };

async function copyAvatar(admin: SupabaseClient, d: CopyDeps, row: ProfileRow): Promise<CopyOutcome> {
  const id = `${row.network}:${row.handle}`;
  if (!row.avatar_url || row.avatar_key || isOwnStorageUrl(row.avatar_url)) return { id, result: "skipped" };
  try {
    const src = row.avatar_url;
    const pic = pictureItem(`avatar_${row.handle}`, row.network, row.handle, src);
    const [f] = await d.copy("store", [{ item: pic, which: [0] }], { keyFor: (_it, _k, ext) => sharedAvatarKey(row.network, row.handle, src, ext) });
    const key = keyOf(f.url, sharedAvatarKey(row.network, row.handle, src, extOf(pic.media[0])));
    const { data, error } = await admin.from("trending_profiles").update({ avatar_key: key }).eq("handle", row.handle).eq("network", row.network).eq("avatar_url", src).select("handle");
    if (error) throw dbError(error, "avatar write");
    return { id, result: data?.length ? "done" : "changed", files: 1 };
  } catch (e) {
    // no attempts column on a profile: the next walk queues it again
    return { id, result: "failed", error: words(e) };
  }
}

/** The task's work (see the header): every id in the payload, ITEM_LANES at a time. Never throws for one id. */
export async function copyStored(
  admin: SupabaseClient,
  payload: CopyPayload,
  log: (line: string) => void = console.info,
  d: CopyDeps = realDeps,
  opts: { lazy?: boolean } = {},
): Promise<CopySummary> {
  const out: CopySummary = { done: 0, failed: 0, skipped: 0, changed: 0, outcomes: [] };
  const take = (o: CopyOutcome) => {
    out[o.result]++;
    out.outcomes.push(o);
    log(`trending-copy ${o.id}: ${o.result}${o.files != null ? ` (${o.files} files)` : ""}${o.error ? ` — ${o.error}` : ""}`);
  };
  const ids = [...new Set(payload.ids ?? [])].slice(0, 25);
  if (ids.length) {
    const { data, error } = await admin.from("trending_items").select("id, network, raw, media, files, copy_status, copy_attempts, agency_updated_at, deleted_at").in("id", ids);
    if (error) throw dbError(error, "copy read");
    const rows = (data ?? []) as ItemRow[];
    await parallel(rows, ITEM_LANES, async (row) => take(await copyItemRow(admin, d, row, !!opts.lazy).catch((e) => ({ id: row.id, result: "failed" as const, error: words(e) }))));
    for (const id of ids) if (!rows.some((r) => r.id === id)) take({ id, result: "skipped", error: "no such row" });
  }
  const hl = [...new Set(payload.highlights ?? [])].slice(0, 25);
  if (hl.length) {
    const { data, error } = await admin
      .from("trending_highlights")
      .select("id, handle, network, title, cover_url, cover_key, original_url, scraped_at, scraped_by, media, files, copy_status, copy_attempts")
      .in("id", hl);
    if (error) throw dbError(error, "highlight copy read");
    await parallel((data ?? []) as HighlightRow[], ITEM_LANES, async (row) => take(await copyHighlightRow(admin, d, row).catch((e) => ({ id: row.id, result: "failed" as const, error: words(e) }))));
  }
  for (const a of [...new Set(payload.avatars ?? [])].slice(0, 25)) {
    const at = a.indexOf(":");
    if (at < 1) continue;
    const { data, error } = await admin.from("trending_profiles").select("handle, network, avatar_url, avatar_key").eq("network", a.slice(0, at)).eq("handle", a.slice(at + 1)).limit(1);
    if (error) throw dbError(error, "avatar read");
    const row = ((data ?? []) as ProfileRow[])[0];
    if (row) take(await copyAvatar(admin, d, row));
  }
  return out;
}

/** CP1 — items USED (the Copy sheet's run): their store copies made now, in this process, lazy rows included (25 per
 *  call of copyStored) → each row done (or failed with its words, exactly as the task writes it). Never throws: a
 *  failure here only means the caller's own per-user copy runs as before. → the summary (null = it could not run). */
export async function copyStoredNow(admin: SupabaseClient, ids: readonly string[], log: (line: string) => void = console.info, d: CopyDeps = realDeps): Promise<CopySummary | null> {
  const list = [...new Set(ids.filter((s) => typeof s === "string" && s.length > 0))];
  if (!list.length) return null;
  const out: CopySummary = { done: 0, failed: 0, skipped: 0, changed: 0, outcomes: [] };
  try {
    for (let i = 0; i < list.length; i += 25) {
      const s = await copyStored(admin, { ids: list.slice(i, i + 25) }, log, d, { lazy: true });
      out.done += s.done;
      out.failed += s.failed;
      out.skipped += s.skipped;
      out.changed += s.changed;
      out.outcomes.push(...s.outcomes);
    }
    return out;
  } catch (e) {
    console.warn(`trending copy: the store copies were not made in place (${words(e)}) — the per-user copy goes on`);
    return null;
  }
}
