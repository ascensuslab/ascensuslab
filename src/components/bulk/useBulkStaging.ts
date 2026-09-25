"use client";

// The Bulk staging store (BulkCtx): sources, template, size, run knobs,
// per-batch overrides, and the run() flow — legacy BulkWorkspace logic moved
// verbatim where it was proven (upload loop, video-frame capture, cost gate),
// extended with url-backed sources (reuse-in-bulk: already on R2, never
// re-uploaded) and Phase V overrides.
//
// After Run the screen STAYS here (design: staging + running are one grid) —
// run() just sets activeBatchId; BulkNext mounts useBatchEngine on it and the
// engine's auto-resume starts the caption→submit loop.
//
// Clips mode (docs/CHARACTERS_BULK_WAN.md §8.5): "Clips · Wan 3.0" — every
// staged clip becomes one Wan 3.0 video of ONE saved character. The clips
// reuse `videos` + measureVideo; the `wan` state is the seed's `wan` shape
// (character, outfit, background, notes, extra, describe, analyze, settings)
// plus the user's characters, the Atlas key status and per-clip overrides
// keyed by staged clip id. runClips() uploads the local clips to OUR R2,
// POSTs /api/bulk/batch-wan and hands the batch to the engine exactly like
// run(). The videos are billed by Atlas to the user's own key (BYOK); the
// app's only spend is Gemini's analysis (≈ $0.01 a clip) when it is on.
// The outfit and the background come from the account's wardrobe library
// ("Wardrobe (2026-09-25b)"), read here while clips mode is open: the form
// keeps ids (the seed's shape) and every pick is checked against that list —
// an outfit that isn't in it means the character's default outfit (what the
// server does with an absent outfitId), a background that isn't in it means
// none.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useCredits } from "@/lib/useCredits";
import { useDevMode } from "@/lib/useDevMode";
import { parallel } from "@/lib/parallel";
import { uploadFile } from "@/lib/uploadClient";
import { BULK_DEFAULT_DENOISE, normalizeBulkDenoise } from "@/lib/bulk-defaults";
import { RATIOS, computeDims } from "@/lib/dims";
import { fetchTemplates, type Template } from "@/lib/templates";
import { MAX_WAN_CLIPS, takeBulkSeed, type BulkSeed, type BulkWanSeed } from "@/lib/bulk-handoff";
import { defaultAsset, fetchCharacters, type CharacterWithAssets } from "@/lib/characters";
import type { WardrobeItem } from "@/lib/wardrobe";
import { useWardrobe } from "@/lib/useWardrobe";
import { estWanUsd } from "@/lib/pricing";
import { CLIP_MAX_SECONDS } from "@/lib/wan/compose";
import { wanAutoDuration, wanSettings } from "@/lib/wan/settings";
import type { WanRatio, WanResolution } from "@/lib/wan/types";
import type { KeyMeta } from "@/components/ui/AtlasKeyPanel";
import { captureFrame, fmtTime } from "@/components/VideoScrubber";
import { toast } from "@/components/ui/feedback";

export const MAX_ITEMS = 500;
export const MAX_VIDEOS = 50;
export const MAX_REPEATS = 6; // server cap — the mock's 1–8 was corrected

export { MAX_WAN_CLIPS }; // bulk-handoff.ts (§8.2) — re-exported beside MAX_ITEMS / MAX_VIDEOS

/** §8.2's BulkSeed.wan (Slice I owns the type in bulk-handoff.ts). */
export type WanSeed = BulkWanSeed;
/** A seed that opens Bulk in clips mode (the reuse chips; the Board sends its own). */
export function wanBulkSeed(wan: WanSeed): BulkSeed {
  return { sources: [], wan };
}

/** WAN_BULK_MOCK — a dry run for testing without Slice I's route: nothing is uploaded and
 *  nothing is POSTed; the would-be body goes to the console. Keep it false. */
const WAN_BULK_MOCK: boolean = false;

export type StagedSource =
  | { id: string; kind: "file"; file: File; preview: string; width: number; height: number }
  | { id: string; kind: "url"; url: string; width: number; height: number };

export type BulkInspTab = "compose" | "engine" | "carousel";

// Dev mode (2026-09-25c): Bulk's images + video-frames modes, templates and the
// Carousel tab are image features — without dev mode Bulk is Clips · Wan 3.0 only.
export const IMAGES_OFF = "Images are switched off — dev mode only.";
/** A seed Bulk may apply: a Wan seed always; an image / frames seed only with dev mode. */
export function seedAllowed(seed: BulkSeed, images: boolean): boolean {
  return images || !!seed.wan;
}

export type StagedVideo = {
  id: string;
  file?: File; // absent for remote (R2) videos seeded from Imports
  name: string;
  url: string; // object URL (local) or https R2 url (remote) — never uploads
  duration: number;
  width: number; // 0 = browser can't decode this codec · -1 = metadata loading (remote)
  height: number;
  remote?: boolean; // https source → player needs crossOrigin for frame capture
};

export type BulkFilter = "all" | "ready" | "running" | "done" | "failed";

/** "images" = classic i2i · "frames" = one captured frame per video (image batch) ·
 *  "clips" = one Wan 3.0 video per clip (a wan batch). */
export type BulkSrcMode = "images" | "frames" | "clips";

// ── clips mode (Wan 3.0) ─────────────────────────────────────────────────────

export type WanStageSettings = { resolution: WanResolution; ratio: WanRatio; duration: number | "auto" };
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
};
/** One clip's override: `on` = the override panel is open and counts; a blank notes / extra
 *  field and duration null inherit the batch's value. */
export type WanClipOverride = { on: boolean; notes: string; extra: string; duration: number | "auto" | null };

const WAN_FORM0: WanStageForm = {
  characterId: null,
  outfitId: undefined,
  backgroundId: null,
  notes: "",
  extra: "",
  describe: false,
  analyze: true,
  settings: { resolution: "480p", ratio: "adaptive", duration: "auto" },
};
export const WAN_OVERRIDE0: WanClipOverride = { on: false, notes: "", extra: "", duration: null };
/** Gemini's analysis of one clip on the app's OpenRouter key (the contract's flat estimate). */
export const WAN_ANALYSIS_EST_USD = 0.01;
/** The server refuses a clip over this (src/lib/wan/media.ts MAX_CLIP_BYTES — server-only module). */
export const WAN_MAX_CLIP_MB = 200;
const OVER_LONG = CLIP_MAX_SECONDS + 0.05; // the same 0.05 s grace as the server

/** A clip's length is over Wan's 15 s of reference video. */
export const wanClipTooLong = (seconds: number) => seconds > OVER_LONG;

/** The outfit pick a batch is sent with, checked against the wardrobe: null → null (no outfit);
 *  an outfit that is in `items` → its id; anything else (undefined, or an id no longer there) →
 *  undefined = the character's default outfit (the server's rule for an absent outfitId). */
export function wanOutfitId(items: readonly WardrobeItem[], pick: string | null | undefined): string | null | undefined {
  if (pick === null) return null;
  return pick && items.some((i) => i.id === pick && i.kind === "outfit") ? pick : undefined;
}
/** The background a batch uses: a background that is in `items`, else null (none). */
export function wanBackgroundId(items: readonly WardrobeItem[], pick: string | null | undefined): string | null {
  return pick && items.some((i) => i.id === pick && i.kind === "background") ? pick : null;
}

/** Pictures picked in the finder that were not in the wardrobe read of that moment (`basis`) — one
 *  uploaded in the finder a moment ago, before Bulk's own read of the library came back. */
export type WanFreshPicks = { basis: readonly WardrobeItem[]; items: readonly WardrobeItem[] };
/** The wardrobe the Wan tab's picks are checked against: the last read, plus the fresh picks
 *  while that read is still the one they were made against. The next read replaces them — from
 *  then on a pick counts only when the server still has it. */
export function wanKnownWardrobe(read: readonly WardrobeItem[], fresh: WanFreshPicks | null): readonly WardrobeItem[] {
  if (!fresh || fresh.basis !== read) return read;
  const extra = fresh.items.filter((p) => !read.some((i) => i.id === p.id));
  return extra.length > 0 ? [...read, ...extra] : read;
}

/** A seed's `wan` → the Wan form (pure). `characterId` is the seed's own (the hook checks it
 *  against the characters); outfitId absent = the character's default outfit, null = none;
 *  backgroundId absent / null = none. The picks are checked against the wardrobe later, when a
 *  batch is built — a seed may arrive before the library is read. */
export function wanFormOfSeed(w: WanSeed): WanStageForm {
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
    },
  };
}

/** The length a clip's video gets: its override, else the batch's; "auto" = wanAutoDuration. */
export function wanClipDuration(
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

/** Everything clips mode derives — pure, so the footer, the cards and a test agree. Blockers
 *  in the contract's order: key · character · (wardrobe) · clips · over 15 s · undecodable ·
 *  (length) · uploading. */
export function wanStagingIssues(a: {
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
  activeBatchId: string | null;
}): WanStagingIssues {
  const b: string[] = [];
  // 1 · the key
  if (a.keyMeta === null) b.push("checking your Atlas key…");
  else if (!a.keyMeta.set) b.push("save your Atlas key first (Wan tab · Atlas key)");
  // 2 · the character
  if (!a.character) {
    if (a.charactersError || (a.charactersLoaded && a.characterCount === 0)) {
      b.push("no characters yet — create one in Characters");
    } else if (a.characterId && !a.charactersLoaded) b.push("loading your characters…");
    else b.push("pick a character (Wan tab)");
  } else if (!defaultAsset(a.character, "face")) {
    b.push(`${a.character.name} needs a face picture first — add one in Characters`);
  }
  // (the wardrobe: a picked outfit / background can't be checked until the library is read)
  if (a.wardrobeLoading) b.push("loading your wardrobe…");
  // 3 · the clips
  const n = a.clips.length;
  if (n === 0) b.push("add clips first");
  const loading = a.clips.filter((v) => v.width === -1).length;
  if (loading > 0) b.push(`reading ${loading} clip${loading === 1 ? "" : "s"}…`);
  // 4 · over 15 s
  const long = a.clips.filter((v) => v.width !== 0 && wanClipTooLong(v.duration));
  if (long.length > 0) {
    b.push(
      `${long.length} clip${long.length === 1 ? " is" : "s are"} over ${CLIP_MAX_SECONDS} s — Wan takes at most ${CLIP_MAX_SECONDS} s; trim or remove ${long.length === 1 ? "it" : "them"}`,
    );
  }
  // 5 · undecodable / too big
  const bad = a.clips.filter((v) => v.width === 0).length;
  if (bad > 0) {
    b.push(`${bad} clip${bad === 1 ? "" : "s"} this browser can't read — remove ${bad === 1 ? "it" : "them"}`);
  }
  const big = a.clips.filter((v) => (v.file?.size ?? 0) > WAN_MAX_CLIP_MB * 1024 * 1024).length;
  if (big > 0) b.push(`${big} clip${big === 1 ? " is" : "s are"} over ${WAN_MAX_CLIP_MB} MB`);
  // (the length: the batch's, then each clip against Wan's 30 s in + out)
  const d = a.settings.duration;
  const batchLengthOk = d === "auto" || (Number.isInteger(d) && d >= 2 && d <= 30);
  if (!batchLengthOk) b.push("the length must be 2–30 s (or empty for auto)");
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
    const usd = estWanUsd(len.seconds, a.settings.resolution);
    atlasUsd += usd;
    perClip[v.id] = { seconds: len.seconds, usd, tooLong, problem };
  }
  // 6 · busy
  if (a.phase === "uploading") b.push(`uploading the clips… ${a.uploadedCount} of ${a.clips.filter((v) => v.file).length}`);
  else if (a.phase === "creating") b.push("creating the batch…");
  return {
    blockers: b,
    ready: b.length === 0 && a.phase === "idle" && !a.activeBatchId,
    cost: { atlasUsd, analysisUsd: a.analyze ? n * WAN_ANALYSIS_EST_USD : 0 },
    perClip,
  };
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
  clips: {
    url: string;
    name?: string;
    seconds?: number;
    width?: number;
    height?: number;
    notes?: string;
    extra?: string;
    duration?: number | "auto";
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
  return {
    characterId: a.character.id,
    ...(outfitId !== undefined ? { outfitId } : {}),
    backgroundId: wanBackgroundId(a.wardrobe, f.backgroundId),
    notes: f.notes,
    extra: f.extra,
    describe: f.describe,
    analyze: f.analyze,
    settings: { ...f.settings },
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
      };
    }),
  };
}

type EngineOverrides = {
  steps: number | null;
  cfg: number | null;
  sampler: string | null;
  scheduler: string | null;
  turbo: number | null;
};

const NO_OVERRIDES: EngineOverrides = {
  steps: null,
  cfg: null,
  sampler: null,
  scheduler: null,
  turbo: null,
};

function measure(file: File): Promise<{ url: string; w: number; h: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ url, w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => resolve({ url, w: 0, h: 0 });
    img.src = url;
  });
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

export function useBulkStagingStore() {
  const { credits, cost } = useCredits();
  // The layout renders pages only once the flag loaded, so this is settled at mount.
  const { images } = useDevMode();

  const [templates, setTemplates] = useState<Template[]>([]);
  const [migrationPending, setMigrationPending] = useState(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [aspect, setAspect] = useState<"3:4" | "source">("3:4");
  const [ratioIdx, setRatioIdx] = useState(1); // 3:4 — reproduces §1's 1288×1712
  const [portrait, setPortrait] = useState(true);
  const [mp, setMp] = useState(2.2);
  const [denoise, setDenoise] = useState(BULK_DEFAULT_DENOISE);
  const [repeats, setRepeats] = useState(1);
  // Phase V per-batch overrides — null/"" = inherit the template
  const [features, setFeatures] = useState("");
  const [ov, setOv] = useState<EngineOverrides>(NO_OVERRIDES);

  const [staged, setStaged] = useState<StagedSource[]>([]);
  const stagedRef = useRef(staged);
  // "images" = classic i2i · "frames" = capture one frame per video (image
  // batch) · "clips" = one Wan 3.0 video per clip. (The SKY "pairs" Videos
  // mode was removed 2026-09-24.)
  // Without dev mode the mode is pinned to "clips" (also if dev mode goes off
  // mid-session) and setSrcMode never lands on an image mode.
  const [srcModeState, setSrcModeState] = useState<BulkSrcMode>(images ? "images" : "clips");
  const srcMode: BulkSrcMode = images ? srcModeState : "clips";
  const setSrcMode = (m: BulkSrcMode) => {
    if (!images && m !== "clips") return;
    setSrcModeState(m);
  };
  const [videos, setVideos] = useState<StagedVideo[]>([]);
  const videosRef = useRef(videos);
  // Frames provenance inherited from a REUSED batch. A reuse re-stages a frames
  // batch as plain image sources (the videos were never part of the batch
  // record), so the live map below can't be rebuilt — without this the rerun
  // silently loses its video inputs on the board. Keyed by source url, so it
  // stays valid across the frames→images mode change. Ref, not state: nothing
  // renders it and the submit closure must see the current value.
  const seededOriginsRef = useRef<Record<string, string> | null>(null);
  // Latest lists, readable from run()'s async flow without stale closures.
  useEffect(() => {
    stagedRef.current = staged;
    videosRef.current = videos;
  }, [staged, videos]);
  // The mounted players — Run captures the frame each one is paused on.
  const videoEls = useRef(new Map<string, HTMLVideoElement>());
  const setVideoEl = (id: string, el: HTMLVideoElement | null) => {
    if (el) videoEls.current.set(id, el);
    else videoEls.current.delete(id);
  };
  // Batch-level frame affordances (Addendum 05): eight videos scrub by hand,
  // eighty don't.
  const scrubAll = (mode: "zero" | "middle") => {
    for (const el of videoEls.current.values()) {
      el.pause();
      const dur = Number.isFinite(el.duration) ? el.duration : 0;
      el.currentTime = mode === "zero" ? 0 : dur / 2;
    }
  };

  // ── clips mode: the Wan form, the characters, the key, per-clip overrides ──
  const [wanForm, setWanForm] = useState<WanStageForm>(WAN_FORM0);
  const [characters, setCharacters] = useState<CharacterWithAssets[]>([]);
  const [charactersLoaded, setCharactersLoaded] = useState(false);
  const [charactersError, setCharactersError] = useState<string | null>(null);
  const [keyMeta, setKeyMeta] = useState<KeyMeta | null>(null); // null = not checked yet
  const [overrides, setOverrides] = useState<Record<string, WanClipOverride>>({});
  // a seeded character not checked against the list yet (toast once if it's gone)
  const seededCharRef = useRef<string | null>(null);
  // The wardrobe library (both kinds), read while clips mode is open and on every focus; the
  // finder's changes call refresh(). A picture picked in the finder that this read doesn't have
  // yet (uploaded there a moment ago) counts until the next read lands (wanKnownWardrobe).
  const wardrobe = useWardrobe(undefined, srcMode === "clips");
  const [freshPicks, setFreshPicks] = useState<WanFreshPicks | null>(null);
  const wardrobeItems = wanKnownWardrobe(wardrobe.items, freshPicks);

  const [phase, setPhase] = useState<"idle" | "uploading" | "creating">("idle");
  const [uploadedCount, setUploadedCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [captionReady, setCaptionReady] = useState<boolean | null>(null);
  const [filter, setFilter] = useState<BulkFilter>("all");
  // Which inspector tab is showing — lives here (not in BulkInspector) so the
  // SIBLING footer can swap its CTA for the Carousel tab's.
  const [inspTabState, setInspTab] = useState<BulkInspTab>("compose");
  const inspTab: BulkInspTab = !images && inspTabState === "carousel" ? "compose" : inspTabState;

  // Set once Run succeeds — the same grid switches to live engine states.
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null);
  // R2 url → local object URL, so the running grid keeps serving the previews
  // it already has instead of re-fetching 500 sources from R2.
  const [previewByUrl, setPreviewByUrl] = useState<Record<string, string>>({});

  /** the Atlas key status (the bulkCarouselCore ensureKeyMeta pattern) — cheap; re-read
   *  whenever clips mode opens or the window regains focus, so a key saved elsewhere is seen */
  const ensureKeyMeta = useCallback(async () => {
    try {
      const res = await fetch("/api/carousels/key", { cache: "no-store" });
      const body = await res.json();
      setKeyMeta({ set: !!body.set, last4: body.last4 ?? null });
    } catch {
      setKeyMeta((m) => m ?? { set: false, last4: null });
    }
  }, []);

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

  // Clips mode: the key status + the characters, now and on every focus.
  useEffect(() => {
    if (srcMode !== "clips") return;
    let on = true;
    const load = () => {
      void ensureKeyMeta();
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
  }, [srcMode, ensureKeyMeta, refreshCharacters]);

  /** A Wan seed (the Board's clips, a reuse): clips mode with remote clips, width -1 =
   *  metadata loading (each ClipCard's player reports it via patchVideoMeta). */
  function applyWanSeed(w: WanSeed) {
    const all = Array.isArray(w.clips) ? w.clips.filter((c) => c && typeof c.url === "string" && c.url) : [];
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
    setSrcMode("clips");
    setVideos((prev) => {
      for (const v of prev) if (v.file) URL.revokeObjectURL(v.url);
      return clips;
    });
    videoEls.current.clear();
    const ovs: Record<string, WanClipOverride> = {};
    for (const c of clips) {
      const o = w.overrides?.[c.url];
      if (!o) continue;
      const od: unknown = o.duration; // the seed says a number; a hand-written one may say "auto"
      ovs[c.id] = {
        on: true,
        notes: typeof o.notes === "string" ? o.notes : "",
        extra: typeof o.extra === "string" ? o.extra : "",
        duration: od === "auto" ? "auto" : typeof od === "number" && Number.isInteger(od) && od >= 2 && od <= 30 ? od : null,
      };
    }
    setOverrides(ovs);
    const form = wanFormOfSeed(w);
    const characterId = form.characterId;
    if (characterId && charactersLoaded && !charactersError && !characters.some((c) => c.id === characterId)) {
      toast({ title: "Character gone", detail: "the batch's character no longer exists — pick another" });
      seededCharRef.current = null;
    } else seededCharRef.current = characterId;
    setFreshPicks(null);
    setWanForm({
      ...form,
      characterId: characterId && (!charactersLoaded || charactersError || characters.some((c) => c.id === characterId)) ? characterId : null,
    });
    const long = clips.filter((c) => wanClipTooLong(c.duration)).length;
    toast({
      kind: long ? undefined : "ok",
      title: "Clips loaded for Wan 3.0",
      detail:
        `${clips.length} clip${clips.length === 1 ? "" : "s"} staged` +
        (long ? ` — ${long} ${long === 1 ? "is" : "are"} over ${CLIP_MAX_SECONDS} s; Bulk refuses ${long === 1 ? "it" : "them"} until trimmed` : ""),
    });
  }

  // Apply a batch seed (reuse-in-bulk hand-off OR the drawer's reuse chip):
  // resets to a clean staging state with url-backed sources + frozen params.
  // An image / frames seed without dev mode is refused (toast, nothing staged)
  // — returns whether the seed was applied. `tplList` null = the templates
  // could not be read: the template pick is skipped (no false "gone" notice).
  function applySeed(seed: BulkSeed, tplList?: Template[] | null): boolean {
    if (!seedAllowed(seed, images)) {
      toast({ title: IMAGES_OFF, detail: "only Wan clips can be sent to Bulk" });
      return false;
    }
    const list = tplList === undefined ? templates : tplList;
    seededOriginsRef.current =
      seed.frameOrigins && Object.keys(seed.frameOrigins).length > 0 ? seed.frameOrigins : null;
    setActiveBatchId(null);
    setPreviewByUrl({});
    setError(null);
    setPhase("idle");
    setFilter("all");
    // A seed with `wan` opens clips mode; everything else about it is ignored (§8.2).
    const wan = seed.wan;
    if (wan) {
      applyWanSeed(wan);
      return true;
    }
    setSrcMode("images");
    if (seed.templateId && list && list.some((t) => t.id === seed.templateId)) {
      setSelectedTemplateId(seed.templateId);
    } else if (seed.templateId && list) {
      toast({
        title: "Template gone",
        detail: "the batch's template no longer exists — pick another",
      });
    }
    setAspect(seed.aspect === "source" ? "source" : "3:4");
    if (seed.mp != null && Number.isFinite(seed.mp)) setMp(seed.mp);
    if (seed.denoise != null) setDenoise(normalizeBulkDenoise(seed.denoise));
    if (seed.repeats != null && Number.isInteger(seed.repeats)) {
      setRepeats(Math.min(MAX_REPEATS, Math.max(1, seed.repeats)));
    }
    setFeatures(seed.features ?? "");
    setOv({
      steps: seed.steps ?? null,
      cfg: seed.cfg ?? null,
      sampler: seed.sampler ?? null,
      scheduler: seed.scheduler ?? null,
      turbo: seed.turboLoraStrength ?? null,
    });
    if (seed.width && seed.height) {
      // reverse-match the ratio chips; fall back to leaving defaults
      const r = seed.width / seed.height;
      let best = -1;
      let bestDiff = Infinity;
      let bestPortrait = true;
      RATIOS.forEach((rt, i) => {
        for (const p of [true, false]) {
          const rr = p ? rt.w / rt.h : rt.h / rt.w;
          const diff = Math.abs(rr - r);
          if (diff < bestDiff) {
            bestDiff = diff;
            best = i;
            bestPortrait = p;
          }
        }
      });
      if (best >= 0) {
        setRatioIdx(best);
        setPortrait(bestPortrait);
      }
    }
    // Seeds without sources (Describe's "Send to Bulk" carries only the
    // caption guidance) leave whatever is already staged alone.
    if (seed.sources.length > 0) {
      setStaged((prev) => {
        for (const sc of prev) if (sc.kind === "file") URL.revokeObjectURL(sc.preview);
        return seed.sources.slice(0, MAX_ITEMS).map(
          (sc): StagedSource => ({
            id: crypto.randomUUID(),
            kind: "url",
            url: sc.url,
            width: sc.width ?? 0,
            height: sc.height ?? 0,
          }),
        );
      });
    }
    // Remote videos ("Use in Bulk" seeds) → video-frames mode. Staged
    // synchronously with width -1 = "metadata loading"; each FrameCard's own
    // player reports real duration/dims via patchVideoMeta (a detached async
    // probe here gets eaten by the strict-mode double-mount).
    const vids = seed.videoSources ?? [];
    if (vids.length > 0) {
      setSrcMode("frames");
      setVideos(
        vids.slice(0, MAX_VIDEOS).map((v) => ({
          id: crypto.randomUUID(),
          name: v.name ?? v.url.split("/").pop() ?? "video",
          url: v.url,
          duration: 0,
          width: -1,
          height: 0,
          remote: true,
        })),
      );
    }
    return true;
  }

  /** FrameCard reports its player's metadata (remote-seeded videos). */
  function patchVideoMeta(id: string, dur: number, w: number, h: number) {
    setVideos((prev) =>
      prev.map((v) => (v.id === id ? { ...v, duration: dur, width: w, height: h } : v)),
    );
  }

  // Templates are an image feature: read only with dev mode on (the route
  // answers 403 without it); turning dev mode on reads them. The request is
  // kept so a waiting image seed can use its answer (null = the read failed).
  const templatesReq = useRef<Promise<Template[] | null> | null>(null);
  useEffect(() => {
    if (!images) return;
    let on = true;
    templatesReq.current = fetchTemplates().then(
      ({ templates: got, migrationPending: mig }) => {
        if (on) {
          setTemplates(got);
          setMigrationPending(mig);
        }
        return got;
      },
      // header still renders; the empty state explains itself
      () => null,
    );
    return () => {
      on = false;
    };
  }, [images]);

  // Mount: the reuse-in-bulk seed (if one waits) and the caption-model probe.
  // The seed is taken FIRST and independently of the templates read (dev mode,
  // 2026-09-25c): a Wan seed (the Board's clips, a clips reuse) needs no
  // templates and applies at once — before, a failed or refused templates read
  // silently dropped it. An image seed without dev mode is refused (toast); with
  // it, it waits for the templates (its template pick is checked against them).
  // The seed is applied even if a strict-mode re-run cleaned this effect up in
  // between: it was already taken, and the state it writes survives the re-run.
  useEffect(() => {
    let on = true;
    const seed = takeBulkSeed();
    if (seed) {
      if (seed.wan || !images) {
        queueMicrotask(() => void applySeed(seed, null));
      } else {
        void (templatesReq.current ?? Promise.resolve(null)).then((list) => {
          if (!applySeed(seed, list)) return;
          const n = seed.sources.length + (seed.videoSources?.length ?? 0);
          if (n > 0) {
            toast({
              kind: "ok",
              title: "Batch inputs loaded",
              detail: seed.videoSources?.length
                  ? `${seed.videoSources.length} video${seed.videoSources.length === 1 ? "" : "s"} staged — scrub each to the frame you want`
                  : `${seed.sources.length} source${seed.sources.length === 1 ? "" : "s"} + params restored`,
            });
          }
        });
      }
    }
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

  // Revoke every object URL on unmount (previews must survive the run, so
  // per-source revocation only happens on explicit remove/clear). The refs are
  // read at CLEANUP time on purpose — the mount-time lists are empty.
  useEffect(() => {
    return () => {
      for (const s of stagedRef.current) if (s.kind === "file") URL.revokeObjectURL(s.preview);
      for (const v of videosRef.current) URL.revokeObjectURL(v.url);
    };
  }, []);

  const selectedTemplate = templates.find((t) => t.id === selectedTemplateId) ?? null;

  function selectTemplate(id: string | null) {
    setSelectedTemplateId(id);
    const t = templates.find((x) => x.id === id);
    if (t) {
      // The template's tuned denoise seeds the slider (still per-run
      // adjustable); switching templates resets the per-batch overrides —
      // they were relative to the previous template.
      setDenoise(normalizeBulkDenoise(t.denoise));
      setFeatures("");
      setOv(NO_OVERRIDES);
    }
  }

  async function addFiles(list: FileList | File[]) {
    // No staging while a batch is live OR mid-run: run() snapshots its lists
    // at call time, so a drop during "uploading"/"creating" would render a
    // row that silently never joins the created batch.
    if (activeBatchId || phase !== "idle") return;
    if (srcMode === "frames" || srcMode === "clips") {
      const cap = srcMode === "clips" ? MAX_WAN_CLIPS : MAX_VIDEOS;
      const files = [...list].filter((f) => f.type.startsWith("video/"));
      const room = cap - videosRef.current.length;
      if (srcMode === "clips" && files.length > Math.max(0, room)) {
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
      return;
    }
    const files = [...list].filter((f) => f.type.startsWith("image/"));
    const room = MAX_ITEMS - stagedRef.current.length;
    if (room <= 0) return;
    const takes = files.slice(0, room);
    const measured = await Promise.all(takes.map(measure));
    setStaged((prev) => [
      ...prev,
      ...takes.map(
        (file, i): StagedSource => ({
          id: crypto.randomUUID(),
          kind: "file",
          file,
          preview: measured[i].url,
          width: measured[i].w,
          height: measured[i].h,
        }),
      ),
    ]);
  }

  function removeStaged(id: string) {
    setStaged((prev) => {
      const gone = prev.find((s) => s.id === id);
      if (gone?.kind === "file") URL.revokeObjectURL(gone.preview);
      return prev.filter((s) => s.id !== id);
    });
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
    videoEls.current.delete(id);
  }

  function clearAll() {
    seededOriginsRef.current = null;
    setStaged((prev) => {
      for (const s of prev) if (s.kind === "file") URL.revokeObjectURL(s.preview);
      return [];
    });
    setVideos((prev) => {
      for (const v of prev) URL.revokeObjectURL(v.url);
      return [];
    });
    setOverrides({});
    videoEls.current.clear();
  }

  /** back to a clean staging grid after a batch settles */
  function startNewBatch() {
    setActiveBatchId(null);
    setPreviewByUrl({});
    setError(null);
    setPhase("idle");
    clearAll();
  }

  // ── clips mode: the form's setters ──
  const wanCharacter = characters.find((c) => c.id === wanForm.characterId) ?? null;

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
  // an id picked (a seed's) that the library, not read yet, can't confirm
  const unconfirmed = (id: string | null | undefined) =>
    typeof id === "string" && id !== "" && !wardrobeItems.some((i) => i.id === id);
  const wardrobeLoading = !wardrobe.loaded && (unconfirmed(wanForm.outfitId) || unconfirmed(wanForm.backgroundId));

  const clipsMode = srcMode === "clips";
  const wanIssues = wanStagingIssues({
    keyMeta,
    characterId: wanForm.characterId,
    character: wanCharacter,
    charactersLoaded,
    charactersError,
    characterCount: characters.length,
    wardrobeLoading,
    clips: clipsMode ? videos : [],
    overrides,
    settings: wanForm.settings,
    analyze: wanForm.analyze,
    phase,
    uploadedCount,
    activeBatchId,
  });

  const sourceCount = srcMode === "images" ? staged.length : videos.length;
  const undecodable = srcMode !== "images" && videos.some((v) => v.width === 0);
  const totalCost = clipsMode ? 0 : sourceCount * repeats * cost;
  const fixedDims = computeDims(mp, RATIOS[ratioIdx], portrait);
  const balance = credits ?? 0;
  const insufficient = credits != null && totalCost > balance;
  const ready = clipsMode
    ? wanIssues.ready
    : phase === "idle" &&
      !activeBatchId &&
      sourceCount > 0 &&
      !insufficient &&
      !undecodable &&
      !!selectedTemplateId &&
      captionReady !== false;

  /** Queue the clips as ONE Wan batch: upload the local clips to OUR R2 (url-backed clips
   *  are already there), create the batch, hand it to the engine. Nothing is billed here —
   *  the engine's per-clip submits are. */
  async function runClips() {
    if (srcMode !== "clips" || !wanIssues.ready || !wanCharacter) return;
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
      return;
    }
    setPhase("uploading");
    setUploadedCount(0);
    const urls: (string | null)[] = clips.map((v) => (v.file ? null : v.url));
    const failures: string[] = [];
    const local = clips.map((v, i) => ({ v, i })).filter((x) => x.v.file);
    await parallel(local, 4, async ({ v, i }) => {
      try {
        urls[i] = await uploadFile(v.file!); // presign → PUT direct to R2, 2 attempts inside
        setUploadedCount((c) => c + 1);
      } catch (e) {
        failures.push(`${v.name}: ${e instanceof Error ? e.message : e}`);
      }
    });
    if (failures.length > 0) {
      setPhase("idle");
      setError(
        `${failures.length} upload${failures.length === 1 ? "" : "s"} failed — nothing was started. First error: ${failures[0]}`,
      );
      return;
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
        throw new Error("Save your Atlas key first — the Wan tab's Atlas key.");
      }
      if (!res.ok || !data.batchId) throw new Error(data.error ?? `batch create failed (HTTP ${res.status})`);
      // The running grid reuses local previews: uploaded R2 url → object URL.
      const map: Record<string, string> = {};
      clips.forEach((v, i) => {
        if (v.file && urls[i]) map[urls[i]!] = v.url;
      });
      setPreviewByUrl(map);
      setActiveBatchId(data.batchId);
      try {
        localStorage.setItem("rs.lastBatchId", data.batchId);
      } catch {}
      setPhase("idle");
    } catch (e) {
      setPhase("idle");
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function run() {
    if (srcMode === "clips") return runClips();
    if (!ready) return;
    if (!selectedTemplateId) return;
    setError(null);
    setPhase("uploading");
    setUploadedCount(0);

    // The upload list: staged FILES (url-backed entries skip upload — they're
    // already on R2); in frames mode, each player's currently-paused frame is
    // captured right here — the videos themselves never leave the browser.
    let list: { file: File; width?: number; height?: number; name: string }[] = [];
    const preUploaded: { sourceUrl: string; width?: number; height?: number }[] = [];
    if (srcMode === "frames") {
      try {
        list = await Promise.all(
          videosRef.current.map(async (v) => {
            const el = videoEls.current.get(v.id);
            if (!el || el.videoWidth === 0) {
              throw new Error(`${v.name}: video isn't decodable in this browser`);
            }
            el.pause();
            const blob = await captureFrame(el);
            const base = v.name.replace(/\.[a-z0-9]+$/i, "");
            return {
              file: new File([blob], `${base}-${fmtTime(el.currentTime)}.jpg`, {
                type: "image/jpeg",
              }),
              width: el.videoWidth,
              height: el.videoHeight,
              name: v.name,
            };
          }),
        );
      } catch (e) {
        setPhase("idle");
        setError(e instanceof Error ? e.message : String(e));
        return;
      }
    } else {
      for (const s of stagedRef.current) {
        if (s.kind === "url") {
          preUploaded.push({
            sourceUrl: s.url,
            width: s.width || undefined,
            height: s.height || undefined,
          });
        } else {
          list.push({
            file: s.file,
            width: s.width || undefined,
            height: s.height || undefined,
            name: s.file.name,
          });
        }
      }
    }

    const uploaded: ({ sourceUrl: string; width?: number; height?: number } | null)[] =
      new Array(list.length).fill(null);
    const failures: string[] = [];
    const previewOf = new Map<File, string>();
    if (srcMode === "images") {
      for (const s of stagedRef.current) {
        if (s.kind === "file") previewOf.set(s.file, s.preview);
      }
    }

    await parallel(list, 4, async (s, i) => {
      try {
        const url = await uploadFile(s.file); // presign → PUT direct to R2, 2 attempts inside
        uploaded[i] = {
          sourceUrl: url,
          width: s.width || undefined,
          height: s.height || undefined,
        };
        setUploadedCount((c) => c + 1);
      } catch (e) {
        failures.push(`${s.name}: ${e instanceof Error ? e.message : e}`);
      }
    });

    if (failures.length > 0) {
      setPhase("idle");
      setError(
        `${failures.length} upload${failures.length === 1 ? "" : "s"} failed — nothing was started, no credits spent. First error: ${failures[0]}`,
      );
      return;
    }

    // Frames provenance: captured-frame url → the original video's R2 url
    // (remote/board-sent videos only — local drops have no server-side url).
    // Rides bulk_batches.params so Send-to-Board can show the video as input.
    let frameOrigins: Record<string, string> | undefined;
    if (srcMode === "frames") {
      const map: Record<string, string> = {};
      videosRef.current.forEach((v, i) => {
        const u = uploaded[i]; // list ↔ videos are index-aligned in frames mode
        if (u && v.remote && /^https:\/\//.test(v.url)) map[u.sourceUrl] = v.url;
      });
      if (Object.keys(map).length > 0) frameOrigins = map;
    }

    setPhase("creating");
    try {
      const items = [
        ...preUploaded,
        ...(uploaded.filter(Boolean) as { sourceUrl: string; width?: number; height?: number }[]),
      ];
      // Reuse fallback: a rerun re-stages frames as image sources, so the live
      // map above is empty. Inherit the original batch's mapping, narrowed to
      // the sources actually being submitted — dropping a source must not carry
      // its stale origin, and an unrelated re-stage contributes nothing.
      if (!frameOrigins && seededOriginsRef.current) {
        const inherited: Record<string, string> = {};
        for (const it of items) {
          const v = seededOriginsRef.current[it.sourceUrl];
          if (typeof v === "string") inherited[it.sourceUrl] = v;
        }
        if (Object.keys(inherited).length > 0) frameOrigins = inherited;
      }
      const res = await fetch("/api/bulk/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateId: selectedTemplateId,
          aspect,
          width: fixedDims.width,
          height: fixedDims.height,
          mp,
          denoise,
          repeats,
          items,
          ...(frameOrigins ? { frameOrigins } : {}),
          // Phase V overrides — omit anything inherited
          ...(features.trim() ? { features: features.trim() } : {}),
          ...(ov.steps != null ? { steps: ov.steps } : {}),
          ...(ov.cfg != null ? { cfg: ov.cfg } : {}),
          ...(ov.sampler != null ? { sampler: ov.sampler } : {}),
          ...(ov.scheduler != null ? { scheduler: ov.scheduler } : {}),
          ...(ov.turbo != null ? { turboLoraStrength: ov.turbo } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "batch create failed");
      // The running grid reuses local previews: uploaded R2 url → object URL.
      const map: Record<string, string> = {};
      list.forEach((s, i) => {
        const u = uploaded[i];
        const preview = previewOf.get(s.file);
        if (u && preview) map[u.sourceUrl] = preview;
      });
      setPreviewByUrl(map);
      setActiveBatchId(data.batchId as string);
      try {
        localStorage.setItem("rs.lastBatchId", data.batchId as string);
      } catch {}
      setPhase("idle");
    } catch (e) {
      setPhase("idle");
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return {
    // data
    templates,
    migrationPending,
    selectedTemplateId,
    selectedTemplate,
    selectTemplate,
    aspect,
    setAspect,
    ratioIdx,
    setRatioIdx,
    portrait,
    setPortrait,
    mp,
    setMp,
    denoise,
    setDenoise,
    repeats,
    setRepeats,
    features,
    setFeatures,
    ov,
    setOv,
    // sources
    staged,
    videos,
    srcMode,
    setSrcMode,
    addFiles,
    removeStaged,
    removeVideo,
    patchVideoMeta,
    clearAll,
    setVideoEl,
    scrubAll,
    // clips mode (Wan 3.0)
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
      characters,
      charactersLoaded,
      charactersError,
      refreshCharacters,
      keyMeta,
      setKeyMeta,
      overrides,
      setOverride,
      ...wanIssues,
    },
    runClips,
    // run state
    phase,
    uploadedCount,
    error,
    captionReady,
    activeBatchId,
    previewByUrl,
    startNewBatch,
    applySeed,
    run,
    // ui
    filter,
    setFilter,
    inspTab,
    setInspTab,
    // derived
    sourceCount,
    undecodable,
    totalCost,
    fixedDims,
    balance,
    credits,
    cost,
    insufficient,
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

/** the memoized ratio label list for chips */
export function useRatioLabels() {
  return useMemo(() => RATIOS.map((r) => r.label), []);
}
