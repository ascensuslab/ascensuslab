"use client";

// The Bulk staging store (BulkCtx) — Bulk › Clips · Wan 3.0 (docs/CHARACTERS_BULK_WAN.md §8.5):
// every staged clip becomes one Wan 3.0 video of ONE saved character. The clips reuse
// `videos` + measureVideo; the `wan` state is the seed's `wan` shape (character, outfit,
// background, notes, extra, describe, analyze, settings) plus the user's characters, the Atlas
// key status and per-clip overrides keyed by staged clip id. runClips() uploads the local clips
// to OUR R2 and POSTs /api/bulk/batch-wan; the caller navigates to the batch monitor, where the
// engine runs it. The videos are billed by Atlas to the user's own key (BYOK); the app's only
// spend is Gemini's analysis (≈ $0.01 a clip) when it is on.
// The outfit and the background come from the account's wardrobe library ("Wardrobe
// (2026-09-25b)"): the form keeps ids (the seed's shape) and every pick is checked against that
// list — an outfit that isn't in it means the character's default outfit (what the server does
// with an absent outfitId), a background that isn't in it means none.
// Redesign 2026-09 (R2): clips over CLIP_MAX_SECONDS are trimmed to their first 14 s on the
// server at ingest (a local clip is uploaded first, then POST /api/video/trim; 3 in flight) —
// the staged clip becomes the cut ({url, originalUrl, seconds 14, trimmed}); the old "over 14 s"
// refusal is only the safety net for a trim that failed. The batch-wide labelled references
// (props) ride in the form (`props`, uploaded on add) and in the body.
// Bulk's images and video-frames modes (templates, the caption → submit image run, the frame
// capture) were REMOVED with the image pipeline on 2026-09-26 — archive/image-pipeline/README.md,
// tag image-pipeline-final.
// Bulk › Photos · Qwen 2.1 (2026-09-29, docs/BULK_SWAP.md): a second mode beside clips — `mode`
// ("clips" | "photos", localStorage["rs.bulk.mode"], default clips; a seed switches it), the
// photos + the Image form's fields in `photos` (useBulkPhotos), runPhotos() → POST
// /api/bulk/batch-swap. The characters and the wardrobe read here serve both modes.
// Versions (refpick 2026-09-30): the character's face / body / expressions picture is its ★ default
// unless another saved version was picked in the bar's references panel — `refPicks` (characterId
// → role → asset id, Studio's shape), seeded at mount from the Video draft's picks (never written
// back), checked on every characters read (a deleted version = the ★ default again), and sent as
// `refAssets` (only the roles picked away from ★) — the route puts those versions in the snapshot.
// A Reuse-in-Bulk seed carries the snapshot's picture URLs (`refUrls`), matched to versions.
// Per-clip Misc (2026-09-30, docs/CHARACTERS_BULK_WAN.md "Per-clip Misc"): a clip may carry its OWN
// references instead of the batch's Misc — `WanClipOverride.props` (absent = the batch's, a list,
// possibly empty = its own), edited in the clip's sheet (addClipPropUrl / removeClipProp /
// setClipProps, copy-on-write from the batch's), checked per clip (the 10-picture cap), sent as
// `clips[i].overrides.props`, restored by a Reuse seed.
// Bulk › Carousels · Nano Banana (2026-10-04, docs/BULK_CAROUSELS.md): the fourth mode — `carousels`
// (useBulkCarousels): photos × one character, each photo one carousel (the slide plan, the face version) on
// the user's own Atlas key; runCarousels() → POST /api/bulk/batch-carousel. A `carousel` seed switches to it.
// Bulk › Upscale · BytePlus (2026-09-30, docs/BULK_UPSCALE.md — opus5-changes/2026-09-30-bulk-upscale/):
// the third mode — `upscale` (useBulkUpscale below): clips, each upscaled WHOLE to one resolution
// (720p | 1080p, 60 fps) on the user's own Atlas key. The clips are Bulk › Clips' own kind
// (StagedVideo, measureVideo, the grid) with `whole` set — never trimmed; they upload at Queue
// like the clips (uploadStagedClips, shared with runClips), then POST /api/bulk/batch-upscale; the
// caller opens /bulk/{id}, where the engine runs it. Each mode keeps its own form across a switch
// (one store above the three screens); the upscale form's URLs + resolution also survive a reload
// (localStorage["rs.bulk.upscale.draft"]).

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { parallel } from "@/lib/parallel";
import { uploadFile } from "@/lib/uploadClient";
import {
  MAX_WAN_CLIPS,
  takeBulkSeed,
  type BulkSeed,
  type BulkSwapSeedBody,
  type BulkUpscaleSeed,
  type BulkWanSeed,
} from "@/lib/bulk-handoff";
import { MAX_UPSCALE_CLIPS, estUpscaleBatch } from "@/lib/bulkUpscale";
import { isOwnStorageUrl } from "@/lib/media";
import { wanItemJob } from "@/lib/bulkWan";
import {
  characterToWan,
  defaultAsset,
  fetchCharacters,
  type CharacterAsset,
  type CharacterRole,
  type CharacterWithAssets,
} from "@/lib/characters";
import { refPickOf, refPickedOf, restoreRefPicks, type SwapRefAssets, type SwapRefPicks } from "@/components/studio/useSwapImage";
import { readVideoRefPicks, setRolePick } from "@/components/studio/useWanVideo";
import type { WardrobeItem } from "@/lib/wardrobe";
import { useWardrobe } from "@/lib/useWardrobe";
import { UPSCALE_USD_PER_SECOND, estWanUsd, isUpscaleResolution, type UpscaleResolution } from "@/lib/pricing";
import { CLIP_MAX_SECONDS, MAX_PROPS, PROP_LABEL_ERROR, checkJob, propLabelOk, uploads } from "@/lib/wan/compose";
import { wanAutoDuration, wanSettings } from "@/lib/wan/settings";
import type { WanFile } from "@/lib/wan/request";
import type { WanProp, WanRatio, WanResolution } from "@/lib/wan/types";
import type { KeyMeta } from "@/components/ui/AtlasKeyPanel";
import { useKeyMeta } from "@/components/rail/AccountPopover";
import { WAN_NO_KEY_NOTICE } from "@/components/bulk/batchEngineCore";
import { toast } from "@/components/ui/feedback";
import { useBulkPhotos } from "@/components/bulk/useBulkPhotos";
import { useBulkCarousels } from "@/components/bulk/useBulkCarousels";

export { MAX_WAN_CLIPS }; // bulk-handoff.ts (§8.2)
/** Bulk › Upscale: the clip cap (src/lib/bulkUpscale.ts — /api/bulk/batch-upscale answers 400 over it). */
export { MAX_UPSCALE_CLIPS };
/** Bulk › Photos (useBulkPhotos): the photo cap (src/lib/bulkSwap.ts), the staged photo, the seed. */
export { MAX_SWAP_PHOTOS, type StagedPhoto } from "@/components/bulk/useBulkPhotos";
export { MAX_CAROUSEL_PHOTOS } from "@/components/bulk/useBulkCarousels";
export type { BulkSwapSeedBody };

/** The modes of the drop-up above the Bulk bar: "Clips · Wan 3.0" | "Photos · Qwen 2.1" | "Upscale · BytePlus" |
 *  "Carousels · Nano Banana". */
export type BulkMode = "clips" | "photos" | "upscale" | "carousels";
const MODE_KEY = "rs.bulk.mode";
/** A seed that opens Bulk in photos mode, pre-filled (a swap batch's "Reuse these inputs in Bulk"). */
export function swapBulkSeed(swap: BulkSwapSeedBody): BulkSeed {
  return { swap };
}

/** §8.2's BulkSeed.wan (Slice I owns the type in bulk-handoff.ts). */
export type WanSeed = BulkWanSeed;
/** A seed that opens Bulk in clips mode (the reuse chips; the Board sends its own). */
export function wanBulkSeed(wan: WanSeed): BulkSeed {
  return { wan };
}

/** WAN_BULK_MOCK — a dry run for testing without Slice I's route: nothing is uploaded and
 *  nothing is POSTed; the would-be body goes to the console. Keep it false. */
const WAN_BULK_MOCK: boolean = false;

export type StagedVideo = {
  id: string;
  file?: File; // absent for remote (R2) clips (a seed's, or a trimmed clip's cut)
  name: string;
  url: string; // object URL (local) or https R2 url (remote) — never uploads
  duration: number;
  width: number; // 0 = browser can't decode this codec · -1 = metadata loading (remote)
  height: number;
  remote?: boolean; // https source (our storage)
  /** clips mode: the clip was over CLIP_MAX_SECONDS and `url` is now its first 14 s (the cut) */
  trimmed?: boolean;
  /** clips mode: the untrimmed clip on our storage (a trimmed clip's source) */
  originalUrl?: string;
  /** clips mode: the server trim of an over-long clip — running, or failed (trimError) */
  trim?: "trimming" | "failed";
  trimError?: string;
  /** upscale mode: the WHOLE clip goes (≤ 60 s) — never trimmed to Wan's 14 s (wanTrimPending) */
  whole?: boolean;
};

/** One clip's upload in a Queue run (instant feedback, 2026-09-26): "waiting" for a lane,
 *  "uploading" (its file is in flight to OUR R2), "done" (its R2 URL is back — a url-backed clip
 *  is done at once), "failed" (the run stopped; the tile says "upload failed" until the next
 *  Queue). Keyed by staged clip id; empty outside a run. */
export type ClipUploadState = "waiting" | "uploading" | "done" | "failed";

/** Server trims in flight at once (Bulk ingest, §5 R2). */
const TRIM_PARALLEL = 3;
/** Only pictures already in our R2 bucket can be added by URL (the server refuses anything else). */
const STORAGE_ORIGIN = "https://storage.realstagram.ai/";

// ── clips mode (Wan 3.0) ─────────────────────────────────────────────────────

/** `audio` (Sound, 2026-09-26): batch-wide only, no per-clip override; false = silent videos. */
export type WanStageSettings = { resolution: WanResolution; ratio: WanRatio; duration: number | "auto"; audio: boolean };
export type WanStageForm = {
  characterId: string | null;
  /** undefined = the character's default outfit · null = no outfit · a wardrobe outfit id */
  outfitId: string | null | undefined;
  /** null = no background (backgrounds are opt-in per batch) · a wardrobe background id */
  backgroundId: string | null;
  notes: string;
  extra: string;
  describe: boolean;
  /** the batch-wide "Analyze every clip with Gemini" toggle */
  analyze: boolean;
  settings: WanStageSettings;
  /** the batch-wide labelled references (props): `url` is "" while the picture uploads
   *  (such a row takes no token and is not sent); `preview` = the local picture meanwhile */
  props: WanStageProp[];
  /** the versions picked per character (characterId → role → asset id; a role left out = the ★
   *  default) — the character's own defaults are not touched */
  refPicks: SwapRefPicks;
};
type WanStageProp = { uid: string; url: string; name?: string; label: string; preview?: string };
/** One clip's override: `on` = the override panel is open and counts; a blank notes / extra
 *  field and duration null inherit the batch's value. */
export type WanClipOverride = {
  on: boolean;
  notes: string;
  extra: string;
  duration: number | "auto" | null;
  /** R8: this clip's own outfit / background — undefined = the batch's, null = none (the clip's
   *  own clothes / background), a wardrobe id. Independent of `on` (set from the selection sheet). */
  outfitId?: string | null;
  backgroundId?: string | null;
  /** Per-clip Misc (2026-09-30): this clip's own labelled references INSTEAD of the batch's
   *  (replace, not append) — undefined = the batch's, [] = none for this clip. Our files only (every
   *  entry has its url). Independent of `on` (set from the clip's sheet). */
  props?: WanProp[];
};

/** The references as they are sent (a list of {url, name?, label}): only the ones with a url — a
 *  batch picture still uploading has none yet. Pure. */
const wanReadyProps = (list: readonly { url: string; name?: string; label: string }[]): WanProp[] =>
  list.filter((p) => p.url).map((p) => ({ url: p.url, ...(p.name ? { name: p.name } : {}), label: p.label }));

/** A list of labelled references as a seed / a caller gives it → the clean list (our storage, a
 *  valid label — trimmed, the display name ≤ 200, ≤ MAX_PROPS); not a list → undefined (= the
 *  batch's). Pure. */
export function wanCleanProps(raw: unknown): WanProp[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: WanProp[] = [];
  for (const x of raw) {
    const p = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
    if (!isOwnStorageUrl(p.url) || !propLabelOk(p.label)) continue;
    const name = typeof p.name === "string" ? p.name.trim().slice(0, 200) : "";
    out.push({ url: p.url, ...(name ? { name } : {}), label: p.label.trim() });
  }
  return out.slice(0, MAX_PROPS);
}

/** Per-clip Misc (2026-09-30), the store's setters as pure steps over the overrides (every id of a
 *  selection; a clip still on the batch's list starts from `base` = the batch's ready references —
 *  copy-on-write). `list` undefined = back to the batch's; a list = that list for every id. */
export function withClipProps(
  prev: Readonly<Record<string, WanClipOverride>>,
  ids: readonly string[],
  list: readonly WanProp[] | undefined,
): Record<string, WanClipOverride> {
  const next = { ...prev };
  for (const id of ids) {
    const o: WanClipOverride = { ...(prev[id] ?? WAN_OVERRIDE0) };
    if (list === undefined) delete o.props;
    else o.props = list.map((p) => ({ ...p }));
    next[id] = o;
  }
  return next;
}
/** `add` appended to each clip's list (its own, else a copy of `base`); a clip already at MAX_PROPS
 *  is left as it is. */
export function withClipPropAdded(
  prev: Readonly<Record<string, WanClipOverride>>,
  ids: readonly string[],
  base: readonly WanProp[],
  add: WanProp,
): Record<string, WanClipOverride> {
  const next = { ...prev };
  for (const id of ids) {
    const cur = prev[id]?.props ?? base;
    if (cur.length >= MAX_PROPS) continue;
    next[id] = { ...(prev[id] ?? WAN_OVERRIDE0), props: [...cur.map((p) => ({ ...p })), { ...add }] };
  }
  return next;
}
/** The reference at `index` of each clip's list (its own, else a copy of `base`) removed — the rest
 *  is its own list (possibly empty = no references). An index past a clip's list leaves it. */
export function withClipPropRemoved(
  prev: Readonly<Record<string, WanClipOverride>>,
  ids: readonly string[],
  base: readonly WanProp[],
  index: number,
): Record<string, WanClipOverride> {
  const next = { ...prev };
  for (const id of ids) {
    const cur = prev[id]?.props ?? base;
    if (index < 0 || index >= cur.length) continue;
    next[id] = { ...(prev[id] ?? WAN_OVERRIDE0), props: cur.filter((_, i) => i !== index).map((p) => ({ ...p })) };
  }
  return next;
}

/** Per-clip Misc (2026-09-30): what a clip's sheet shows — its own references (`own`) or the
 *  batch's, each with the token it takes in THIS clip's job (its own outfit / background shift the
 *  numbers). A batch reference still uploading has url "" and its local `preview`, and no token. */
export type WanClipMisc = {
  own: boolean;
  props: { url: string; name?: string; label: string; preview?: string; token?: string }[];
};

/** A clip's own outfit / background id as it will be sent: undefined (the batch's) when absent or
 *  when the id is no longer in the wardrobe (of that kind); null = none; else the id. Pure. */
function wanOwnLookId(
  id: string | null | undefined,
  kind: "outfit" | "background",
  wardrobe: readonly WardrobeItem[],
): string | null | undefined {
  if (id === null) return null;
  if (typeof id !== "string" || !id) return undefined;
  return wardrobe.some((i) => i.id === id && i.kind === kind) ? id : undefined;
}

/** What a clip will wear / stand in (R8): the effective outfit and background — the clip's own
 *  when it has one (`own`), else the batch's; null = none. `batch.outfit` is the batch's RESOLVED
 *  outfit (the pick, or the character's default). Pure. */
export type WanClipLook = {
  outfit: WardrobeItem | null;
  outfitOwn: boolean;
  background: WardrobeItem | null;
  backgroundOwn: boolean;
  /** per-clip Misc (2026-09-30): the clip has its own references (possibly none) instead of the batch's */
  miscOwn: boolean;
};
function wanClipLook(
  ov: Pick<WanClipOverride, "outfitId" | "backgroundId" | "props"> | undefined,
  batch: { outfit: WardrobeItem | null; background: WardrobeItem | null },
  wardrobe: readonly WardrobeItem[],
): WanClipLook {
  const pick = (kind: "outfit" | "background", id: string | null | undefined, inherited: WardrobeItem | null) => {
    const own = wanOwnLookId(id, kind, wardrobe);
    if (own === undefined) return { item: inherited, own: false };
    return { item: own === null ? null : (wardrobe.find((i) => i.id === own) ?? null), own: true };
  };
  const o = pick("outfit", ov?.outfitId, batch.outfit);
  const b = pick("background", ov?.backgroundId, batch.background);
  return { outfit: o.item, outfitOwn: o.own, background: b.item, backgroundOwn: b.own, miscOwn: Array.isArray(ov?.props) };
}

const WAN_FORM0: WanStageForm = {
  characterId: null,
  outfitId: undefined,
  backgroundId: null,
  notes: "",
  extra: "",
  describe: false,
  analyze: true,
  settings: { resolution: "480p", ratio: "adaptive", duration: "auto", audio: true },
  props: [],
  refPicks: {},
};
export const WAN_OVERRIDE0: WanClipOverride = { on: false, notes: "", extra: "", duration: null };
/** Gemini's analysis of one clip on the app's OpenRouter key (the contract's flat estimate). */
const WAN_ANALYSIS_EST_USD = 0.01;
/** The server refuses a clip over this (src/lib/wan/media.ts MAX_CLIP_BYTES — server-only module). */
const WAN_MAX_CLIP_MB = 200;
const OVER_LONG = CLIP_MAX_SECONDS + 0.05; // the same 0.05 s grace as the server

/** A clip's length is over Wan's 14 s of reference video. */
const wanClipTooLong = (seconds: number) => seconds > OVER_LONG;
/** An over-long clip whose server trim is still to come or running (not failed, not done). An
 *  upscale clip (`whole`) never is — ClipGrid shows "trimming" by this rule. */
export const wanTrimPending = (v: Pick<StagedVideo, "width" | "duration" | "trimmed" | "trim" | "whole">): boolean =>
  !v.whole && v.width > 0 && wanClipTooLong(v.duration) && !v.trimmed && v.trim !== "failed";

/** The outfit pick a batch is sent with, checked against the wardrobe: null → null (no outfit);
 *  an outfit that is in `items` → its id; anything else (undefined, or an id no longer there) →
 *  undefined = the character's default outfit (the server's rule for an absent outfitId). */
function wanOutfitId(items: readonly WardrobeItem[], pick: string | null | undefined): string | null | undefined {
  if (pick === null) return null;
  return pick && items.some((i) => i.id === pick && i.kind === "outfit") ? pick : undefined;
}
/** The background a batch uses: a background that is in `items`, else null (none). */
function wanBackgroundId(items: readonly WardrobeItem[], pick: string | null | undefined): string | null {
  return pick && items.some((i) => i.id === pick && i.kind === "background") ? pick : null;
}

/** Pictures picked in the finder that were not in the wardrobe read of that moment (`basis`) — one
 *  uploaded in the finder a moment ago, before Bulk's own read of the library came back. */
export type WanFreshPicks = { basis: readonly WardrobeItem[]; items: readonly WardrobeItem[] };
/** The wardrobe the Wan tab's picks are checked against: the last read, plus the fresh picks
 *  while that read is still the one they were made against. The next read replaces them — from
 *  then on a pick counts only when the server still has it. */
function wanKnownWardrobe(read: readonly WardrobeItem[], fresh: WanFreshPicks | null): readonly WardrobeItem[] {
  if (!fresh || fresh.basis !== read) return read;
  const extra = fresh.items.filter((p) => !read.some((i) => i.id === p.id));
  return extra.length > 0 ? [...read, ...extra] : read;
}

/** A seed's `wan` → the Wan form (pure). `characterId` is the seed's own (the hook checks it
 *  against the characters); outfitId absent = the character's default outfit, null = none;
 *  backgroundId absent / null = none. The picks are checked against the wardrobe later, when a
 *  batch is built — a seed may arrive before the library is read. */
function wanFormOfSeed(w: WanSeed): WanStageForm {
  const s = w.settings ?? {};
  return {
    characterId: typeof w.characterId === "string" && w.characterId ? w.characterId : null,
    outfitId: w.outfitId === null ? null : typeof w.outfitId === "string" && w.outfitId ? w.outfitId : undefined,
    backgroundId: typeof w.backgroundId === "string" && w.backgroundId ? w.backgroundId : null,
    notes: w.notes ?? "",
    extra: w.extra ?? "",
    describe: w.describe === true,
    analyze: w.analyze !== false,
    settings: {
      resolution: s.resolution ?? WAN_FORM0.settings.resolution,
      ratio: s.ratio ?? WAN_FORM0.settings.ratio,
      duration:
        s.duration === "auto" || (typeof s.duration === "number" && Number.isInteger(s.duration))
          ? s.duration
          : WAN_FORM0.settings.duration,
      audio: s.audio !== false, // absent (older batches / seeds) = on
    },
    props: (Array.isArray(w.props) ? w.props : [])
      .filter((p) => p && typeof p.url === "string" && p.url && propLabelOk(p.label))
      .slice(0, MAX_PROPS)
      .map((p, i) => ({
        uid: `seed-${i}-${p.url}`,
        url: p.url,
        ...(typeof p.name === "string" && p.name ? { name: p.name } : {}),
        label: p.label.trim(),
      })),
    refPicks: {}, // the caller keeps its own; the seed's picture URLs are matched separately (seedRefUrls)
  };
}

/** A seed's snapshot picture URLs (`refUrls`: {face?, body?, expressions?}; Reuse in Bulk) — only
 *  our storage's; null when it has none (an older seed: the picks stay as they are). */
function seedRefUrls(w: WanSeed): Partial<Record<CharacterRole, string>> | null {
  const raw = (w as WanSeed & { refUrls?: unknown }).refUrls;
  if (!raw || typeof raw !== "object") return null;
  const out: Partial<Record<CharacterRole, string>> = {};
  for (const role of ["face", "body", "expressions"] as const) {
    const u = (raw as Record<string, unknown>)[role];
    if (typeof u === "string" && u.startsWith(STORAGE_ORIGIN)) out[role] = u;
  }
  return out;
}

/** `picks` checked against the characters as read (Studio's rule): a character in `list` keeps only
 *  the versions that still exist and are not its ★ default (a deleted one = the default again); a
 *  character not in the list keeps its picks. The same object when nothing changes. Pure. */
function pruneRefPicks(picks: SwapRefPicks, list: readonly CharacterWithAssets[]): SwapRefPicks {
  let out = picks;
  for (const [cid, p] of Object.entries(picks)) {
    const c = list.find((x) => x.id === cid);
    if (!c) continue;
    const live = refPickedOf(c, picks);
    if ((["face", "body", "expressions"] as const).every((r) => (live[r] ?? null) === (p[r] ?? null))) continue;
    out = { ...out };
    if (Object.keys(live).length) out[cid] = live;
    else delete out[cid];
  }
  return out;
}
/** `picks` with character `c`'s entry = the versions `urls` are (restoreRefPicks: the ★ default =
 *  no pick; a URL that is no version of it any more = no pick). Pure. */
function withSeedPicks(picks: SwapRefPicks, c: CharacterWithAssets, urls: Partial<Record<CharacterRole, string>>): SwapRefPicks {
  const p = restoreRefPicks(c, {}, urls);
  const out = { ...picks };
  if (Object.keys(p).length) out[c.id] = p;
  else delete out[c.id];
  return out;
}

/** A seed's per-clip override (`BulkWanSeed.overrides[url]`) → the clip's WanClipOverride (`on`: the
 *  seed's notes / extra / length count), or null when there is none. The outfit / background: an id,
 *  null = none, anything else = the batch's; the Misc (2026-09-30): a list = its own (cleaned —
 *  wanCleanProps), absent = the batch's (every seed from before). Pure. */
export function wanOverrideOfSeed(o: NonNullable<WanSeed["overrides"]>[string] | undefined | null): WanClipOverride | null {
  if (!o || typeof o !== "object") return null;
  const od: unknown = o.duration; // the seed says a number; a hand-written one may say "auto"
  const lookId = (v: unknown) => (v === null ? null : typeof v === "string" && v ? v : undefined);
  const props = wanCleanProps(o.props);
  return {
    on: true,
    notes: typeof o.notes === "string" ? o.notes : "",
    extra: typeof o.extra === "string" ? o.extra : "",
    duration: od === "auto" ? "auto" : typeof od === "number" && Number.isInteger(od) && od >= 2 && od <= 30 ? od : null,
    ...(lookId(o.outfitId) !== undefined ? { outfitId: lookId(o.outfitId) } : {}),
    ...(lookId(o.backgroundId) !== undefined ? { backgroundId: lookId(o.backgroundId) } : {}),
    ...(props !== undefined ? { props } : {}),
  };
}

/** The length a clip's video gets: its override, else the batch's; "auto" = wanAutoDuration. */
function wanClipDuration(
  v: { duration: number },
  batch: number | "auto",
  ov?: WanClipOverride | null,
): { value: number | "auto"; seconds: number } {
  const value = ov?.on && ov.duration != null ? ov.duration : batch;
  return { value, seconds: value === "auto" ? wanAutoDuration(v.duration) : value };
}

export type WanClipView = {
  /** the video's length in seconds (auto resolved) */
  seconds: number;
  /** ≈ Atlas's price for this clip's video */
  usd: number;
  tooLong: boolean;
  /** the settings refusal for this clip (the server's wanSettings words), else null */
  problem: string | null;
};
export type WanStagingIssues = {
  blockers: string[];
  ready: boolean;
  cost: { atlasUsd: number; analysisUsd: number };
  perClip: Record<string, WanClipView>;
};

/** Everything clips mode derives — pure, so the bar, the tiles and a test agree. Blockers in
 *  the contract's order, in the bar's words (each stands alone under the Queue pill): key ·
 *  character · (wardrobe) · clips · reading · trimming · over 14 s (a failed trim) · undecodable ·
 *  (length) · (props) · (the job: ≤ 10 pictures) · uploading. */
function wanStagingIssues(a: {
  keyMeta: KeyMeta | null;
  characterId: string | null;
  character: CharacterWithAssets | null;
  charactersLoaded: boolean;
  charactersError: string | null;
  characterCount: number;
  /** an outfit / background id is picked (a seed's) and the wardrobe read has not come back yet —
   *  building the batch now would drop the pick (an id not in the list = the default / none) */
  wardrobeLoading?: boolean;
  clips: readonly StagedVideo[];
  overrides: Readonly<Record<string, WanClipOverride>>;
  settings: WanStageSettings;
  analyze: boolean;
  phase: "idle" | "uploading" | "creating";
  uploadedCount: number;
  /** the props (url "" = still uploading) */
  props?: readonly { url: string }[];
  /** checkJob's refusal of the clip job (e.g. more than 10 pictures), else null */
  jobProblem?: string | null;
  /** R8: each clip's own checkJob refusal (its own outfit / background count), by clip id */
  jobProblems?: Readonly<Record<string, string | null>>;
}): WanStagingIssues {
  const b: string[] = [];
  const s = (n: number, one: string, many: string) => (n === 1 ? one : many);
  // 1 · the key
  if (a.keyMeta === null) b.push("Checking your Atlas key…");
  else if (!a.keyMeta.set) b.push(WAN_KEY_BLOCKER);
  // 2 · the character
  if (!a.character) {
    if (a.charactersError || (a.charactersLoaded && a.characterCount === 0)) {
      b.push("Create a character first — Characters");
    } else if (a.characterId && !a.charactersLoaded) b.push("Loading your characters…");
    else b.push(WAN_CHARACTER_BLOCKER);
  } else if (!defaultAsset(a.character, "face")) {
    b.push(`${a.character.name} needs a face picture — add one in Characters`);
  }
  // (the wardrobe: a picked outfit / background can't be checked until the library is read)
  if (a.wardrobeLoading) b.push("Loading your wardrobe…");
  // 3 · the clips
  const n = a.clips.length;
  if (n === 0) b.push(WAN_CLIPS_BLOCKER);
  const loading = a.clips.filter((v) => v.width === -1).length;
  if (loading > 0) b.push(`Reading ${loading} ${s(loading, "clip", "clips")}…`);
  // 4 · over 14 s: trimmed to their first 14 s on the server; refused only when that failed
  const trimming = a.clips.filter(wanTrimPending).length;
  if (trimming > 0) b.push(`Trimming ${trimming} ${s(trimming, "clip", "clips")} to ${CLIP_MAX_SECONDS} s…`);
  const long = a.clips.filter((v) => v.width > 0 && wanClipTooLong(v.duration) && !wanTrimPending(v));
  if (long.length > 0) {
    b.push(
      `${long.length} ${s(long.length, "clip is", "clips are")} over ${CLIP_MAX_SECONDS} s and could not be trimmed — remove ${s(long.length, "it", "them")}`,
    );
  }
  // 5 · undecodable / too big
  const bad = a.clips.filter((v) => v.width === 0).length;
  if (bad > 0) {
    b.push(`${bad} ${s(bad, "clip", "clips")} this browser can’t read — remove ${s(bad, "it", "them")}`);
  }
  const big = a.clips.filter((v) => (v.file?.size ?? 0) > WAN_MAX_CLIP_MB * 1024 * 1024).length;
  if (big > 0) b.push(`${big} ${s(big, "clip is", "clips are")} over ${WAN_MAX_CLIP_MB} MB`);
  // (the length: the batch's, then each clip against Wan's 30 s in + out)
  const d = a.settings.duration;
  const batchLengthOk = d === "auto" || (Number.isInteger(d) && d >= 2 && d <= 30);
  if (!batchLengthOk) b.push("The length must be 2–30 s (or auto)");
  const perClip: Record<string, WanClipView> = {};
  let atlasUsd = 0;
  for (const v of a.clips) {
    const ov = a.overrides[v.id];
    const len = wanClipDuration(v, d, ov);
    const tooLong = v.width !== 0 && wanClipTooLong(v.duration);
    let problem: string | null = null;
    const inherits = !(ov?.on && ov.duration != null);
    if (v.duration > 0 && !tooLong && (batchLengthOk || !inherits)) {
      try {
        wanSettings({ resolution: a.settings.resolution, ratio: a.settings.ratio, duration: len.value }, v.duration);
      } catch (e) {
        problem = e instanceof Error ? e.message : String(e);
        b.push(`${v.name}: ${problem}`);
      }
    }
    if (!problem && a.jobProblems?.[v.id]) {
      problem = a.jobProblems[v.id];
      b.push(`${v.name}: ${problem}`);
    }
    const usd = estWanUsd(len.seconds, a.settings.resolution);
    atlasUsd += usd;
    perClip[v.id] = { seconds: len.seconds, usd, tooLong, problem };
  }
  // (the props: a picture still uploading has no url yet)
  const propsUp = (a.props ?? []).filter((p) => !p.url).length;
  if (propsUp > 0) b.push(`Uploading ${s(propsUp, "a prop", `${propsUp} props`)}…`);
  // (the clip job as Wan takes it — the server's checkJob, e.g. at most 10 pictures)
  if (a.jobProblem) b.push(a.jobProblem);
  // 6 · busy
  if (a.phase === "uploading") b.push(`Uploading the clips… ${a.uploadedCount} of ${a.clips.filter((v) => v.file).length}`);
  else if (a.phase === "creating") b.push("Creating the batch…");
  return {
    blockers: b,
    ready: b.length === 0 && a.phase === "idle",
    cost: { atlasUsd, analysisUsd: a.analyze ? n * WAN_ANALYSIS_EST_USD : 0 },
    perClip,
  };
}

/** The blockers the bar acts on (a click on the blocked Queue pill): the key opens the Atlas key
 *  dialog, the character opens the picker, the clips open the file picker. */
export const WAN_KEY_BLOCKER = "Save your Atlas key first";
export const WAN_CHARACTER_BLOCKER = "Pick a character first";
export const WAN_CLIPS_BLOCKER = "Add clips first";

/** The props' tokens as Wan will number them (compose.ts uploads(): the clip, the character's
 *  face → body → expression sheet → outfit, the background, then the props that have a url) —
 *  keyed by the prop's uid; {} without a character (the count depends on its pictures). Pure. */
function wanPropTokens(a: {
  character: CharacterWithAssets | null;
  outfit: WardrobeItem | null | undefined;
  background: WardrobeItem | null;
  props: readonly WanStageProp[];
}): { tokens: Record<string, string>; refTokens: Partial<Record<CharacterRole, string>>; problem: string | null } {
  if (!a.character || !defaultAsset(a.character, "face")) return { tokens: {}, refTokens: {}, problem: null };
  const ready = a.props.filter((p) => p.url);
  let job;
  try {
    const snap = characterToWan(a.character, { outfit: a.outfit, background: a.background });
    job = wanItemJob(
      { source_url: "clip" },
      {
        character: snap.character,
        background: (snap.background ?? null) as WanFile | null,
        notes: "",
        extra: "",
        describe: false,
        props: ready.map((p) => ({ url: p.url, label: p.label })),
      },
    );
  } catch (e) {
    return { tokens: {}, refTokens: {}, problem: e instanceof Error ? e.message : String(e) };
  }
  const tokens: Record<string, string> = {};
  // the character's pictures' tokens too (the references panel: face @Image1 …) — a picked version
  // takes its role's place, so the numbers are the ★ defaults' numbers
  const refTokens: Partial<Record<CharacterRole, string>> = {};
  for (const u of uploads(job)) {
    if (u.role === "prop" && u.index != null) tokens[ready[u.index].uid] = u.token;
    else if (u.char === 0 && (u.role === "face" || u.role === "body" || u.role === "expressions")) refTokens[u.role] = u.token;
  }
  let problem: string | null = null;
  try {
    checkJob(job);
  } catch (e) {
    problem = e instanceof Error ? e.message : String(e);
  }
  return { tokens, refTokens, problem };
}

/** POST /api/bulk/batch-wan's body (§8.3) — pure. `clips[i].url` is the clip's R2 URL.
 *  outfitId: absent = the character's default outfit (the server resolves it), null = none. */
export type WanBatchBody = {
  characterId: string;
  outfitId?: string | null;
  backgroundId: string | null;
  notes: string;
  extra: string;
  describe: boolean;
  analyze: boolean;
  settings: WanStageSettings;
  /** the labelled references every clip gets (readWanProps on the server) */
  props: WanProp[];
  /** the character's versions picked away from its ★ default (role → asset id); absent = all ★ */
  refAssets?: SwapRefAssets;
  clips: {
    url: string;
    name?: string;
    seconds?: number;
    width?: number;
    height?: number;
    notes?: string;
    extra?: string;
    duration?: number | "auto";
    /** R8: this clip's own outfit / background (absent = the batch's, null = none); per-clip Misc
     *  (2026-09-30): `props` = its own references instead of the batch's (absent = the batch's) */
    overrides?: { outfitId?: string | null; backgroundId?: string | null; props?: WanProp[] };
  }[];
};
export function wanBatchBody(a: {
  form: WanStageForm;
  character: CharacterWithAssets;
  clips: readonly { id: string; url: string; name: string; duration: number; width: number; height: number }[];
  overrides: Readonly<Record<string, WanClipOverride>>;
  /** the user's wardrobe: the form's picks are sent only when they are still in it */
  wardrobe: readonly WardrobeItem[];
}): WanBatchBody {
  const f = a.form;
  const outfitId = wanOutfitId(a.wardrobe, f.outfitId);
  const lookOf = (ov: WanClipOverride | undefined) => {
    const o = wanOwnLookId(ov?.outfitId, "outfit", a.wardrobe);
    const b = wanOwnLookId(ov?.backgroundId, "background", a.wardrobe);
    const props = Array.isArray(ov?.props) ? wanReadyProps(ov.props) : undefined;
    if (o === undefined && b === undefined && props === undefined) return {};
    return {
      overrides: {
        ...(o !== undefined ? { outfitId: o } : {}),
        ...(b !== undefined ? { backgroundId: b } : {}),
        ...(props !== undefined ? { props } : {}),
      },
    };
  };
  const refAssets = refPickedOf(a.character, f.refPicks ?? {});
  return {
    characterId: a.character.id,
    ...(Object.keys(refAssets).length ? { refAssets } : {}),
    ...(outfitId !== undefined ? { outfitId } : {}),
    backgroundId: wanBackgroundId(a.wardrobe, f.backgroundId),
    notes: f.notes,
    extra: f.extra,
    describe: f.describe,
    analyze: f.analyze,
    settings: { ...f.settings },
    props: wanReadyProps(f.props ?? []),
    clips: a.clips.map((v) => {
      const ov = a.overrides[v.id];
      return {
        url: v.url,
        ...(v.name ? { name: v.name } : {}),
        // the client probe; the server measures again at analyze/submit
        ...(v.duration > 0 ? { seconds: Math.round(v.duration * 1000) / 1000 } : {}),
        ...(v.width > 0 && v.height > 0 ? { width: v.width, height: v.height } : {}),
        ...(ov?.on && ov.notes.trim() ? { notes: ov.notes } : {}),
        ...(ov?.on && ov.extra.trim() ? { extra: ov.extra } : {}),
        ...(ov?.on && ov.duration != null ? { duration: ov.duration } : {}),
        ...lookOf(ov),
      };
    }),
  };
}

function measureVideo(file: File): Promise<{ url: string; dur: number; w: number; h: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () =>
      resolve({ url, dur: v.duration || 0, w: v.videoWidth, h: v.videoHeight });
    v.onerror = () => resolve({ url, dur: 0, w: 0, h: 0 });
    v.src = url;
  });
}

const clipName = (url: string) => {
  const last = url.split("?")[0].split("/").pop() || "clip";
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
};

/** Clip uploads in flight at once in a Queue run. */
const CLIP_UPLOAD_PARALLEL = 4;
/** The Queue run's uploads — Bulk › Clips' path, shared with Bulk › Upscale (2026-09-30): every clip
 *  with a local file goes to OUR R2 (uploadFile: presign → PUT direct, 2 attempts inside),
 *  CLIP_UPLOAD_PARALLEL at a time; a url-backed clip is already there. `on` hears each clip's state,
 *  each upload's URL and each failure's words. → the URL per clip (null = its upload failed) and
 *  the failures ("name: why"). */
async function uploadStagedClips(
  clips: readonly StagedVideo[],
  on: {
    state: (id: string, st: ClipUploadState) => void;
    done: (id: string, url: string) => void;
    failed: (id: string, message: string) => void;
  },
): Promise<{ urls: (string | null)[]; failures: string[] }> {
  const urls: (string | null)[] = clips.map((v) => (v.file ? null : v.url));
  const failures: string[] = [];
  const local = clips.map((v, i) => ({ v, i })).filter((x) => x.v.file);
  await parallel(local, CLIP_UPLOAD_PARALLEL, async ({ v, i }) => {
    on.state(v.id, "uploading");
    try {
      const url = await uploadFile(v.file!); // presign → PUT direct to R2, 2 attempts inside
      urls[i] = url;
      on.done(v.id, url);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      failures.push(`${v.name}: ${msg}`);
      on.failed(v.id, msg);
    }
  });
  return { urls, failures };
}

// ── upscale mode (BytePlus, 2026-09-30) ──────────────────────────────────────

/** The route's limits (src/lib/upscaleStart.ts UPSCALE_MAX_SECONDS / UPSCALE_MAX_BYTES — a server
 *  module): a clip over 60 s (+ the server's 0.05 s grace) or 200 MB is refused at create, so the
 *  staging names it first. */
const UPSCALE_MAX_SECONDS = 60;
const UPSCALE_MAX_MB = 200;
const UPSCALE_OVER = UPSCALE_MAX_SECONDS + 0.05;
/** every upscale is 60 fps (the upscaler interpolates) */
const UPSCALE_FPS = 60;
/** The blocker the bar acts on (the file picker) — the clips mode's words. */
export const UPSCALE_CLIPS_BLOCKER = "Add clips first";
const UPSCALE_DRAFT_KEY = "rs.bulk.upscale.draft";
const UPSCALE_DRAFT_VERSION = 1;
/** a video file (what the route takes as a clip, by its URL) */
const VIDEO_FILE_RE = /\.(mp4|webm|mov|m4v)(\?|$)/i;
const isOwnVideo = (u: unknown): u is string => isOwnStorageUrl(u) && VIDEO_FILE_RE.test(u);
/** a Reuse seed's existence check: HEADs in flight at once */
const SEED_CHECK_PARALLEL = 6;
/** "c-003" — the grid's name for a clip (ClipGrid's clipId; that module imports this one) */
const clipTag = (i: number) => `c-${String(i + 1).padStart(3, "0")}`;

/** One clip as POST /api/bulk/batch-upscale takes it (also the draft's and a seed's shape): our
 *  storage URL + the client's measure when known (the server measures again). */
export type UpscaleClipBody = { url: string; name?: string; seconds?: number; width?: number; height?: number };
/** POST /api/bulk/batch-upscale's body (PLAN.md "Contract"). */
export type UpscaleBatchBody = { clips: UpscaleClipBody[]; resolution: UpscaleResolution };

/** A staged clip as the route takes it. Pure. */
export function upscaleClipBody(v: Pick<StagedVideo, "name" | "duration" | "width" | "height">, url: string): UpscaleClipBody {
  return {
    url,
    ...(v.name ? { name: v.name } : {}),
    ...(v.duration > 0 ? { seconds: Math.round(v.duration * 1000) / 1000 } : {}),
    ...(v.width > 0 && v.height > 0 ? { width: v.width, height: v.height } : {}),
  };
}

/** Clips on our storage → staged remote clips (`whole`; width -1 = the grid's player reads them;
 *  a known length stands until it does). Pure. */
function remoteUpscaleClips(list: readonly UpscaleClipBody[]): StagedVideo[] {
  return list.map((c) => ({
    id: crypto.randomUUID(),
    name: c.name || clipName(c.url),
    url: c.url,
    duration: typeof c.seconds === "number" && c.seconds > 0 ? c.seconds : 0,
    width: -1,
    height: 0,
    remote: true,
    whole: true,
  }));
}

export type UpscaleStagingIssues = {
  blockers: string[];
  ready: boolean;
  /** a clip's refusal by staged id (over 60 s / over 200 MB) — the grid's red tile + its title */
  problems: Record<string, string | null>;
  /** ≈ Atlas's price (estUpscaleBatch): Σ seconds × $0.003 over the measured clips; `unknown` =
   *  clips whose length is not known yet */
  cost: { usd: number; seconds: number; unknown: number };
};

/** Everything upscale mode derives — pure, so the bar, the tiles and a test agree. Blockers in the
 *  bar's words (the first is the pill's reason): the key · the clips · reading · unreadable · each
 *  clip over 60 s / 200 MB, named ("c-003 · IMG_1.mov is 72.4 s — …") · the Queue run. */
export function upscaleStagingIssues(a: {
  keyMeta: KeyMeta | null;
  clips: readonly StagedVideo[];
  phase: "idle" | "uploading" | "creating";
  uploadedCount: number;
  uploadTotal: number;
}): UpscaleStagingIssues {
  const b: string[] = [];
  const s = (n: number, one: string, many: string) => (n === 1 ? one : many);
  if (a.keyMeta === null) b.push("Checking your Atlas key…");
  else if (!a.keyMeta.set) b.push(WAN_KEY_BLOCKER);
  if (a.clips.length === 0) b.push(UPSCALE_CLIPS_BLOCKER);
  const reading = a.clips.filter((v) => v.width === -1).length;
  if (reading > 0) b.push(`Reading ${reading} ${s(reading, "clip", "clips")}…`);
  const unreadable = a.clips.filter((v) => v.width === 0).length;
  if (unreadable > 0) b.push(`${unreadable} ${s(unreadable, "clip", "clips")} this browser can’t read — remove ${s(unreadable, "it", "them")}`);
  const problems: Record<string, string | null> = {};
  a.clips.forEach((v, i) => {
    let p: string | null = null;
    if (v.width > 0 && v.duration > UPSCALE_OVER) p = `${v.duration.toFixed(1)} s — Upscale takes at most ${UPSCALE_MAX_SECONDS} s. Trim it first.`;
    else if ((v.file?.size ?? 0) > UPSCALE_MAX_MB * 1024 * 1024) p = `over ${UPSCALE_MAX_MB} MB — Upscale takes at most ${UPSCALE_MAX_MB} MB.`;
    problems[v.id] = p;
    if (p) b.push(`${clipTag(i)} · ${v.name} is ${p}`);
  });
  if (a.phase === "uploading") b.push(`Uploading the clips… ${a.uploadedCount} of ${a.uploadTotal}`);
  else if (a.phase === "creating") b.push("Creating the batch…");
  const est = estUpscaleBatch(a.clips.map((v) => ({ seconds: v.width !== 0 && v.duration > 0 ? v.duration : null })));
  return { blockers: b, ready: b.length === 0 && a.phase === "idle", problems, cost: est };
}

function readUpscaleDraft(): { resolution: UpscaleResolution; clips: UpscaleClipBody[] } | null {
  try {
    const raw = localStorage.getItem(UPSCALE_DRAFT_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as { version?: unknown; resolution?: unknown; clips?: unknown } | null;
    if (!d || d.version !== UPSCALE_DRAFT_VERSION) return null;
    const pos = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : undefined);
    const clips = (Array.isArray(d.clips) ? d.clips : [])
      .filter((c): c is Record<string, unknown> => !!c && typeof c === "object" && isOwnVideo((c as { url?: unknown }).url))
      .slice(0, MAX_UPSCALE_CLIPS)
      .map((c) => {
        const w = pos(c.width);
        const h = pos(c.height);
        const secs = pos(c.seconds);
        return {
          url: c.url as string,
          ...(typeof c.name === "string" && c.name ? { name: c.name } : {}),
          ...(secs ? { seconds: secs } : {}),
          ...(w && h ? { width: w, height: h } : {}),
        };
      });
    return { resolution: isUpscaleResolution(d.resolution) ? d.resolution : "720p", clips };
  } catch {
    return null; // unreadable (private window, bad JSON): start clean
  }
}
function writeUpscaleDraft(resolution: UpscaleResolution, clips: readonly UpscaleClipBody[]) {
  try {
    localStorage.setItem(UPSCALE_DRAFT_KEY, JSON.stringify({ version: UPSCALE_DRAFT_VERSION, resolution, clips }));
  } catch {
    // private window / storage full: the form still works, it just isn't kept
  }
}

/** Which clips still exist on our storage: a HEAD each (with the cache-buster, so the edge copy
 *  carries the CORS headers — useFileSize's way; R2 answers a missing key 404 WITH them); 404 / 410 /
 *  403 = gone; no answer = kept (the grid's player then says whether it can be read). */
async function upscaleClipsExist(list: readonly { url: string }[]): Promise<boolean[]> {
  const out = list.map(() => true);
  await parallel(list, SEED_CHECK_PARALLEL, async (c, i) => {
    try {
      const r = await fetch(`${c.url}${c.url.includes("?") ? "&" : "?"}cors=${Date.now()}`, { method: "HEAD", cache: "no-store", mode: "cors" });
      if (r.status === 404 || r.status === 410 || r.status === 403) out[i] = false;
    } catch {
      // unknown: kept
    }
  });
  return out;
}

/** Bulk › Upscale's form (see the file's header): the clips (Bulk › Clips' StagedVideo, `whole`),
 *  the resolution, the Queue run. Composed into the Bulk store like useBulkPhotos. */
function useBulkUpscale(o: { keyMeta: KeyMeta | null; setKeyMeta: (m: KeyMeta) => void }) {
  const [clips, setClips] = useState<StagedVideo[]>([]);
  const clipsRef = useRef(clips);
  useEffect(() => {
    clipsRef.current = clips;
  }, [clips]);
  const [resolution, setResolutionState] = useState<UpscaleResolution>("720p");
  const [phase, setPhase] = useState<"idle" | "uploading" | "creating">("idle");
  const [uploadState, setUploadState] = useState<Record<string, ClipUploadState>>({});
  const [uploadErrors, setUploadErrors] = useState<Record<string, string>>({});
  const [uploadTotal, setUploadTotal] = useState(0);
  const [uploadedCount, setUploadedCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  // a seed / Clear all replaces the clips: a pending seed check from before it is stale
  const epoch = useRef(0);
  // the batch was created: the draft keeps no clips until the form changes again (the store goes
  // with the navigation to the monitor; coming back must not offer the same batch again)
  const sent = useRef(false);
  const touch = () => {
    sent.current = false;
  };

  // mount: the draft (the URLs and the resolution; a clip still local was never kept) — before a
  // seed, which the store applies after this (its mount effect is declared later) and replaces it
  useEffect(() => {
    let on = true;
    queueMicrotask(() => {
      if (!on) return;
      const d = readUpscaleDraft();
      if (d) {
        setResolutionState(d.resolution);
        if (d.clips.length) {
          const staged = remoteUpscaleClips(d.clips);
          clipsRef.current = staged;
          setClips(staged);
        }
      }
      setRestored(true);
    });
    return () => {
      on = false;
    };
  }, []);
  // keep the draft (only once read — never overwrite it with the empty first render)
  useEffect(() => {
    if (!restored) return;
    const t = setTimeout(() => {
      if (sent.current) return;
      writeUpscaleDraft(
        resolution,
        clips.filter((v) => !v.file && v.width !== 0).map((v) => upscaleClipBody(v, v.url)),
      );
    }, 250);
    return () => clearTimeout(t);
  }, [clips, resolution, restored]);
  // the local clips' object URLs, at unmount (read at cleanup time on purpose)
  useEffect(
    () => () => {
      for (const v of clipsRef.current) if (v.file) URL.revokeObjectURL(v.url);
    },
    [],
  );

  const room = (count: number): number => {
    const left = Math.max(0, MAX_UPSCALE_CLIPS - clipsRef.current.length);
    if (count > left) {
      toast({
        title: `Upscale batches take at most ${MAX_UPSCALE_CLIPS} clips`,
        detail: `${count - left} clip${count - left === 1 ? " was" : "s were"} not added`,
      });
    }
    return left;
  };
  const stage = (staged: StagedVideo[]) => {
    touch();
    clipsRef.current = [...clipsRef.current, ...staged];
    setClips((prev) => [...prev, ...staged].slice(0, MAX_UPSCALE_CLIPS));
    setError(null);
  };

  /** Dropped / picked / pasted files — videos only, measured like Bulk › Clips' (measureVideo);
   *  they upload at Queue. Not during a Queue run (it snapshots the list). */
  async function addFiles(list: FileList | File[]) {
    if (phase !== "idle") return;
    const all = [...list];
    const files = all.filter((f) => f.type.startsWith("video/"));
    if (files.length === 0) {
      if (all.length > 0) toast({ title: "Those aren’t clips", detail: "mp4 · webm · mov" });
      return;
    }
    const take = files.slice(0, room(files.length));
    if (take.length === 0) return;
    const measured = await Promise.all(take.map(measureVideo));
    stage(
      take.map((file, i) => ({
        id: crypto.randomUUID(),
        file,
        name: file.name,
        url: measured[i].url,
        duration: measured[i].dur,
        width: measured[i].w,
        height: measured[i].h,
        whole: true,
      })),
    );
  }
  /** The clips of `list` not staged yet, each URL once — the route refuses the same clip twice in a batch
   *  (each clip is upscaled once), so the grid never holds it twice. */
  const unstaged = (list: readonly UpscaleClipBody[]): UpscaleClipBody[] => {
    const seen = new Set(clipsRef.current.map((v) => v.url));
    return list.filter((c) => !seen.has(c.url) && (seen.add(c.url), true));
  };
  /** Videos already on our storage (a link dropped on the grid); anything else is refused, and a clip
   *  already in the grid is not added again. */
  function addUrls(list: readonly UpscaleClipBody[]): number {
    if (phase !== "idle") return 0;
    const own = list.filter((c) => isOwnVideo(c.url));
    if (own.length < list.length) toast({ title: "Drop the file itself", detail: "only videos stored in Realstagram can be added by link" });
    const fresh = unstaged(own);
    if (fresh.length < own.length) toast({ title: "Already in the batch", detail: "each clip is upscaled once" });
    const take = fresh.slice(0, room(fresh.length));
    if (take.length) stage(remoteUpscaleClips(take));
    return take.length;
  }
  function removeClip(id: string) {
    touch();
    const gone = clipsRef.current.find((v) => v.id === id);
    if (gone?.file) URL.revokeObjectURL(gone.url);
    clipsRef.current = clipsRef.current.filter((v) => v.id !== id);
    setClips((prev) => prev.filter((v) => v.id !== id));
  }
  function clearClips() {
    touch();
    epoch.current++;
    for (const v of clipsRef.current) if (v.file) URL.revokeObjectURL(v.url);
    clipsRef.current = [];
    setClips([]);
    setUploadState({});
    setUploadErrors({});
    setError(null);
  }
  /** A remote clip's player reports its length / frame (0 × 0 = it can't be read). */
  function patchClipMeta(id: string, dur: number, w: number, h: number) {
    setClips((prev) => prev.map((v) => (v.id === id ? { ...v, duration: dur || v.duration, width: w, height: h } : v)));
  }
  const setResolution = (r: UpscaleResolution) => {
    touch();
    setResolutionState(isUpscaleResolution(r) ? r : "720p");
  };

  /** An upscale batch's Reuse (BulkUpscaleSeed): its clips replace the staged ones, its resolution
   *  comes back. A clip that is not a video of ours, or no longer exists on our storage (an upload
   *  past its retention), is skipped — and the toast says which. */
  async function applySeed(u: BulkUpscaleSeed) {
    const ep = ++epoch.current;
    touch();
    setError(null);
    setPhase("idle");
    if (isUpscaleResolution(u.resolution)) setResolutionState(u.resolution);
    const all = (Array.isArray(u.clips) ? u.clips : []).filter((c) => c && typeof c.url === "string" && c.url);
    const own = all.filter((c) => isOwnVideo(c.url));
    for (const v of clipsRef.current) if (v.file) URL.revokeObjectURL(v.url);
    clipsRef.current = [];
    setClips([]);
    setUploadState({});
    setUploadErrors({});
    const alive = await upscaleClipsExist(own);
    if (ep !== epoch.current) return; // replaced (another seed, Clear all) while it checked
    const kept = own.filter((_, i) => alive[i]);
    const gone = own.filter((_, i) => !alive[i]);
    const foreign = all.length - own.length;
    const once = unstaged(kept); // the staged clips were cleared above: this drops a URL the seed repeats
    const take = once.slice(0, room(once.length));
    if (take.length) stage(remoteUpscaleClips(take));
    const names = (l: readonly UpscaleClipBody[]) => l.map((c) => c.name || clipName(c.url)).join(", ");
    const skipped = [
      gone.length ? `${gone.length} no longer ${gone.length === 1 ? "exists" : "exist"} (${names(gone)})` : "",
      foreign ? `${foreign} not ${foreign === 1 ? "a video" : "videos"} of ours` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    const res = isUpscaleResolution(u.resolution) ? u.resolution : resolution;
    if (take.length === 0) {
      toast({ title: "No clips to upscale", detail: skipped ? `skipped: ${skipped}` : "the batch had no clips" });
      return;
    }
    toast({
      kind: skipped ? undefined : "ok",
      title: "Clips loaded for upscale",
      detail: `${take.length} clip${take.length === 1 ? "" : "s"} staged · ${res}${skipped ? ` — skipped: ${skipped}` : ""}`,
    });
  }

  const issues = upscaleStagingIssues({ keyMeta: o.keyMeta, clips, phase, uploadedCount, uploadTotal });

  /** Queue the clips as ONE upscale batch: the local clips upload first (Bulk › Clips' path — each
   *  one becomes its upload, so a refused POST never uploads it again), then POST
   *  /api/bulk/batch-upscale → the batch id (the caller opens /bulk/{id}, where the engine sends
   *  every clip). Nothing is billed here; a refusal keeps everything staged and says why. */
  async function queue(): Promise<string | null> {
    if (!issues.ready) return null;
    const list = clipsRef.current;
    const res = resolution;
    setError(null);
    const markUpload = (id: string, st: ClipUploadState) => setUploadState((prev) => ({ ...prev, [id]: st }));
    setUploadState(Object.fromEntries(list.map((v) => [v.id, v.file ? "waiting" : "done"])));
    setUploadErrors({});
    setUploadTotal(list.filter((v) => v.file).length);
    setUploadedCount(0);
    setPhase("uploading");
    const { urls, failures } = await uploadStagedClips(list, {
      state: markUpload,
      done: (id, url) => {
        setUploadedCount((c) => c + 1);
        markUpload(id, "done");
        // the staged clip IS its upload from now on (trimOne's way)
        setClips((prev) =>
          prev.map((v) => {
            if (v.id !== id || !v.file) return v;
            URL.revokeObjectURL(v.url);
            return { ...v, file: undefined, url, remote: true };
          }),
        );
      },
      failed: (id, msg) => {
        markUpload(id, "failed");
        setUploadErrors((prev) => ({ ...prev, [id]: msg }));
      },
    });
    if (failures.length > 0) {
      setPhase("idle");
      setError(`${failures.length} upload${failures.length === 1 ? "" : "s"} failed — nothing was started. First error: ${failures[0]}`);
      return null;
    }
    setPhase("creating");
    try {
      const body: UpscaleBatchBody = { clips: list.map((v, i) => upscaleClipBody(v, urls[i]!)), resolution: res };
      const r = await fetch("/api/bulk/batch-upscale", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await r.json().catch(() => ({}))) as { batchId?: unknown; error?: unknown };
      if (r.status === 428 || data.error === "no_atlas_key") {
        o.setKeyMeta({ set: false, last4: null });
        throw new Error(WAN_NO_KEY_NOTICE);
      }
      if (!r.ok || typeof data.batchId !== "string" || !data.batchId) {
        throw new Error(typeof data.error === "string" && data.error ? data.error : `batch create failed (HTTP ${r.status})`);
      }
      try {
        localStorage.setItem("rs.lastBatchId", data.batchId);
      } catch {}
      // sent: the draft forgets the clips (the resolution stays)
      sent.current = true;
      writeUpscaleDraft(res, []);
      setPhase("idle");
      return data.batchId;
    } catch (e) {
      setPhase("idle");
      setError(e instanceof Error ? e.message : String(e));
      return null;
    }
  }

  return {
    clips,
    addFiles,
    addUrls,
    removeClip,
    clearClips,
    patchClipMeta,
    resolution,
    setResolution,
    /** the Resolution cell's click: 720p → 1080p → 720p */
    cycleResolution: () => setResolution(resolution === "720p" ? "1080p" : "720p"),
    fps: UPSCALE_FPS,
    usdPerSecond: UPSCALE_USD_PER_SECOND,
    max: MAX_UPSCALE_CLIPS,
    ...issues,
    // the Queue run
    phase,
    /** the Queue run's upload per clip ({} before the first run) + each failure's text */
    uploadState,
    uploadErrors,
    uploadTotal,
    uploadedCount,
    error,
    applySeed,
    queue,
  };
}

export function useBulkStagingStore() {
  // The mode (the tab above the bar): clips until the stored one is read (after mount — the server
  // render has no localStorage), then kept on every change; a seed switches it.
  const [mode, setModeState] = useState<BulkMode>("clips");
  const setMode = (m: BulkMode) => {
    setModeState(m);
    try {
      localStorage.setItem(MODE_KEY, m);
    } catch {
      // private window: not kept
    }
  };

  const [videos, setVideos] = useState<StagedVideo[]>([]);
  const videosRef = useRef(videos);
  // Latest list, readable from runClips()'s async flow without stale closures.
  useEffect(() => {
    videosRef.current = videos;
  }, [videos]);
  // ── clips mode: the Wan form, the characters, the key, per-clip overrides ──
  const [wanForm, setWanForm] = useState<WanStageForm>(WAN_FORM0);
  const [characters, setCharacters] = useState<CharacterWithAssets[]>([]);
  const [charactersLoaded, setCharactersLoaded] = useState(false);
  const [charactersError, setCharactersError] = useState<string | null>(null);
  // The Atlas key: the shell's shared meta (AccountPopover's KeyMetaProvider). Since 2026-09-26
  // the (app) layout reads it on the server and the provider re-reads it on window focus (a key
  // saved in another tab); a save/remove anywhere in this tab goes through its setMeta — so this
  // store keeps no copy and no fetch of its own (null only outside the app shell).
  const { meta: keyMeta, setMeta: setKeyMeta } = useKeyMeta();
  // ── upscale mode (BytePlus): its clips, resolution and Queue run — its own form (useBulkUpscale;
  // called before the mount effect below, so its draft is read before a seed replaces it)
  const upscale = useBulkUpscale({ keyMeta, setKeyMeta });
  const [overrides, setOverrides] = useState<Record<string, WanClipOverride>>({});
  // a seeded character not checked against the list yet (toast once if it's gone)
  const seededCharRef = useRef<string | null>(null);
  // a seed's snapshot picture URLs waiting for the characters read (matched to versions then)
  const seedRefsRef = useRef<{ characterId: string; urls: Partial<Record<CharacterRole, string>> } | null>(null);
  // The wardrobe library (both kinds), read while clips mode is open and on every focus; the
  // finder's changes call refresh(). A picture picked in the finder that this read doesn't have
  // yet (uploaded there a moment ago) counts until the next read lands (wanKnownWardrobe).
  const wardrobe = useWardrobe(undefined, true);
  const [freshPicks, setFreshPicks] = useState<WanFreshPicks | null>(null);
  const wardrobeItems = wanKnownWardrobe(wardrobe.items, freshPicks);

  const [phase, setPhase] = useState<"idle" | "uploading" | "creating">("idle");
  const [uploadedCount, setUploadedCount] = useState(0);
  // the Queue run's per-clip upload state + each failure's text, and how many files it uploads
  const [uploadState, setUploadState] = useState<Record<string, ClipUploadState>>({});
  const [uploadErrors, setUploadErrors] = useState<Record<string, string>>({});
  const [uploadTotal, setUploadTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  // Is Prompt enhance set up on the server (OPENROUTER_API_KEY)? — GET /api/bulk/caption
  const [captionReady, setCaptionReady] = useState<boolean | null>(null);

  /** the user's characters. Before supabase/phase-ab-characters.sql is applied the route
   *  answers 500 — that is caught: clips mode stays usable and says "no characters yet". */
  const refreshCharacters = useCallback(async () => {
    try {
      const list = await fetchCharacters();
      setCharacters(list);
      setCharactersError(null);
      // the character is gone: its outfit pick goes with it (the background is the batch's, kept)
      setWanForm((f) =>
        f.characterId && !list.some((c) => c.id === f.characterId)
          ? { ...f, characterId: null, outfitId: undefined }
          : f,
      );
      // the versions: a seed's picture URLs waiting for this read, then Studio's check (a deleted
      // version → the ★ default)
      const pending = seedRefsRef.current;
      seedRefsRef.current = null;
      const pc = pending ? list.find((c) => c.id === pending.characterId) : undefined;
      setWanForm((f) => {
        const seeded = pc && pending ? withSeedPicks(f.refPicks, pc, pending.urls) : f.refPicks;
        const refPicks = pruneRefPicks(seeded, list);
        return refPicks === f.refPicks ? f : { ...f, refPicks };
      });
      const seeded = seededCharRef.current;
      seededCharRef.current = null;
      if (seeded && !list.some((c) => c.id === seeded)) {
        toast({ title: "Character gone", detail: "the batch's character no longer exists — pick another" });
      }
    } catch (e) {
      setCharactersError(e instanceof Error ? e.message : String(e));
    } finally {
      setCharactersLoaded(true);
    }
  }, []);

  // The characters, now and on every focus (the key status is the shell's — see useKeyMeta
  // above; 2026-09-26).
  useEffect(() => {
    let on = true;
    const load = () => {
      void refreshCharacters();
    };
    queueMicrotask(() => {
      if (on) load();
    });
    window.addEventListener("focus", load);
    return () => {
      on = false;
      window.removeEventListener("focus", load);
    };
  }, [refreshCharacters]);

  /** A Wan seed (Trending's clips, a reuse): clips mode with remote clips, width -1 =
   *  metadata loading (each ClipCard's player reports it via patchVideoMeta). */
  function applyWanSeed(w: WanSeed) {
    const all = Array.isArray(w.clips) ? w.clips.filter((c) => c && typeof c.url === "string" && c.url) : [];
    // A notes-only seed (its sender, Describe › Send to Bulk, went 2026-10-06; an old stored one
    // still lands): the text becomes the batch's shared notes; everything else staged stays.
    if (all.length === 0) {
      if (typeof w.notes === "string") setWanForm((f) => ({ ...f, notes: w.notes! }));
      toast({ kind: "ok", title: "Notes loaded", detail: "they apply to every clip — click a clip for its own" });
      return;
    }
    if (all.length > MAX_WAN_CLIPS) {
      toast({
        title: `Only the first ${MAX_WAN_CLIPS} clips were staged`,
        detail: `Wan batches take at most ${MAX_WAN_CLIPS} clips — ${all.length - MAX_WAN_CLIPS} were left out`,
      });
    }
    const clips = all.slice(0, MAX_WAN_CLIPS).map((c) => ({
      id: crypto.randomUUID(),
      name: c.name || clipName(c.url),
      url: c.url,
      duration: typeof c.seconds === "number" && c.seconds > 0 ? c.seconds : 0,
      width: -1,
      height: 0,
      remote: true,
    }));
    setVideos((prev) => {
      for (const v of prev) if (v.file) URL.revokeObjectURL(v.url);
      return clips;
    });
    const ovs: Record<string, WanClipOverride> = {};
    for (const c of clips) {
      // notes / extra / length, the outfit / background (R8) and the clip's own Misc (2026-09-30)
      const o = wanOverrideOfSeed(w.overrides?.[c.url]);
      if (o) ovs[c.id] = o;
    }
    const form = wanFormOfSeed(w);
    // The bar offers no batch-wide custom length ("Each clip’s own"): a seed's fixed batch length
    // (a batch made before) moves onto every clip that has no length of its own.
    const bd = form.settings.duration;
    if (typeof bd === "number") {
      for (const c of clips) {
        const o = ovs[c.id];
        if (o?.duration != null) continue;
        ovs[c.id] = { ...(o ?? WAN_OVERRIDE0), on: true, notes: o?.notes ?? "", extra: o?.extra ?? "", duration: bd };
      }
      form.settings = { ...form.settings, duration: "auto" };
    }
    setOverrides(ovs);
    const characterId = form.characterId;
    if (characterId && charactersLoaded && !charactersError && !characters.some((c) => c.id === characterId)) {
      toast({ title: "Character gone", detail: "the batch's character no longer exists — pick another" });
      seededCharRef.current = null;
    } else seededCharRef.current = characterId;
    setFreshPicks(null);
    // the versions the batch ran (its snapshot's URLs): matched now when the characters are read,
    // else on the read (seedRefsRef); a seed without them leaves the picks as they are
    const refUrls = seedRefUrls(w);
    const seedChar = characterId && refUrls ? (characters.find((c) => c.id === characterId) ?? null) : null;
    if (characterId && refUrls && !seedChar && !charactersLoaded) seedRefsRef.current = { characterId, urls: refUrls };
    setWanForm((f) => ({
      ...form,
      characterId: characterId && (!charactersLoaded || charactersError || characters.some((c) => c.id === characterId)) ? characterId : null,
      refPicks: seedChar && refUrls ? withSeedPicks(f.refPicks, seedChar, refUrls) : f.refPicks,
    }));
    const long = clips.filter((c) => wanClipTooLong(c.duration)).length;
    toast({
      kind: "ok",
      title: "Clips loaded for Wan 3.0",
      detail:
        `${clips.length} clip${clips.length === 1 ? "" : "s"} staged` +
        (long ? ` — ${long} ${long === 1 ? "is" : "are"} over ${CLIP_MAX_SECONDS} s; trimmed to the first ${CLIP_MAX_SECONDS} s` : ""),
    });
  }

  // Apply a batch seed (the reuse-in-bulk hand-off): the upscale seed → upscale mode; the swap seed
  // → photos mode; the Wan seed → clips mode, with a clean run state.
  function applySeed(seed: BulkSeed) {
    if (seed.carousel) {
      setMode("carousels");
      carousels.applySeed(seed.carousel);
      return;
    }
    if (seed.upscale) {
      setMode("upscale");
      void upscale.applySeed(seed.upscale);
      return;
    }
    if (seed.swap) {
      setMode("photos");
      photos.applySeed(seed.swap);
      return;
    }
    if (!seed.wan) return;
    setMode("clips");
    setError(null);
    setPhase("idle");
    applyWanSeed(seed.wan);
  }

  /** A clip tile reports its player's metadata (remote-seeded clips). */
  function patchVideoMeta(id: string, dur: number, w: number, h: number) {
    setVideos((prev) =>
      prev.map((v) => (v.id === id ? { ...v, duration: dur, width: w, height: h } : v)),
    );
  }

  // ── clips mode: the server trim of an over-long clip (§0.1 / §5 R2) ──
  // Every staged clip over CLIP_MAX_SECONDS (its length known, readable, not trimmed, not failed)
  // is cut to its first 14 s: a local clip is uploaded first (presign → R2), a remote one is
  // already ours; then POST /api/video/trim {url}. TRIM_PARALLEL at once; the tile shimmers
  // "trimming". The staged clip then IS the cut — {url, originalUrl, duration 14, trimmed}; the
  // batch sends that URL. A failure leaves the clip flagged (retryTrim) and blocked.
  const trimBusy = useRef(new Set<string>());
  const [trimTick, setTrimTick] = useState(0);
  const patchVideo = (id: string, p: (v: StagedVideo) => Partial<StagedVideo>) =>
    setVideos((prev) => prev.map((v) => (v.id === id ? { ...v, ...p(v) } : v)));
  async function trimOne(v: StagedVideo) {
    patchVideo(v.id, () => ({ trim: "trimming", trimError: undefined }));
    try {
      const src = v.file ? await uploadFile(v.file) : v.url;
      const res = await fetch("/api/video/trim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: src }),
      });
      const body = (await res.json().catch(() => ({}))) as { url?: unknown; seconds?: unknown; error?: unknown };
      if (!res.ok || typeof body.url !== "string") {
        throw new Error(typeof body.error === "string" ? body.error : `the trim failed (HTTP ${res.status})`);
      }
      const url = body.url;
      const seconds = typeof body.seconds === "number" && body.seconds > 0 ? body.seconds : CLIP_MAX_SECONDS;
      setVideos((prev) =>
        prev.map((x) => {
          if (x.id !== v.id) return x;
          if (x.file) URL.revokeObjectURL(x.url);
          return { ...x, file: undefined, url, originalUrl: src, duration: seconds, remote: true, trimmed: true, trim: undefined };
        }),
      );
    } catch (e) {
      patchVideo(v.id, () => ({ trim: "failed", trimError: e instanceof Error ? e.message : String(e) }));
    }
  }
  useEffect(() => {
    const room = TRIM_PARALLEL - trimBusy.current.size;
    if (room <= 0) return;
    const due = videos.filter((v) => wanTrimPending(v) && v.trim !== "trimming" && !trimBusy.current.has(v.id)).slice(0, room);
    for (const v of due) trimBusy.current.add(v.id);
    if (due.length === 0) return;
    queueMicrotask(() => {
      for (const v of due) {
        void trimOne(v).finally(() => {
          trimBusy.current.delete(v.id);
          setTrimTick((t) => t + 1); // the next ones
        });
      }
    });
    // trimOne is stable in behaviour, not identity
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videos, trimTick]);
  /** a failed trim, again */
  const retryTrim = (id: string) => patchVideo(id, () => ({ trim: undefined, trimError: undefined }));

  // ── clips mode: the props (labelled references), uploaded on add ──
  const propPreviews = useRef(new Set<string>());
  /** `preview`: the local picture the label dialog showed (made by the caller; revoked here) */
  function addProp(file: File, label: string, preview = URL.createObjectURL(file)) {
    const uid = crypto.randomUUID();
    propPreviews.current.add(preview);
    setWanForm((f) =>
      f.props.length >= MAX_PROPS ? f : { ...f, props: [...f.props, { uid, url: "", name: file.name, label, preview }] },
    );
    uploadFile(file).then(
      (url) => setWanForm((f) => ({ ...f, props: f.props.map((p) => (p.uid === uid ? { ...p, url } : p)) })),
      (e) => {
        setWanForm((f) => ({ ...f, props: f.props.filter((p) => p.uid !== uid) }));
        toast({ title: "The prop didn’t upload", detail: e instanceof Error ? e.message : String(e) });
      },
    );
  }
  /** A prop from a picture already in our storage (2026-09-30 — e.g. the wardrobe's Misc library):
   *  appended as a finished upload lands ({uid, url, name?, label}; its token comes from uploads()
   *  like any prop with a url). false = refused (a toast says why): not our storage, a ".." in it,
   *  or MAX_PROPS reached. */
  function addPropUrl(url: string, label: string, name?: string | null): boolean {
    const u = url.trim();
    if (!u.startsWith(STORAGE_ORIGIN) || u.includes("..")) {
      toast({ title: "That reference can’t be added", detail: "only pictures stored in Realstagram" });
      return false;
    }
    if (wanForm.props.length >= MAX_PROPS) {
      toast({ title: "No room for another reference", detail: `at most ${MAX_PROPS}` });
      return false;
    }
    const uid = crypto.randomUUID();
    const nm = name?.trim();
    setWanForm((f) =>
      f.props.length >= MAX_PROPS ? f : { ...f, props: [...f.props, { uid, url: u, ...(nm ? { name: nm } : {}), label: label.trim() }] },
    );
    return true;
  }
  function removeProp(uid: string) {
    setWanForm((f) => {
      const gone = f.props.find((p) => p.uid === uid);
      if (gone?.preview) {
        URL.revokeObjectURL(gone.preview);
        propPreviews.current.delete(gone.preview);
      }
      return { ...f, props: f.props.filter((p) => p.uid !== uid) };
    });
  }

  // Mount: the reuse-in-bulk seed (if one waits) and the Prompt-enhance key probe. The seed is
  // applied even if a strict-mode re-run cleaned this effect up in between: it was already
  // taken, and the state it writes survives the re-run.
  useEffect(() => {
    let on = true;
    // the stored mode first; a seed (applied after it, in the same order) switches it
    queueMicrotask(() => {
      try {
        const stored = localStorage.getItem(MODE_KEY);
        if (stored === "photos" || stored === "upscale" || stored === "carousels") setModeState(stored);
      } catch {
        // private window: clips
      }
      // the versions picked in Studio › Video seed Bulk's (never written back); a seed after this
      // replaces its own character's entry
      const vp = readVideoRefPicks();
      if (Object.keys(vp).length) setWanForm((f) => ({ ...f, refPicks: { ...vp, ...f.refPicks } }));
    });
    const seed = takeBulkSeed();
    if (seed) queueMicrotask(() => applySeed(seed));
    fetch("/api/bulk/caption", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (on) setCaptionReady(Boolean(d.keySet));
      })
      .catch(() => {
        if (on) setCaptionReady(false);
      });
    return () => {
      on = false;
    };
    // mount-only intake; applySeed is stable in behaviour, not identity
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Revoke every object URL on unmount (per-clip revocation only happens on explicit
  // remove/clear). The refs are read at CLEANUP time on purpose — the mount-time lists are empty.
  useEffect(() => {
    const previews = propPreviews.current;
    return () => {
      for (const v of videosRef.current) URL.revokeObjectURL(v.url);
      for (const u of previews) URL.revokeObjectURL(u);
    };
  }, []);

  async function addFiles(list: FileList | File[]) {
    // No staging mid-run: runClips() snapshots the list at call time, so a drop during
    // "uploading"/"creating" would render a clip that silently never joins the created batch.
    if (phase !== "idle") return;
    const files = [...list].filter((f) => f.type.startsWith("video/"));
    const room = MAX_WAN_CLIPS - videosRef.current.length;
    if (files.length > Math.max(0, room)) {
      toast({
        title: `Wan batches take at most ${MAX_WAN_CLIPS} clips`,
        detail: `${files.length - Math.max(0, room)} clip${files.length - Math.max(0, room) === 1 ? " was" : "s were"} not added`,
      });
    }
    if (room <= 0) return;
    const takes = files.slice(0, room);
    const measured = await Promise.all(takes.map(measureVideo));
    setVideos((prev) => [
      ...prev,
      ...takes.map((file, i) => ({
        id: crypto.randomUUID(),
        file,
        name: file.name,
        url: measured[i].url,
        duration: measured[i].dur,
        width: measured[i].w,
        height: measured[i].h,
      })),
    ]);
  }

  function removeVideo(id: string) {
    setVideos((prev) => {
      const gone = prev.find((v) => v.id === id);
      if (gone) URL.revokeObjectURL(gone.url);
      return prev.filter((v) => v.id !== id);
    });
    setOverrides((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }

  function clearAll() {
    setVideos((prev) => {
      for (const v of prev) URL.revokeObjectURL(v.url);
      return [];
    });
    setOverrides({});
  }

  // ── clips mode: the form's setters ──
  const wanCharacter = characters.find((c) => c.id === wanForm.characterId) ?? null;
  /** the version of `role` the batch uses: the picked one when it still exists, else the ★ default */
  const refPick = (role: CharacterRole): CharacterAsset | null => refPickOf(wanCharacter, wanForm.refPicks, role);
  /** Use this version of `role` for the batch (null / the ★ default = back to the default); the
   *  character's ★ defaults are not touched. */
  function pickRef(role: CharacterRole, assetId: string | null) {
    const c = wanCharacter;
    if (!c) return;
    const keep = !!assetId && assetId !== defaultAsset(c, role)?.id && (c.assets?.[role] ?? []).some((a) => a.id === assetId);
    setWanForm((f) => {
      const refPicks = setRolePick(f.refPicks, c.id, role, keep ? assetId : null);
      return refPicks === f.refPicks ? f : { ...f, refPicks };
    });
  }

  /** Pick a character: its default outfit (an outfit pick is per character: it resets); the
   *  background stays (it is the batch's, not the character's); its notes / extra / settings fill
   *  only the fields still empty or still the previous character's (never the user's own). */
  function pickCharacter(id: string | null) {
    setWanForm((f) => {
      const prev = characters.find((c) => c.id === f.characterId) ?? null;
      const next = id ? (characters.find((c) => c.id === id) ?? null) : null;
      if (!next) return { ...f, characterId: null, outfitId: undefined };
      const follows = (cur: string, was: string | undefined) => cur.trim() === "" || (was != null && cur === was);
      const res = f.settings.resolution === (prev?.settings?.resolution ?? WAN_FORM0.settings.resolution);
      const rat = f.settings.ratio === (prev?.settings?.ratio ?? WAN_FORM0.settings.ratio);
      const desc = f.describe === (prev?.settings?.describe ?? WAN_FORM0.describe);
      return {
        ...f,
        characterId: next.id,
        outfitId: undefined,
        notes: next.notes && follows(f.notes, prev?.notes) ? next.notes : f.notes,
        extra: next.extra && follows(f.extra, prev?.extra) ? next.extra : f.extra,
        describe: desc && typeof next.settings?.describe === "boolean" ? next.settings.describe : f.describe,
        settings: {
          ...f.settings,
          resolution: res && next.settings?.resolution ? next.settings.resolution : f.settings.resolution,
          ratio: rat && next.settings?.ratio ? next.settings.ratio : f.settings.ratio,
        },
      };
    });
  }
  const patchWan = (p: Partial<WanStageForm>) => setWanForm((f) => ({ ...f, ...p }));
  const setWanSettings = (p: Partial<WanStageSettings>) =>
    setWanForm((f) => ({ ...f, settings: { ...f.settings, ...p } }));
  const setOverride = (clipId: string, p: Partial<WanClipOverride>) =>
    setOverrides((prev) => ({ ...prev, [clipId]: { ...(prev[clipId] ?? WAN_OVERRIDE0), ...p } }));

  // ── clips mode: the wardrobe picks, checked against the library (wanOutfitId / wanBackgroundId) ──
  const wanOutfit = wanOutfitId(wardrobeItems, wanForm.outfitId);
  const wanBackground = wanBackgroundId(wardrobeItems, wanForm.backgroundId);
  /** the picked outfit · null = none · undefined = the character's default outfit */
  const outfitItem: WardrobeItem | null | undefined =
    typeof wanOutfit === "string" ? wardrobeItems.find((i) => i.id === wanOutfit) : wanOutfit;
  const backgroundItem: WardrobeItem | null = wanBackground ? (wardrobeItems.find((i) => i.id === wanBackground) ?? null) : null;
  /** a picture the last read doesn't have yet counts until the next read (wanKnownWardrobe) */
  const noteFreshPick = (item: WardrobeItem) => {
    const read = wardrobe.items;
    if (read.some((i) => i.id === item.id)) return;
    setFreshPicks((fp) => ({
      basis: read,
      items: [...(fp && fp.basis === read ? fp.items.filter((p) => p.id !== item.id) : []), item],
    }));
  };
  /** item = wear that outfit · null = no outfit (the clips keep their clothes) · undefined = back
   *  to the character's default outfit */
  const setOutfit = (item: WardrobeItem | null | undefined) => {
    if (item) noteFreshPick(item);
    patchWan({ outfitId: item === undefined ? undefined : item === null ? null : item.id });
  };
  /** item = that background · null = none (the clips keep their own) */
  const setBackground = (item: WardrobeItem | null) => {
    if (item) noteFreshPick(item);
    patchWan({ backgroundId: item ? item.id : null });
  };
  /** R8: the selected clips' own outfit / background — item = that one, null = none, undefined =
   *  back to the batch's */
  const setClipLook = (ids: readonly string[], kind: "outfit" | "background", item: WardrobeItem | null | undefined) => {
    if (item) noteFreshPick(item);
    const key = kind === "outfit" ? "outfitId" : "backgroundId";
    const value = item === undefined ? undefined : item === null ? null : item.id;
    setOverrides((prev) => {
      const next = { ...prev };
      for (const id of ids) next[id] = { ...(prev[id] ?? WAN_OVERRIDE0), [key]: value };
      return next;
    });
  };
  // ── per-clip Misc (2026-09-30): a clip's own references INSTEAD of the batch's ──
  /** the selected clips' own references — a list (possibly empty) = theirs instead of the batch's,
   *  undefined = back to the batch's; every id gets the same list (a selection, like setClipLook).
   *  The list is cleaned first (wanCleanProps: our storage, a valid label, ≤ MAX_PROPS). */
  const setClipProps = (ids: readonly string[], props: readonly WanProp[] | undefined) => {
    const list = props === undefined ? undefined : (wanCleanProps(props) ?? []);
    setOverrides((prev) => withClipProps(prev, ids, list));
  };
  /** the batch's Misc still uploading a picture: a clip on the batch's list can't copy it yet */
  const batchPropsUploading = wanForm.props.some((p) => !p.url);
  const inheritBlocked = (ids: readonly string[]) => {
    if (!batchPropsUploading || !ids.some((id) => !Array.isArray(overrides[id]?.props))) return false;
    toast({ title: "The batch’s Misc is still uploading", detail: "try again in a moment" });
    return true;
  };
  /** One reference (a library picture, by its URL) added to the clips' own lists. A clip still on
   *  the batch's list starts from the batch's references (copy-on-write: what its sheet showed is
   *  what runs). false = refused, a toast says why: not our storage, a bad label, the batch's Misc
   *  still uploading, or no room (MAX_PROPS) in any of them. */
  function addClipPropUrl(ids: readonly string[], url: string, label: string, name?: string | null): boolean {
    const u = url.trim();
    if (!isOwnStorageUrl(u)) {
      toast({ title: "That reference can’t be added", detail: "only pictures stored in Realstagram" });
      return false;
    }
    if (!propLabelOk(label)) {
      toast({ title: "That reference can’t be added", detail: PROP_LABEL_ERROR });
      return false;
    }
    if (inheritBlocked(ids)) return false;
    const base = wanReadyProps(wanForm.props);
    if (ids.every((id) => (overrides[id]?.props ?? base).length >= MAX_PROPS)) {
      toast({ title: "No room for another reference", detail: `at most ${MAX_PROPS}` });
      return false;
    }
    const nm = name?.trim().slice(0, 200);
    const add: WanProp = { url: u, ...(nm ? { name: nm } : {}), label: label.trim() };
    setOverrides((prev) => withClipPropAdded(prev, ids, base, add));
    return true;
  }
  /** The reference at `index` of what each clip shows (its own list, else the batch's) removed —
   *  the rest becomes its own list (possibly empty = no references for it). */
  function removeClipProp(ids: readonly string[], index: number) {
    if (inheritBlocked(ids)) return;
    const base = wanReadyProps(wanForm.props);
    setOverrides((prev) => withClipPropRemoved(prev, ids, base, index));
  }
  // an id picked (a seed's) that the library, not read yet, can't confirm
  const unconfirmed = (id: string | null | undefined) =>
    typeof id === "string" && id !== "" && !wardrobeItems.some((i) => i.id === id);
  const wardrobeLoading =
    !wardrobe.loaded &&
    (unconfirmed(wanForm.outfitId) ||
      unconfirmed(wanForm.backgroundId) ||
      Object.values(overrides).some((o) => unconfirmed(o.outfitId) || unconfirmed(o.backgroundId)));
  // the batch's resolved look (the pick, else the character's default outfit) and each clip's
  const batchLook = {
    outfit: outfitItem === undefined ? (wanCharacter?.default_outfit ?? null) : outfitItem,
    background: backgroundItem,
  };
  const clipLooks: Record<string, WanClipLook> = {};
  for (const v of videos) clipLooks[v.id] = wanClipLook(overrides[v.id], batchLook, wardrobeItems);

  const propTokens = wanPropTokens({ character: wanCharacter, outfit: outfitItem, background: backgroundItem, props: wanForm.props });
  // R8 + per-clip Misc: each clip's job with its own outfit / background / references (the
  // 10-picture cap, the tokens its sheet shows) — one check per distinct look
  const jobProblems: Record<string, string | null> = {};
  const clipMisc: Record<string, WanClipMisc> = {};
  const lookCheck = new Map<string, ReturnType<typeof wanPropTokens>>();
  for (const v of videos) {
    const l = clipLooks[v.id];
    const own = overrides[v.id]?.props;
    const list: readonly WanStageProp[] = Array.isArray(own)
      ? own.map((p, i) => ({ uid: `own-${i}`, url: p.url, ...(p.name ? { name: p.name } : {}), label: p.label }))
      : wanForm.props;
    const k = `${l.outfit?.id ?? "-"}|${l.background?.id ?? "-"}|${Array.isArray(own) ? JSON.stringify(own.map((p) => [p.url, p.label])) : "batch"}`;
    let r = lookCheck.get(k);
    if (!r) {
      r = wanPropTokens({ character: wanCharacter, outfit: l.outfit, background: l.background, props: list });
      lookCheck.set(k, r);
    }
    jobProblems[v.id] = r.problem;
    const tokens = r.tokens;
    clipMisc[v.id] = {
      own: Array.isArray(own),
      props: list.map((p) => ({
        url: p.url,
        ...(p.name ? { name: p.name } : {}),
        label: p.label,
        ...(p.preview ? { preview: p.preview } : {}),
        ...(tokens[p.uid] ? { token: tokens[p.uid] } : {}),
      })),
    };
  }
  const wanIssues = wanStagingIssues({
    keyMeta,
    characterId: wanForm.characterId,
    character: wanCharacter,
    charactersLoaded,
    charactersError,
    characterCount: characters.length,
    wardrobeLoading,
    clips: videos,
    overrides,
    settings: wanForm.settings,
    analyze: wanForm.analyze,
    phase,
    uploadedCount,
    props: wanForm.props,
    // with clips, each one is checked with its own look (jobProblems)
    jobProblem: videos.length > 0 ? null : propTokens.problem,
    jobProblems,
  });

  const ready = wanIssues.ready;

  // ── photos mode (Qwen 2.1 swap): the photos and the Image form's fields ──
  const photos = useBulkPhotos({
    characters,
    charactersLoaded,
    charactersError,
    clipsCharacterId: wanForm.characterId,
    wardrobe: wardrobeItems,
  });
  // ── carousels mode (Nano Banana): the photos, the character + its face version, the slide plan ──
  const carousels = useBulkCarousels({
    characters,
    charactersLoaded,
    charactersError,
    clipsCharacterId: wanForm.characterId,
    keySet: keyMeta ? keyMeta.set : null,
  });

  /** Queue the clips as ONE Wan batch: upload the local clips to OUR R2 (url-backed clips
   *  are already there), create the batch, hand it to the engine. Nothing is billed here —
   *  the engine's per-clip submits are. */
  async function runClips(): Promise<string | null> {
    if (!wanIssues.ready || !wanCharacter) return null;
    const character = wanCharacter;
    const form = wanForm;
    const ovs = overrides;
    const clips = videosRef.current;
    // the picks as shown when Queue was clicked (a picture removed during the uploads is the
    // server's 400, never a silent switch to the default)
    const known = wardrobeItems;
    setError(null);
    if (WAN_BULK_MOCK) {
      const body = wanBatchBody({
        form,
        character,
        clips: clips.map((v) => ({ ...v, url: v.file ? `local:${v.name}` : v.url })),
        overrides: ovs,
        wardrobe: known,
      });
      console.info("WAN_BULK_MOCK — POST /api/bulk/batch-wan would send:", body);
      setError("WAN_BULK_MOCK is on: nothing was uploaded or sent — the body is in the console.");
      return null;
    }
    const markUpload = (id: string, st: ClipUploadState) => setUploadState((prev) => ({ ...prev, [id]: st }));
    setUploadState(Object.fromEntries(clips.map((v) => [v.id, v.file ? "waiting" : "done"])));
    setUploadErrors({});
    setUploadTotal(clips.filter((v) => v.file).length);
    setPhase("uploading");
    setUploadedCount(0);
    const { urls, failures } = await uploadStagedClips(clips, {
      state: markUpload,
      done: (id) => {
        setUploadedCount((c) => c + 1);
        markUpload(id, "done");
      },
      failed: (id, msg) => {
        markUpload(id, "failed");
        setUploadErrors((prev) => ({ ...prev, [id]: msg }));
      },
    });
    if (failures.length > 0) {
      setPhase("idle");
      setError(
        `${failures.length} upload${failures.length === 1 ? "" : "s"} failed — nothing was started. First error: ${failures[0]}`,
      );
      return null;
    }

    setPhase("creating");
    try {
      const body = wanBatchBody({
        form,
        character,
        clips: clips.map((v, i) => ({ ...v, url: urls[i]! })),
        overrides: ovs,
        wardrobe: known,
      });
      const res = await fetch("/api/bulk/batch-wan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as { batchId?: string; error?: string };
      if (res.status === 428 || data.error === "no_atlas_key") {
        setKeyMeta({ set: false, last4: null });
        throw new Error(WAN_NO_KEY_NOTICE);
      }
      if (!res.ok || !data.batchId) throw new Error(data.error ?? `batch create failed (HTTP ${res.status})`);
      // The batch runs on its monitor (/bulk/{id}, the caller navigates): its engine
      // auto-resumes there — nothing stays staged here.
      try {
        localStorage.setItem("rs.lastBatchId", data.batchId);
      } catch {}
      setPhase("idle");
      return data.batchId;
    } catch (e) {
      setPhase("idle");
      setError(e instanceof Error ? e.message : String(e));
      return null;
    }
  }

  return {
    // the mode (the tab above the bar)
    mode,
    setMode,
    // clips
    videos,
    addFiles,
    removeVideo,
    patchVideoMeta,
    retryTrim,
    clearAll,
    // the Wan form
    wan: {
      form: wanForm,
      character: wanCharacter,
      /** the wardrobe library (both kinds) the picks are checked against */
      wardrobe: wardrobeItems,
      wardrobeLoaded: wardrobe.loaded,
      /** the last read's failure ("run supabase/phase-ad-wardrobe.sql" before that migration) */
      wardrobeError: wardrobe.error,
      refreshWardrobe: wardrobe.refresh,
      /** the outfit id a batch is sent with · null = none · undefined = the default (not sent) */
      outfitId: wanOutfit,
      /** that outfit · null = none · undefined = the character's default outfit (c.default_outfit) */
      outfit: outfitItem,
      backgroundId: wanBackground,
      background: backgroundItem,
      pickCharacter,
      setOutfit,
      setBackground,
      setNotes: (notes: string) => patchWan({ notes }),
      setExtra: (extra: string) => patchWan({ extra }),
      setDescribe: (describe: boolean) => patchWan({ describe }),
      setAnalyze: (analyze: boolean) => patchWan({ analyze }),
      setSettings: setWanSettings,
      /** the props: add (label asked first, then uploaded) or add one already in our storage
       *  (addPropUrl → false = refused), remove; their tokens by uid */
      addProp,
      addPropUrl,
      removeProp,
      propTokens: propTokens.tokens,
      /** the character's versions (the references panel): in use per role, pick one, the tokens */
      refPick,
      pickRef,
      refTokens: propTokens.refTokens,
      characters,
      charactersLoaded,
      charactersError,
      refreshCharacters,
      keyMeta,
      setKeyMeta,
      overrides,
      setOverride,
      /** R8: the selected clips' own outfit / background, and what each clip will use */
      setClipLook,
      clipLooks,
      /** per-clip Misc (2026-09-30): the clips' own references (set / add one / remove one — a clip
       *  on the batch's list starts from a copy of it), and what each clip's sheet shows */
      setClipProps,
      addClipPropUrl,
      removeClipProp,
      clipMisc,
      ...wanIssues,
    },
    runClips,
    // photos (Qwen 2.1 swap): the staged photos, the form, its blockers / cost / ETA
    photos,
    /** Queue the photos as one swap batch → its id (the caller opens /bulk/{id}); null = not sent */
    runPhotos: photos.run,
    // upscale (BytePlus): the staged clips, the resolution, the blockers / cost, the Queue run
    upscale,
    /** Queue the clips as one upscale batch → its id (the caller opens /bulk/{id}); null = not sent */
    queueUpscale: upscale.queue,
    // carousels (Nano Banana): the staged photos, the character / face / plan, the blockers / cost, the Queue run
    carousels,
    /** Queue the photos as one carousels batch → its id (the caller opens /bulk/{id}); null = not sent */
    runCarousels: carousels.run,
    // run state (clips mode's)
    phase,
    uploadedCount,
    /** the Queue run's upload per clip ({} before the first run) + each failure's text */
    uploadState,
    uploadErrors,
    /** how many files the run uploads (the local clips; url-backed ones need none) */
    uploadTotal,
    error,
    captionReady,
    ready,
  };
}

export type BulkStore = ReturnType<typeof useBulkStagingStore>;

export const BulkCtx = createContext<BulkStore | null>(null);

export function useBulk(): BulkStore {
  const s = useContext(BulkCtx);
  if (!s) throw new Error("useBulk outside BulkCtx");
  return s;
}
