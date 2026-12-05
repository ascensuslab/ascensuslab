"use client";
// The Retouch (fx) host of the lightbox's quick video retouch (LE2, 2026-12-05) — the CRM editor's fx-host.ts, cut to
// what one video in the lightbox needs (spec docs/video-fx §12.5 in the CRM):
//   - the FULL engine (fx/full.ts: WebGL2 render, MediaPipe analysis, live masks, Worker), loaded on the first retouch
//     and UNIQUE in the tab; its main-thread segmentation fallback is segmentation.ts's segmenter;
//   - analyses: on this device only (`remote: null`, the engine's IndexedDB cache) — the Lab has no shared analysis
//     store; the cache scope is fixed, so reopening the same video finds its analysis at once;
//   - LUTs: none are set here (the Color tab is the CRM's); `fetchLut` reads the IndexedDB copy if a clip carries one;
//   - the whole file of the video: the hook's in-memory copy (`mediaBlob`).
// `releaseEditorFxEngine()` frees the engine (WebGL context, Worker, models) and the segmenter when the retouch closes.
import { fxIdentity } from "@/lib/videoEditor/fx-keys";
import { fxReleaseEngine, type FxHost } from "@/lib/videoEditor/v2/fx-bridge";
import type { FxEngine } from "@/lib/videoEditor/v2/fx/types";
import { idbLutGet } from "@/lib/videoEditor/v2/fx/cache/store";
import type { Project } from "@/lib/videoEditor/v2/model";
import { loadSegmenter, releaseSegmenter } from "@/lib/videoEditor/v2/segmentation";

let engineP: Promise<FxEngine> | null = null;

const coarse = (): boolean => {
  try { return typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches; } catch { return false; }
};

/** The engine's log in the console: localStorage["edits:fx-debug"] = "1" (QA). */
function debugLog(): ((event: string, data?: Record<string, unknown>) => void) | undefined {
  try {
    if (typeof localStorage === "undefined" || localStorage.getItem("edits:fx-debug") !== "1") return undefined;
  } catch {
    return undefined;
  }
  return (event, data) => console.debug(`[fx] ${event}`, data ?? "");
}

/** The tab's full engine (made once, shared by the preview and the export). */
export function editorFxEngine(): Promise<FxEngine> {
  engineP ??= import("@/lib/videoEditor/v2/fx/full")
    .then((m) => m.createFullFxEngine({ touch: coarse(), segmenter: (opt) => loadSegmenter(opt) as never, log: debugLog() }))
    .catch((e: unknown) => { engineP = null; throw e; });
  return engineP;
}

/** The retouch closed: the session, the engine and the segmenter are freed (the next retouch loads new ones). */
export function releaseEditorFxEngine(): void {
  engineP = null;
  fxReleaseEngine();
  releaseSegmenter();
}

async function fetchLut(id: string): Promise<Uint8Array | null> {
  return (await idbLutGet(id).catch(() => null)) ?? null;
}

/** One cache scope for every lightbox retouch: an analysis made once is found again for the same video. */
export const RETOUCH_SCOPE = "lab-lightbox-retouch";

export interface RetouchFxHostOptions {
  /** the project shown (the session syncs with it) */
  project: () => Project;
  /** the whole file of a media (the hook's copy) */
  mediaBlob: (mediaId: string) => Promise<Blob>;
  redraw: () => void;
  isPlaying: () => boolean;
}

export function retouchFxHost(o: RetouchFxHostOptions): FxHost {
  return {
    createEngine: editorFxEngine,
    identity: fxIdentity,
    remote: null,
    mediaBlob: o.mediaBlob,
    fetchLut,
    redraw: o.redraw,
    isPlaying: o.isPlaying,
    touch: coarse(),
    readOnly: false,
    cacheScope: RETOUCH_SCOPE,
    currentProject: () => o.project(),
  };
}
