"use client";

// The clip picker's sources (slice U3a, 2026-10-12; CHANGES §8.9 "Change inputs", HAIRLINE_PLAN D9 — bulk starts from
// the Run popover's Change inputs: Trending · History · Upload). Client-only reads; nothing here spends.
//   Trending — GET /api/trending?type=reel (the tracker's reels this account can use — the route's own default list),
//              a tile = the reel's poster (the stored item's), its length; the file is copied onto our storage only
//              when Run is pressed: POST /api/trending/copy { items } in chunks (the route's caps: ≤ 50 items, ≤ 60
//              files per call — the Trending page's chunking, restated here, ≈ 8 a call);
//   History  — the account's own clips: its finished video outputs (generations, RLS select-own, the newest 60) and
//              the clips its runs were made from (a Wan row's job clip, an upscale's source) — already on our storage;
//   Upload   — the presign upload (uploadClient.uploadFile), drop or choose, up to 50; a video gets its poster there.
//   Saved    — SV1 (2026-10-19, docs/SAVED.md): the user's Saved reels (GET /api/saved/items — every folder), a tile = the
//              reel's poster + its length, `folders` = the folders it sits in (+ their ancestors) for the picker's folder
//              menu; picking one = its trending id, copied at Run exactly as a Trending pick (the copy on demand runs).
//              PI1 (2026-10-28): a post's picture saved by itself is not a clip source here (docs/TO_IMPLEMENT.md) — skipped.
// A clip over the graph's Measure cap is cut to its first seconds before the run (/api/video/trim — the Run sheet's
// rule, up to the trim route's 30 s).

import { createClient } from "@/lib/supabase/client";
import { ROW_COLUMNS, type GenRow } from "@/lib/jobs";
import { posterUrlOf } from "@/lib/poster";
import { uploadFile } from "@/lib/uploadClient";
import { mediaKindOf } from "@/components/models/modelsView";
import type { TrendingCopiedItemFile, TrendingItem, TrendingListAnswer } from "@/lib/trending/types";
import type { Source } from "./popoverView";

/** one tile of the picker */
export type PoolClip = {
  /** unique across sources: "tr:<item id>" · "gen:<url>" · "up:<n>" */
  id: string;
  source: Source;
  /** the tile's picture (a poster, a still); null = the tile's empty ground */
  thumb: string | null;
  /** the clip on our storage (Trending: null until it is copied) */
  url: string | null;
  /** its length in seconds; null = not known yet (read from the file) */
  seconds: number | null;
  /** a Trending reel's item id (the copy route re-reads it by id — the client never sends its URL) — Saved's too */
  trendingId?: string;
  /** Saved: the folders it sits in, with their ancestors (the folder menu filters by them) */
  folders?: string[];
  /** an upload still going (counts only — no spinner) */
  busy?: boolean;
  error?: string | null;
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** the tracker's reels (a reel = one video) */
export async function readTrending(limit = 50): Promise<PoolClip[]> {
  const res = await fetch(`/api/trending?type=reel&limit=${limit}`, { cache: "no-store" });
  const b = (await res.json().catch(() => null)) as (TrendingListAnswer & { error?: string }) | null;
  if (!res.ok || !b || !Array.isArray(b.items)) throw new Error(b?.error ?? `HTTP ${res.status}`);
  const out: PoolClip[] = [];
  for (const it of b.items as TrendingItem[]) {
    const m = it.media?.[0];
    if (!m || m.kind !== "video") continue;
    out.push({ id: `tr:${it.id}`, source: "Trending", thumb: m.poster_url || null, url: null, seconds: m.duration_seconds && m.duration_seconds > 0 ? m.duration_seconds : null, trendingId: it.id });
  }
  return out;
}

/** SV1: the Saved reels (every folder, saved newest first) — the folders each sits in come with it */
export async function readSaved(): Promise<PoolClip[]> {
  const res = await fetch("/api/saved/items?limit=500", { cache: "no-store" });
  const b = (await res.json().catch(() => null)) as { entries?: { item: TrendingItem; slide?: number | null; saves: { folder_id: string }[] }[]; error?: string } | null;
  if (!res.ok || !b || !Array.isArray(b.entries)) throw new Error(b?.error ?? `HTTP ${res.status}`);
  const out: PoolClip[] = [];
  for (const e of b.entries) {
    // PI1: a picture saved by itself never stands for its post's clip
    if (typeof e.slide === "number") continue;
    const m = e.item.media?.[0];
    if (!m || m.kind !== "video") continue;
    out.push({
      id: `sv:${e.item.id}`,
      source: "Saved",
      thumb: m.poster_url || null,
      url: null,
      seconds: m.duration_seconds && m.duration_seconds > 0 ? m.duration_seconds : null,
      trendingId: e.item.id,
      folders: e.saves.map((s) => s.folder_id),
    });
  }
  return out;
}

const isVideoUrl = (u: unknown): u is string => typeof u === "string" && /^https?:/.test(u) && mediaKindOf(u) === "video";
/** the account's own clips: finished video outputs + the clips its runs were made from (newest first, deduped) */
export async function readHistory(limit = 60): Promise<PoolClip[]> {
  const { data, error } = await createClient()
    .from("generations")
    .select(ROW_COLUMNS)
    .eq("status", "completed")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  const seen = new Set<string>();
  const out: PoolClip[] = [];
  const add = (url: string, seconds: number | null) => {
    if (seen.has(url)) return;
    seen.add(url);
    out.push({ id: `gen:${url}`, source: "History", thumb: posterUrlOf(url), url, seconds });
  };
  for (const row of (data ?? []) as GenRow[]) {
    const p = isObj(row.params) ? row.params : {};
    for (const u of row.image_urls ?? []) if (isVideoUrl(u)) add(u, null);
    const job = isObj(p.job) ? p.job : null;
    const clip = job && isObj(job.clip) ? job.clip.url : job?.clip;
    if (isVideoUrl(clip)) add(clip, null);
    const up = isObj(p.upscale) ? p.upscale : null;
    if (up && isVideoUrl(up.sourceUrl)) add(up.sourceUrl, typeof up.sourceSeconds === "number" && up.sourceSeconds > 0 ? up.sourceSeconds : null);
  }
  return out;
}

let upSeq = 0;
/** an upload's tile (its blob preview) and the upload itself: resolves with the file on our storage */
export function startUpload(file: File): { clip: PoolClip; done: Promise<string> } {
  const id = `up:${++upSeq}-${Date.now().toString(36)}`;
  const clip: PoolClip = { id, source: "Upload", thumb: null, url: null, seconds: null, busy: true };
  return { clip, done: uploadFile(file) };
}

/** the Trending picks onto our storage, in chunks (the route's ≈ 8 files a call) → url + length by item id */
export async function copyTrending(ids: readonly string[], chunk = 8): Promise<Map<string, { url: string; seconds: number | null }>> {
  const out = new Map<string, { url: string; seconds: number | null }>();
  for (let i = 0; i < ids.length; i += chunk) {
    const part = ids.slice(i, i + chunk);
    const res = await fetch("/api/trending/copy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: part.map((id) => ({ id, media: [0] })) }),
    });
    const d = (await res.json().catch(() => null)) as { files?: TrendingCopiedItemFile[]; error?: unknown } | null;
    if (!res.ok || !Array.isArray(d?.files) || d.files.length !== part.length) {
      throw new Error(typeof d?.error === "string" ? d.error : `the copy failed (HTTP ${res.status})`);
    }
    d.files.forEach((f, k) => out.set(f.id || part[k], { url: f.url, seconds: typeof f.seconds === "number" && f.seconds > 0 ? f.seconds : null }));
  }
  return out;
}

/** POST /api/video/trim — the first `seconds` of one of the user's own clips → the new file */
export async function trimClip(url: string, seconds: number): Promise<string> {
  const res = await fetch("/api/video/trim", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, seconds }) });
  const b = (await res.json().catch(() => null)) as { url?: string; error?: string } | null;
  if (!res.ok || typeof b?.url !== "string") throw new Error(b?.error ?? `the clip could not be trimmed (HTTP ${res.status})`);
  return b.url;
}

/** run `f` over `xs`, `lanes` at a time, in order */
export async function inLanes<T, R>(xs: readonly T[], lanes: number, f: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(xs.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(lanes, xs.length) }, async () => {
      while (next < xs.length) {
        const i = next++;
        out[i] = await f(xs[i], i);
      }
    }),
  );
  return out;
}
