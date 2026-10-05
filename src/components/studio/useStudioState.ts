"use client";

// The Studio's store (StudioCtx): the live jobs feed, the Video tab's form (useWanVideo, exposed
// as `video`), Generate, Reuse, the gallery filter and the lightbox. Regions consume it via
// StudioCtx (see StudioNext.tsx).
// Redesign 2026-09 (docs/REDESIGN_2026-09.md §5 R1): `generate()` is the bar's one click —
// Gemini first when it has to look (useWanVideo.needsGemini), then the video, both on the
// inputs frozen at the click (video.snapshot(), 2026-09-26); the gallery's
// filter is one of All · a character's name · Failed (`videoFilter`). The run ledger and its
// "All history" paging are gone (History has them).
//
// The SKY video generator was REMOVED 2026-09-24; the Video tab is Wan 3.0 character
// replacement on the user's own Atlas key. Old SKY rows keep their mode/params and stay readable
// everywhere; Reuse loads their clip + reference picture into the Wan 3.0 flow (see applyReuse).
// The image tabs (Compose / Engine / Faceswap, templates, LoRAs, the image submit) were REMOVED
// with the image pipeline on 2026-09-26 — archive/image-pipeline/README.md, tag
// image-pipeline-final. Old image rows stay readable in History; they have no Reuse.
//
// Studio › Image (2026-09-29, Daniel): the bar has a Video | Image tab row (`mode`, kept in
// localStorage["rs.bar.mode"]); the Image tab is the ONE-CLICK swap of a saved character into a
// canvas photo (Qwen 2.1 BFS on RunPod, app spend — docs/SWAP_QWEN21.md), its form `image`
// (useSwapImage). `generateImage()`: the card lands at once (mode "swap", the "writing prompt"
// phase, the canvas's colours), POST /api/swap with the Notes (`task`) — the server inserts the
// row under the card's id, has Gemini write the prompt, submits; the tab may close. The results
// share the Studio gallery with the videos (galleryOf); the feed polls their progress every 3 s
// (useJobsFeed). Reuse of a swap row = "Run again" (reuseSwap); a result can become the next
// canvas (reuseAsCanvas); a failed one is sent again as it was, its written prompt included
// (retrySwap — the failed card's Retry).
//
// Studio › Upscale (2026-09-30, Daniel — opus5-changes/2026-09-30-upscale/PLAN.md): the third tab, BytePlus's
// video upscaler on the user's own Atlas key; its form `upscale` (useUpscale — the whole clip + 720p | 1080p).
// `generateUpscale()`: the card lands at once (mode "upscale", params.upscale, the clip's colours), then
// POST /api/upscale — the route inserts the row first (under the card's id), then submits. A refused POST
// turns the card into the failed tile with the reason (`unsent` when no row was written), like the Video
// bar's. The lightbox's "Upscale" on a finished video = upscaleRow (that video in the Upscale tab); Reuse of
// an upscale row = "Run again" (reuseUpscale: its source and resolution back in the tab).
//
// Studio › Carousel (2026-10-04 — opus5-changes/2026-10-04-carousel/PLAN.md Slice B): the fourth tab, Nano Banana on
// the user's own Atlas key; its form and runs `carousel` (useCarousel — one photo + a character → the original plus
// a few slides). Its Generate lands one card per planned slide at once (mode "carousel"; the gallery joins them
// into one group), then POST /api/carousel. Reuse of a slide row = "Make again" (carousel.makeAgain: the same
// photo, character, face and plan in the Carousel tab).

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useCredits } from "@/lib/useCredits";
import { dedupeJobs, type Job } from "@/lib/jobs";
import { swapWritingProgress } from "@/lib/swapProgress";
import { toast } from "@/components/ui/feedback";
import { useJobsFeed } from "@/components/studio/useJobsFeed";
import {
  WanApiError,
  buildPostBody,
  postWanVideo,
  useWanVideo,
  type WanSnapshot,
} from "@/components/studio/useWanVideo";
import type { WanAnalyzeResult } from "@/lib/wan/types";
import { estWanUsd } from "@/lib/pricing";
import { isUnsent, swapOf, type JobStage, type StudioJob } from "@/components/studio/studioJobs";
import { clipPalette, imagePalette } from "@/components/studio/cardTint";
import {
  SWAP_REF_ROLES,
  gradedUrlsOf,
  refAssetsOf,
  useSwapImage,
  type SwapRefAssets,
  type SwapSnapshot,
} from "@/components/studio/useSwapImage";
import {
  UPSCALE_FPS,
  UPSCALE_MODEL,
  UPSCALE_USD_PER_SECOND,
  UpscaleApiError,
  postUpscale,
  upscaleOf,
  useUpscale,
  type UpscaleSnapshot,
} from "@/components/studio/useUpscale";
import { useCarousel } from "@/components/studio/useCarousel";
import { isCarouselJob } from "@/components/carousel/carouselJobs";

/** Studio › Video's filter pills: every video, one character's (by name), the failed ones. */
export type VideoFilter = { kind: "all" } | { kind: "failed" } | { kind: "character"; name: string };

/** The bar's tab (2026-09-29): Video (Wan 3.0) | Image (the one-click swap) | Upscale (BytePlus, 2026-09-30) |
 *  Carousel (Nano Banana, 2026-10-04). */
export type BarMode = "video" | "image" | "upscale" | "carousel";
const MODE_KEY = "rs.bar.mode";

/** The POST /api/swap body (docs/SWAP_QWEN21.md): the one-click path sends the Notes (`task`);
 *  Retry also sends the failed row's written `prompt` (the prompt path — no Gemini again; the task
 *  rides along for Reuse). */
export type SwapPostBody = {
  id: string;
  characterId: string;
  canvasUrl: string;
  task: string;
  prompt?: string;
  outfitId?: string;
  extraUrls?: string[];
  /** a picked version (character_assets id) per role instead of the ★ default — only the roles
   *  picked away from it (the server falls back for the others) */
  refAssets?: SwapRefAssets;
  seed?: number;
  batch: number;
  steps: number;
};
/** A failed POST /api/swap: the route's `error`, its HTTP status (0 = no answer), the row it had
 *  inserted when it got that far, and whether Gemini refused. */
export class SwapApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly generationId?: string,
    readonly refused?: boolean,
  ) {
    super(message);
  }
}
/** POST /api/swap → { generationId, jobRef, seed, usd }; a failure throws SwapApiError. */
export async function postSwap(body: SwapPostBody): Promise<{ generationId: string; jobRef: string; seed: number; usd: number }> {
  let res: Response;
  try {
    res = await fetch("/api/swap", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch (e) {
    throw new SwapApiError(e instanceof Error ? e.message : String(e), 0);
  }
  const data = ((await res.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  if (!res.ok || typeof data.generationId !== "string") {
    throw new SwapApiError(
      typeof data.error === "string" && data.error ? data.error : `the image could not be started (HTTP ${res.status})`,
      res.ok ? 500 : res.status,
      typeof data.generationId === "string" ? data.generationId : undefined,
      data.refused === true,
    );
  }
  return {
    generationId: data.generationId,
    jobRef: typeof data.jobRef === "string" ? data.jobRef : "",
    seed: typeof data.seed === "number" ? data.seed : 0,
    usd: typeof data.usd === "number" ? data.usd : 0,
  };
}
/** What one swap is sent with: the Generate click's snapshot, or a failed job's inputs (Retry). */
export type SwapLaunch = Pick<
  SwapSnapshot,
  | "characterId"
  | "characterName"
  | "canvasUrl"
  | "canvasPreview"
  | "task"
  | "outfitId"
  | "extraUrls"
  | "seed"
  | "refs"
  | "refAssets"
  | "refAssetIds"
> & {
  batch: number;
  steps: number;
  /** a finished prompt (Retry of a row Gemini had written one for); absent = Gemini writes it */
  prompt?: string;
};
/** The body for a launch (pure). */
export function buildSwapBody(id: string, snap: SwapLaunch): SwapPostBody {
  return {
    id,
    characterId: snap.characterId,
    canvasUrl: snap.canvasUrl,
    task: snap.task,
    ...(snap.prompt ? { prompt: snap.prompt } : {}),
    ...(snap.outfitId ? { outfitId: snap.outfitId } : {}),
    ...(snap.extraUrls.length ? { extraUrls: [...snap.extraUrls] } : {}),
    ...(Object.keys(snap.refAssets).length ? { refAssets: { ...snap.refAssets } } : {}),
    ...(snap.seed !== null ? { seed: snap.seed } : {}),
    batch: snap.batch,
    steps: snap.steps,
  };
}

const creditsChanged = () => window.dispatchEvent(new Event("credits-changed"));

export type StudioStore = ReturnType<typeof useStudioState>;
export const StudioCtx = createContext<StudioStore | null>(null);
export function useStudio(): StudioStore {
  const ctx = useContext(StudioCtx);
  if (!ctx) throw new Error("useStudio outside StudioCtx");
  return ctx;
}

export function useStudioState() {
  const feed = useJobsFeed();
  const { jobs, setJobs, hydrateFilter } = feed;
  // the credit unit — the lightbox prices an old non-Wan row with it (BILLING_MODE "credits")
  const { cost } = useCredits();
  // The Video tab (Wan 3.0 character replacement): its whole form, the live
  // prompt and the reasons Generate is blocked.
  const video = useWanVideo();

  // The Image tab (the one-click swap): its form. The characters are the Video tab's list (one
  // read); its default character is the Video tab's Subject 1.
  const image = useSwapImage({ characters: video.characters, subjectId: video.characterIds[0] ?? null });

  // The Upscale tab (BytePlus on the user's Atlas key): its form. The key's state is the Video tab's read.
  const upscale = useUpscale({ keyMissing: video.keyMissing });

  // ── ui state ──
  // The gallery always wants the user's last videos and swap images, whatever the mix.
  useEffect(() => {
    hydrateFilter("video");
    hydrateFilter("swap");
    // the upscales (mode "upscale") — a no-op until the feed's kind-aware backfill knows the kind (glue)
    hydrateFilter("upscale");
    // the carousel slides (mode "carousel", 2026-10-04)
    hydrateFilter("carousel");
  }, [hydrateFilter]);
  // The bar's tab: "video" until the stored one is read (after mount — the server render has no
  // localStorage), then kept on every change.
  const [mode, setModeState] = useState<BarMode>("video");
  useEffect(() => {
    queueMicrotask(() => {
      try {
        const kept = localStorage.getItem(MODE_KEY);
        if (kept === "image" || kept === "upscale" || kept === "carousel") setModeState(kept);
      } catch {
        // private window: the Video tab
      }
    });
  }, []);
  const setMode = (m: BarMode) => {
    setModeState(m);
    try {
      localStorage.setItem(MODE_KEY, m);
    } catch {
      // private window: not kept
    }
  };
  // The Carousel tab (Nano Banana on the user's Atlas key, 2026-10-04): its form and runs. Its default character
  // is the Image tab's; the key's state is the Video tab's read.
  const carousel = useCarousel({
    characters: video.characters,
    defaultCharacterId: image.characterId,
    keyMissing: video.keyMissing,
    setJobs,
    showBar: () => setMode("carousel"),
    openKeyPanel: () => video.openKeyPanel(),
    markKeyMissing: () => video.setKeyMeta({ set: false, last4: null }),
  });
  const [videoFilter, setVideoFilter] = useState<VideoFilter>({ kind: "all" });
  // Lightbox: the open job's REACT key (works for optimistic cards too).
  const [lightboxId, setLightboxId] = useState<string | null>(null);

  // One Wan 3.0 video (instant feedback, 2026-09-26): the optimistic card appears on the
  // Generate click — stage "enhancing" while the prompt enhance runs, "sending" while the POST
  // is in flight — then the POST's answer is patched onto it. The card's label is the one
  // /api/video writes as the row's prompt ("[video]" is what isVideoJob and History key on).
  // A PAID job on the user's own Atlas key, so one at a time: the enhance (`video.analyzing`)
  // and then `video.submitting` block Generate until the POST answers (it uploads the clip and
  // pictures to Atlas first). A card that fails before the server took it turns into the failed
  // tile with the reason (`unsent`: no row exists; ✕ or "Clear failed" drops it).
  // A sent job is sent (Daniel, 2026-09-26): everything the job needs is frozen at the click
  // (video.snapshot()); the enhance and the POST use that snapshot only, so what the user does
  // in the bar meanwhile (Notes, pictures, a hand edit) belongs to the next job.
  // `inFlight` closes the one-render gap between the enhance ending and `submitting` starting.
  const inFlight = useRef(false);
  const patchCard = (id: string, next: Partial<StudioJob>) =>
    setJobs((prev) => prev.map((j) => (j.id === id ? ({ ...j, ...next } as StudioJob) : j)));
  /** The card could not be sent: the failed tile with the verbatim reason (nothing charged). */
  const failCard = (id: string, reason: string) =>
    patchCard(id, { status: "error", error: reason, stage: undefined, unsent: true });

  /** The card's own params: the snapshot's length, resolution and people. */
  const cardParams = (snap: WanSnapshot) => ({
    wan: true,
    atlasUsd: estWanUsd(snap.duration, snap.resolution),
    settings: { resolution: snap.resolution, duration: snap.duration },
    ...(snap.characterIds.some(Boolean) ? { characterIds: [...snap.characterIds] } : {}),
  });

  function addCard(id: string, stage: JobStage, snap: WanSnapshot) {
    // The card's id is also the row's (sent as `id`): /api/video inserts the
    // row under it, so the Realtime INSERT heard while the files upload merges
    // into this card (dbId) instead of showing a second one.
    const job: StudioJob = {
      id,
      dbId: id,
      seed: snap.settings.seed ?? 0,
      prompt: snap.label,
      width: snap.dims.width,
      height: snap.dims.height,
      status: "submitting",
      startedAt: Date.now(),
      mode: "video",
      model: "wan3",
      // the chip names the character(s) at once (the row brings the same ids)
      characterId: snap.characterIds[0] ?? null,
      params: cardParams(snap),
      stage,
    };
    setJobs((prev) => [job, ...prev]);
    // the card's tint (card 5a): the snapshot's clip — this browser's preview when it still has
    // one (not for a clip cut on the server: the preview is the uncut file), else our storage
    // URL — read once; unreadable → the tile's neutral stone tones
    const clip = snap.ui.clip;
    const src = (!clip?.originalUrl && clip?.preview) || clip?.url || "";
    void clipPalette(src).then((palette) => {
      if (palette) patchCard(id, { palette });
    });
  }

  /** Send the snapshot with `analysis` (its own on the no-enhance path, the fresh one after
   *  prompt enhance — `sig` = what that analysis was made for, `billed` = its cost rode along
   *  already). Reads nothing of the live form. */
  function queueVideo(id: string, snap: WanSnapshot, analysis: WanAnalyzeResult | null, sig: string, billed: boolean) {
    const built = buildPostBody(id, snap, analysis, sig, billed);
    if ("error" in built) {
      failCard(id, `not sent: ${built.error}`);
      toast({ title: "Not generated", detail: built.error });
      inFlight.current = false;
      return;
    }
    const { body } = built;
    patchCard(id, { stage: "sending", seed: body.settings.seed ?? 0 });
    video.setSubmitting(true);
    postWanVideo(body)
      .then((data) => {
        if (body.analysisUsd) video.markAnalysisBilled(analysis);
        setJobs((prev) =>
          dedupeJobs(
            prev.map((j) =>
              j.id === id
                ? ({
                    ...j,
                    dbId: data.generationId,
                    jobRef: data.jobRef,
                    status: j.status === "submitting" ? "queued" : j.status,
                    stage: undefined,
                  } as StudioJob)
                : j,
            ),
          ),
        );
        toast({
          kind: "ok",
          title: "Video sent to Wan 3.0",
          detail: "it usually takes 2–4 minutes and keeps running if you close the page",
        });
        creditsChanged();
      })
      .catch((e) => {
        const status = e instanceof WanApiError ? e.status : 0;
        const reason = e instanceof Error ? e.message : String(e);
        // Before the row was heard (the card still "submitting"): 400 / 409 / 428 / most 5xx
        // created no row — the card turns into the failed tile (`unsent`, ✕ drops it). A 502
        // failed the row it had inserted under this card's id, so that card IS the row's card:
        // failed, without `unsent`. Once the row merged in (Realtime, the card past
        // "submitting") the row speaks: a 502 / 4xx shows the failure now; any other error
        // (e.g. the 500 "submitted to Atlas but could not be recorded" — that job RUNS) only
        // drops the stage, and the row's own events carry on.
        setJobs((prev) =>
          prev.map((j) => {
            if (j.id !== id) return j;
            const settled = j.status === "done" || j.status === "error";
            const heard = j.status !== "submitting";
            const fails = !settled && (!heard || status === 502 || (status >= 400 && status < 500));
            return {
              ...j,
              stage: undefined,
              ...(fails
                ? {
                    status: "error",
                    error: status === 428 ? "save your Atlas key first" : reason,
                    ...(!heard && status !== 502 ? { unsent: true } : {}),
                  }
                : {}),
            } as StudioJob;
          }),
        );
        if (status === 428) {
          video.setKeyMeta({ set: false, last4: null });
          video.openKeyPanel();
          toast({ title: "Save your Atlas key first", detail: "open the Account menu · Atlas key" });
        } else if (status === 400) {
          toast({ title: "Wan can't take this job as it stands", detail: reason });
        } else {
          toast({ title: "The video could not be started", detail: reason });
        }
      })
      .finally(() => {
        video.setSubmitting(false);
        inFlight.current = false;
      });
  }

  // Studio › Video's Generate (the bar's one click, ⌘⏎): the job is frozen now (the snapshot)
  // and its card appears. When the prompt has to be enhanced first (on, the prompt not
  // hand-edited, the analysis missing or out of date) that runs on the snapshot, then the
  // snapshot is sent with its answer. A failed enhance stops here: the card shows the reason
  // (also in the gear sheet), no video is sent.
  async function generate() {
    if (inFlight.current || video.analyzing || video.submitting) return;
    const snap = video.snapshot();
    if (snap.blockers.length) return;
    inFlight.current = true;
    const id = crypto.randomUUID();
    if (!snap.needsGemini) {
      addCard(id, "sending", snap);
      queueVideo(id, snap, snap.analysis, snap.analysisSig, snap.analysisBilled);
      return;
    }
    addCard(id, "enhancing", snap);
    const res = await video.analyze(snap);
    if (!res.ok) {
      inFlight.current = false;
      failCard(id, `prompt enhance failed: ${res.error}`);
      toast({ title: "Prompt enhance failed", detail: "nothing was generated · the reason is in the gear sheet" });
      return;
    }
    // a fresh answer for exactly these inputs: never billed yet
    queueVideo(id, snap, res.analysis, snap.sig, false);
  }

  // ── Studio › Image: one swap (the one-click path, 2026-09-29) ──
  // Generate = the card lands NOW (instant feedback): mode "swap", the row-level "writing prompt"
  // phase (the fast sweep), params.swap from the snapshot (what swapOf reads, the row brings the
  // same), the canvas's colours as its tint. Its id is also the row's: POST /api/swap inserts the
  // row under it within a second, so the Realtime INSERT and the 3 s status poll merge into this
  // card. The POST answers after Gemini wrote the prompt and RunPod took the job (≈ 20–30 s); the
  // tab may close before that — the server carries on. No success toast: the card is the answer.
  // Not paid on the user's key (app spend) and nothing waits on the answer, so several may run;
  // only a double click within 600 ms is folded into one job.
  const lastImageClick = useRef(0);
  /** false = a second click within 600 ms (the same job) */
  function firstClick(): boolean {
    const now = Date.now();
    if (now - lastImageClick.current < 600) return false;
    lastImageClick.current = now;
    return true;
  }
  /** The Image tab's Generate. → the reasons it is blocked ([] = the card was added and sent). */
  function generateImage(): string[] {
    const snap = image.snapshot();
    if (snap.blockers.length) return snap.blockers;
    if (firstClick()) launchSwap(snap);
    return [];
  }

  /** Retry on a failed swap card (IMAGE.md §3: the same prompt, canvas and seed): a NEW card and
   *  row with the failed job's inputs — its written prompt when it has one (no Gemini again),
   *  else its Notes (Gemini writes it) — and the seed that ran (or the one asked for). The bar is
   *  left as it is. The character pictures that ran (params.swap.refAssets) are sent again while
   *  they still exist; a role whose picture is gone (or a row without ids) takes the character's
   *  CURRENT ★ default (the server resolves it).
   *  → false (with a notice) when the job is no swap or its character is gone. */
  function retrySwap(j: Job): boolean {
    const info = swapOf(j);
    if (!info) return false;
    if (!j.characterId) {
      toast({ title: "Can't retry this image", detail: "its character was deleted" });
      return false;
    }
    if (!firstClick()) return false;
    const extras = info.refs.extras ?? [];
    const c = video.characters.find((x) => x.id === j.characterId) ?? null;
    const ran = refAssetsOf(j.params);
    const refAssets: SwapRefAssets = {};
    if (c) {
      for (const role of SWAP_REF_ROLES) {
        const id = ran[role];
        if (id && c.assets[role].some((a) => a.id.toLowerCase() === id)) refAssets[role] = id;
      }
    }
    launchSwap({
      characterId: j.characterId,
      characterName: info.characterName,
      canvasUrl: info.canvasUrl,
      task: info.task,
      outfitId: info.outfitId,
      extraUrls: extras,
      seed: info.seed,
      batch: info.batch,
      steps: info.steps,
      refs: info.refs,
      refAssets,
      refAssetIds: refAssets,
      ...(j.prompt.trim() ? { prompt: j.prompt.trim() } : {}),
    });
    return true;
  }

  /** One swap on its way: the card now, then POST /api/swap (see above). */
  function launchSwap(snap: SwapLaunch) {
    const now = Date.now();
    const id = crypto.randomUUID();
    const job: StudioJob = {
      id,
      dbId: id,
      seed: snap.seed ?? 0,
      prompt: "",
      width: 0,
      height: 0,
      status: "submitting",
      startedAt: now,
      mode: "swap",
      model: "qwen21-bfs",
      characterId: snap.characterId,
      params: {
        swap: {
          canvasUrl: snap.canvasUrl,
          refs: snap.refs,
          // the asset each character slot uses (as the server stores it) — Retry / Reuse read it
          ...(Object.keys(snap.refAssetIds).length ? { refAssets: snap.refAssetIds } : {}),
          seed: snap.seed,
          ...(snap.seed === null ? { seedRandom: true } : {}),
          batch: snap.batch,
          steps: snap.steps,
          ...(snap.outfitId ? { outfitId: snap.outfitId } : {}),
          task: snap.task,
          characterName: snap.characterName,
        },
        // Gemini writes the prompt first (the fast sweep) — unless a written one is sent along
        ...(snap.prompt ? {} : { progress: swapWritingProgress(snap.steps) }),
        creditCost: 0,
      },
      ...(snap.prompt ? { prompt: snap.prompt } : {}),
      stage: "sending",
    };
    setJobs((prev) => [job, ...prev]);
    // the tint: the canvas's own colours — this browser's preview while it has one, else storage
    void imagePalette(snap.canvasPreview || snap.canvasUrl).then((palette) => {
      if (palette) patchCard(id, { palette });
    });
    postSwap(buildSwapBody(id, snap))
      .then((data) => {
        setJobs((prev) =>
          dedupeJobs(
            prev.map((j) =>
              j.id === id
                ? ({
                    ...j,
                    dbId: data.generationId,
                    jobRef: data.jobRef || j.jobRef,
                    seed: data.seed || j.seed,
                    status: j.status === "submitting" ? "queued" : j.status,
                    stage: undefined,
                  } as StudioJob)
                : j,
            ),
          ),
        );
      })
      .catch((e) => {
        const err = e instanceof SwapApiError ? e : new SwapApiError(e instanceof Error ? e.message : String(e), 0);
        // No generationId: nothing was written (a 400 on the inputs, RunPod or the prompt writer
        // not configured, no answer at all) — the card turns into the failed tile (`unsent`, ✕
        // drops it). With one, the row exists under this card's id: a 4xx / 502 failed it (the
        // prompt refused or not written, the submit refused) — this card IS the row's, failed,
        // without `unsent`; a 500 means RunPod took the job but the row could not record it —
        // that job RUNS, so only the stage goes and the row's own events carry on. A card already
        // settled by the row (Realtime, the poll) keeps what the row said.
        setJobs((prev) =>
          prev.map((j) => {
            if (j.id !== id) return j;
            const settled = j.status === "done" || j.status === "error";
            const runs = !!err.generationId && err.status === 500;
            if (settled || runs) return { ...j, stage: undefined } as StudioJob;
            return {
              ...j,
              stage: undefined,
              status: "error",
              error: err.message,
              ...(err.generationId ? {} : { unsent: true }),
            } as StudioJob;
          }),
        );
        if (err.refused) toast({ title: "Prompt enhance refused to write this prompt", detail: err.message });
        else if (err.status === 400) toast({ title: "This image can't be made as it stands", detail: err.message });
        else toast({ title: "The image could not be started", detail: err.message });
      });
  }

  /** "Run again" (and Reuse of a swap row): its inputs back in the Image tab, which opens. The
   *  seed comes back only when it was picked (a rolled one rolls again); `keepSeed` = Retry. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function reuseSwap(row: any, opts: { keepSeed?: boolean } = {}): boolean {
    if (!image.applyReuseSwap(row, opts)) return false;
    setMode("image");
    const info = swapOf({ params: row?.params ?? null });
    toast({
      kind: "ok",
      title: "Image inputs restored",
      detail:
        info && info.seed !== null && (opts.keepSeed || !info.seedRandom)
          ? `seed ${info.seed} · Prompt enhance writes the prompt again on Generate`
          : "a new seed · Prompt enhance writes the prompt again on Generate",
    });
    return true;
  }

  /** "Reuse as canvas": a swap result (the graded image `index`, default the first) becomes the
   *  Image tab's canvas, which opens. `row` = a feed Job or a generations row. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function reuseAsCanvas(row: any, index = 0): boolean {
    const urls = gradedUrlsOf(row);
    const url = urls[index] ?? urls[0];
    if (!url) {
      toast({ title: "Nothing to reuse", detail: "this image has no finished picture yet" });
      return false;
    }
    if (!image.reuseAsCanvas(url)) return false;
    setMode("image");
    return true;
  }

  // ── Studio › Upscale: one upscale (2026-09-30) ──
  // Generate ("Upscale", ⌘⏎) = the card lands NOW: mode "upscale", params.upscale from the snapshot (what
  // upscaleOf reads; the row brings the same), the clip's colours as its tint. Its id rides along as `id`:
  // the route inserts the row under it (row first, then the Atlas submit — PLAN.md "Contract"), so the
  // Realtime INSERT merges into this card; a route that ignores `id` answers the row, and the card takes
  // its id then (dedupeJobs folds the two). Paid on the user's Atlas key: a double click within 600 ms is
  // one job, and the route refuses a second identical submit in flight (the card then fails with its words).
  const lastUpscaleClick = useRef(0);
  /** false = a second click within 600 ms (the same job) */
  function firstUpscaleClick(): boolean {
    const now = Date.now();
    if (now - lastUpscaleClick.current < 600) return false;
    lastUpscaleClick.current = now;
    return true;
  }
  /** The Upscale tab's Generate. → the reasons it is blocked ([] = the card was added and sent). */
  function generateUpscale(): string[] {
    const snap = upscale.snapshot();
    if (snap.blockers.length) return snap.blockers;
    if (firstUpscaleClick()) launchUpscale(snap);
    return [];
  }

  /** One upscale on its way: the card now, then POST /api/upscale. */
  function launchUpscale(snap: UpscaleSnapshot) {
    const id = crypto.randomUUID();
    const job: StudioJob = {
      id,
      dbId: id,
      seed: 0,
      prompt: "",
      width: snap.width ?? 0,
      height: snap.height ?? 0,
      status: "submitting",
      startedAt: Date.now(),
      mode: "upscale",
      model: UPSCALE_MODEL,
      characterId: snap.characterId,
      params: {
        upscale: {
          engine: "byteplus",
          toolVersion: "standard",
          resolution: snap.resolution,
          fps: UPSCALE_FPS,
          bitrate: "high",
          scene: "common",
          sourceId: snap.sourceId,
          sourceUrl: snap.url,
          sourceSeconds: snap.seconds,
          usdPerSecond: UPSCALE_USD_PER_SECOND,
        },
      },
      stage: "sending",
    };
    setJobs((prev) => [job, ...prev]);
    // the tint: the clip's own colours — this browser's preview while it has one, else our storage
    void clipPalette(snap.preview || snap.url).then((palette) => {
      if (palette) patchCard(id, { palette });
    });
    postUpscale({ id, resolution: snap.resolution, ...(snap.sourceId ? { sourceId: snap.sourceId } : { url: snap.url }) })
      .then((data) => {
        setJobs((prev) =>
          dedupeJobs(
            prev.map((j) =>
              j.id === id
                ? ({
                    ...j,
                    dbId: data.generationId,
                    jobRef: data.jobRef || j.jobRef,
                    status: j.status === "submitting" ? "queued" : j.status,
                    stage: undefined,
                  } as StudioJob)
                : j,
            ),
          ),
        );
        toast({ kind: "ok", title: `Upscale sent to BytePlus · ${snap.resolution}`, detail: "it keeps running if you close the page" });
        creditsChanged();
      })
      .catch((e) => {
        const err = e instanceof UpscaleApiError ? e : new UpscaleApiError(e instanceof Error ? e.message : String(e), 0);
        // Before the row was heard (the card still "submitting") nothing is known to exist: the failed tile
        // with the reason, `unsent` (✕ drops it) — a 502 (the route failed the row it had written under this
        // card's id) keeps the row's card without `unsent`. Once the row merged in (Realtime), the row
        // speaks: a 4xx / 502 shows the failure now; any other error (a 500 after the submit) only drops the
        // stage and the row's own events carry on. A 409 (the same upscale in flight, the id taken, a later
        // identical click whose row the claim removed) never leaves a row: always `unsent`. A card the row
        // already settled keeps what the row said.
        setJobs((prev) =>
          prev.map((j) => {
            if (j.id !== id) return j;
            const settled = j.status === "done" || j.status === "error";
            const heard = j.status !== "submitting";
            const fails = !settled && (!heard || err.status === 502 || (err.status >= 400 && err.status < 500));
            return {
              ...j,
              stage: undefined,
              ...(fails
                ? { status: "error", error: err.message, ...((!heard && err.status !== 502) || err.status === 409 ? { unsent: true } : {}) }
                : {}),
            } as StudioJob;
          }),
        );
        if (err.status === 428) {
          video.setKeyMeta({ set: false, last4: null });
          video.openKeyPanel();
          toast({ title: "Save your Atlas key first", detail: "open the Account menu · Atlas key" });
        } else if (err.status === 400 || err.status === 409) {
          toast({ title: "This clip can't be upscaled as it stands", detail: err.message });
        } else {
          toast({ title: "The upscale could not be started", detail: err.message });
        }
      });
  }

  /** The lightbox's "Upscale" on a finished video (a Wan video, an old one, an upscale): that video in the
   *  Upscale tab, which opens. `title` = the lightbox's name for it. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function upscaleRow(row: any, title?: string): boolean {
    if (!upscale.loadRow(row, title)) return false;
    setMode("upscale");
    return true;
  }

  /** "Run again" (and Reuse of an upscale row): its source and resolution back in the Upscale tab. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function reuseUpscale(row: any): boolean {
    if (!upscale.applyReuse(row)) return false;
    setMode("upscale");
    const u = upscaleOf({ mode: row?.mode ?? null, params: row?.params ?? null });
    toast({ kind: "ok", title: "Upscale inputs restored", detail: `${u?.resolution ?? "720p"} · the same clip · Upscale sends it again` });
    return true;
  }

  /** ✕ on a card that never reached the server (no row to clear). */
  const dismissCard = (id: string) => setJobs((prev) => prev.filter((j) => j.id !== id || !isUnsent(j)));
  /** "Clear failed": the route clears the failed rows; the unsent cards (no row) go with them. */
  async function clearFailed(): Promise<number> {
    const local = jobs.filter((j) => j.status === "error" && isUnsent(j)).length;
    const n = await feed.clearFailed();
    if (local) setJobs((prev) => prev.filter((j) => !(j.status === "error" && isUnsent(j))));
    return n + local;
  }

  // ── reuse ──
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function applyReuse(row: any) {
    const p = (row.params ?? {}) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

    // A swap row (Studio › Image, 2026-09-29): "Run again" — its inputs in the Image tab.
    if (row.mode === "swap" || (p.swap && typeof p.swap === "object")) {
      reuseSwap(row);
      return;
    }

    // A carousel slide (Studio › Carousel, 2026-10-04): "Make again" — its photo, character, face and plan.
    if (isCarouselJob(row)) {
      carousel.makeAgain(row);
      return;
    }

    // An upscale row (Studio › Upscale, 2026-09-30): "Run again" — its source + resolution in the Upscale tab.
    if (row.mode === "upscale" || (p.upscale && typeof p.upscale === "object")) {
      reuseUpscale(row);
      return;
    }

    // A Wan 3.0 row restores its whole job — Gemini's outputs included, so the
    // same inputs compose the same prompt — and the character Subject 1 came
    // from (the row's character_id). SKY is gone (2026-09-24): an old SKY row's
    // driving clip + reference picture become the clip + Subject 1's face.
    if (row.mode === "video") {
      if (p.wan) {
        video.loadJob(p.job, p.settings, p.analysis, row);
        toast({
          kind: "ok",
          title: "Wan 3.0 inputs restored",
          detail:
            p.seed != null
              ? `seed ${p.seed} · the same inputs compose the same prompt`
              : "the same inputs compose the same prompt · the seed was random",
        });
      } else if (p.videoUrl || p.imageUrl) {
        video.loadSky(p.videoUrl, p.imageUrl);
        const missing = [!p.videoUrl && "the clip", !p.imageUrl && "a face picture"].filter(Boolean);
        toast({
          title: "SKY was removed — inputs loaded into the Wan 3.0 flow",
          detail: missing.length
            ? `add ${missing.join(" and ")}; the reference picture is Subject 1's face`
            : "the driving clip is the clip and the reference picture is Subject 1's face — check the rest, then Generate",
        });
      } else {
        toast({ title: "Nothing to reuse", detail: "this video predates input storage" });
      }
      return;
    }

    // Image and faceswap rows: the image pipeline was removed (2026-09-26). Every Reuse
    // affordance on them is gone or disabled; this catches a stale ?reuse= link.
    toast({ title: "Images were removed on 2026-09-26", detail: "this row stays viewable in History, but can't be reused" });
  }

  async function reuseById(id: string) {
    const supabase = createClient();
    const { data: row } = await supabase.from("generations").select("*").eq("id", id).maybeSingle();
    if (!row) {
      toast({ title: "Couldn't load that generation" });
      return;
    }
    applyReuse(row);
  }

  // ?reuse= param (the Notes hand-off from Describe is useWanVideo's).
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("reuse");
    if (id && /^[0-9a-f-]{36}$/i.test(id)) {
      queueMicrotask(() => reuseById(id));
      window.history.replaceState({}, "", window.location.pathname);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    // feed
    jobs,
    // "Clear failed" (phase-ah, 2026-09-26): dismiss every failed row (and every unsent card);
    // resolves to the count
    clearFailed,
    // ✕ on an unsent failed card (instant feedback, 2026-09-26)
    dismissCard,
    // the credit unit (old non-Wan rows in the lightbox)
    cost,
    // the Video tab (Wan 3.0)
    video,
    // the bar's tab (Video | Image | Upscale | Carousel), the Image tab (the one-click swap), the Upscale tab, the
    // Carousel tab (its form, Generate, Retry slide, Make again)
    mode,
    setMode,
    image,
    upscale,
    carousel,
    // Generate + Reuse
    generate,
    generateImage,
    retrySwap,
    reuseById,
    reuseSwap,
    reuseAsCanvas,
    generateUpscale,
    upscaleRow,
    reuseUpscale,
    // ui
    videoFilter,
    setVideoFilter,
    lightboxId,
    setLightboxId,
  };
}
