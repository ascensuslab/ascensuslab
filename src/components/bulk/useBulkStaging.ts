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

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useCredits } from "@/lib/useCredits";
import { parallel } from "@/lib/parallel";
import { uploadFile } from "@/lib/uploadClient";
import { BULK_DEFAULT_DENOISE, normalizeBulkDenoise } from "@/lib/bulk-defaults";
import { RATIOS, computeDims } from "@/lib/dims";
import { fetchTemplates, type Template } from "@/lib/templates";
import { takeBulkSeed, MAX_PAIRS, type BulkSeed } from "@/lib/bulk-handoff";
import { captureFrame, fmtTime } from "@/components/VideoScrubber";
import { toast } from "@/components/ui/feedback";
import { VIDEO_PRESETS } from "@/lib/video-presets";
import { SKY_MAX_SECONDS } from "@/lib/video-submit";
import { DEFAULT_VIDEO_COST } from "@/lib/credits";

export const MAX_ITEMS = 500;
export const MAX_VIDEOS = 50;
export const MAX_REPEATS = 6; // server cap — the mock's 1–8 was corrected
export { MAX_PAIRS }; // one copy, lives in bulk-handoff (producers import it too)

export type StagedSource =
  | { id: string; kind: "file"; file: File; preview: string; width: number; height: number }
  | { id: string; kind: "url"; url: string; width: number; height: number };

// ── Videos mode (Phase Z6): video+image PAIRS, per-pair output settings ─────
export type PairVideo = {
  file?: File; // absent for remote (R2) videos seeded from MotionBoard/reuse
  url: string; // object URL (local) or https R2 url
  name: string;
  duration: number; // seconds; 0 = unknown (metadata pending or undecodable)
  width: number; // source dims, informational; -1 = metadata loading (remote)
  height: number;
  remote?: boolean;
};
export type PairImage = {
  file?: File;
  url: string;
  name: string;
  width: number;
  height: number;
  remote?: boolean;
};
export type StagedPair = {
  id: string;
  video: PairVideo | null;
  image: PairImage | null;
  presetIdx: number; // index into VIDEO_PRESETS — per pair (bundles carry over)
  fps: 20 | 30; // per pair
  maxSecondsOverride?: number; // seeded pairs only; otherwise derived from duration
  prompt?: string; // per pair, like resolution — blank/absent = the graph's empty default
};

/** Effective per-pair maxSeconds: trimmed-clip duration wins, capped by the
 *  batch-global "Cap seconds", clamped 1–20. Unknown duration → the cap. */
export function effMaxSeconds(p: StagedPair, cap: number): number {
  const dur =
    p.maxSecondsOverride ?? (p.video && p.video.duration > 0 ? p.video.duration : cap);
  return Math.min(SKY_MAX_SECONDS, Math.max(1, Math.ceil(Math.min(dur, cap))));
}

export type BulkInspTab = "compose" | "engine" | "carousel";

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

export function useBulkStagingStore() {
  const { credits, cost } = useCredits();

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
  // batch) · "pairs" = Videos mode: one SKY video per video+image pair.
  const [srcMode, setSrcMode] = useState<"images" | "frames" | "pairs">("images");
  const [videos, setVideos] = useState<StagedVideo[]>([]);
  const videosRef = useRef(videos);
  const [pairs, setPairs] = useState<StagedPair[]>([]);
  const pairsRef = useRef(pairs);
  // Frames provenance inherited from a REUSED batch. A reuse re-stages a frames
  // batch as plain image sources (the videos were never part of the batch
  // record), so the live map below can't be rebuilt — without this the rerun
  // silently loses its video inputs on the board. Keyed by source url, so it
  // stays valid across the frames→images mode change. Ref, not state: nothing
  // renders it and the submit closure must see the current value.
  const seededOriginsRef = useRef<Record<string, string> | null>(null);
  // Videos-mode batch-global settings: WAN LoRA (bulk-only, per Daniel) +
  // cap-seconds + the defaults NEW pairs are created with.
  const [vp, setVpState] = useState({
    wanUrl: "",
    wanStrength: 1,
    poseStrength: 1,
    poseEnd: 1,
    capSeconds: SKY_MAX_SECONDS,
    defPresetIdx: 1, // 704×1280
    defFps: 30 as 20 | 30,
  });
  const setVp = (patch: Partial<typeof vp>) => setVpState((prev) => ({ ...prev, ...patch }));
  const [videoCost, setVideoCost] = useState(DEFAULT_VIDEO_COST);
  // Latest lists, readable from run()'s async flow without stale closures.
  useEffect(() => {
    stagedRef.current = staged;
    videosRef.current = videos;
    pairsRef.current = pairs;
  }, [staged, videos, pairs]);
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

  const [phase, setPhase] = useState<"idle" | "uploading" | "creating">("idle");
  const [uploadedCount, setUploadedCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [grokReady, setGrokReady] = useState<boolean | null>(null);
  const [filter, setFilter] = useState<BulkFilter>("all");
  // Which inspector tab is showing — lives here (not in BulkInspector) so the
  // SIBLING footer can swap its CTA for the Carousel tab's.
  const [inspTab, setInspTab] = useState<BulkInspTab>("compose");

  // Set once Run succeeds — the same grid switches to live engine states.
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null);
  // R2 url → local object URL, so the running grid keeps serving the previews
  // it already has instead of re-fetching 500 sources from R2.
  const [previewByUrl, setPreviewByUrl] = useState<Record<string, string>>({});

  // Apply a batch seed (reuse-in-bulk hand-off OR the drawer's reuse chip):
  // resets to a clean staging state with url-backed sources + frozen params.
  function applySeed(seed: BulkSeed, tplList?: Template[]) {
    const list = tplList ?? templates;
    seededOriginsRef.current =
      seed.frameOrigins && Object.keys(seed.frameOrigins).length > 0 ? seed.frameOrigins : null;
    setActiveBatchId(null);
    setPreviewByUrl({});
    setError(null);
    setPhase("idle");
    setSrcMode("images");
    setFilter("all");
    // Reset the video batch-globals like features/ov below — stale WAN LoRA or
    // cap-seconds must never silently ride into a re-staged batch (review
    // finding: a no-LoRA reuse inherited whatever LoRA was typed earlier).
    // seed.videoParams overlays AFTER this reset.
    setVpState((prev) => ({
      ...prev, // def* defaults are harmless to keep — they only affect new pairs
      wanUrl: "",
      wanStrength: 1,
      poseStrength: 1,
      poseEnd: 1,
      capSeconds: SKY_MAX_SECONDS,
    }));
    if (seed.templateId && list.some((t) => t.id === seed.templateId)) {
      setSelectedTemplateId(seed.templateId);
    } else if (seed.templateId) {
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
    // Video PAIRS (MotionBoard bundles / video-batch reuse) → Videos mode.
    // Each pair arrives with its OWN width/height/fps (per-pair settings);
    // maxSeconds becomes an override so the defaults group never clobbers it.
    const seedPairs = seed.pairs ?? [];
    if (seedPairs.length > 0) {
      setSrcMode("pairs");
      const seeded: StagedPair[] = seedPairs.slice(0, MAX_PAIRS).map((sp) => {
        const pi = VIDEO_PRESETS.findIndex((r) => r.w === sp.width && r.h === sp.height);
        return {
          id: crypto.randomUUID(),
          video: {
            url: sp.videoUrl,
            name: sp.name ?? sp.videoUrl.split("/").pop() ?? "video",
            duration: 0,
            width: -1,
            height: 0,
            remote: true,
          },
          image: {
            url: sp.imageUrl,
            name: sp.imageUrl.split("/").pop() ?? "image",
            width: 0,
            height: 0,
            remote: true,
          },
          presetIdx: pi >= 0 ? pi : 1,
          fps: (sp.fps === 20 ? 20 : 30) as 20 | 30,
          ...(sp.maxSeconds != null ? { maxSecondsOverride: sp.maxSeconds } : {}),
          ...(sp.prompt ? { prompt: sp.prompt } : {}),
        };
      });
      pairsRef.current = seeded; // sync mirror — in-flight setPair* must see it
      setPairs((prev) => {
        for (const p of prev) {
          revokePairSide(p.video);
          revokePairSide(p.image);
        }
        return seeded;
      });
    }
    if (seed.videoParams) {
      setVpState((prev) => ({
        ...prev,
        ...(seed.videoParams!.wanLoraUrl != null ? { wanUrl: seed.videoParams!.wanLoraUrl } : {}),
        ...(seed.videoParams!.wanLoraStrength != null
          ? { wanStrength: seed.videoParams!.wanLoraStrength }
          : {}),
        ...(seed.videoParams!.capSeconds != null
          ? { capSeconds: seed.videoParams!.capSeconds }
          : {}),
        ...(seed.videoParams!.poseStrength != null
          ? { poseStrength: seed.videoParams!.poseStrength }
          : {}),
        ...(seed.videoParams!.poseEnd != null ? { poseEnd: seed.videoParams!.poseEnd } : {}),
      }));
    }
  }

  /** FrameCard reports its player's metadata (remote-seeded videos). */
  function patchVideoMeta(id: string, dur: number, w: number, h: number) {
    setVideos((prev) =>
      prev.map((v) => (v.id === id ? { ...v, duration: dur, width: w, height: h } : v)),
    );
  }

  // Mount: templates, grok probe, and the reuse-in-bulk seed (if one waits).
  useEffect(() => {
    let on = true;
    (async () => {
      try {
        const { templates: list, migrationPending: mig } = await fetchTemplates();
        if (!on) return;
        setTemplates(list);
        setMigrationPending(mig);
        const seed = takeBulkSeed();
        if (seed) {
          applySeed(seed, list);
          const n =
            seed.sources.length + (seed.videoSources?.length ?? 0) + (seed.pairs?.length ?? 0);
          if (n > 0) {
            toast({
              kind: "ok",
              title: "Batch inputs loaded",
              detail: seed.pairs?.length
                ? `${Math.min(seed.pairs.length, MAX_PAIRS)} video pair${Math.min(seed.pairs.length, MAX_PAIRS) === 1 ? "" : "s"} staged with their own settings${seed.pairs.length > MAX_PAIRS ? ` (${seed.pairs.length - MAX_PAIRS} over the ${MAX_PAIRS}-pair cap dropped)` : ""}`
                : seed.videoSources?.length
                  ? `${seed.videoSources.length} video${seed.videoSources.length === 1 ? "" : "s"} staged — scrub each to the frame you want`
                  : `${seed.sources.length} source${seed.sources.length === 1 ? "" : "s"} + params restored`,
            });
          }
        }
      } catch {
        // header still renders; the empty state explains itself
      }
    })();
    fetch("/api/bulk/caption", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (on) setGrokReady(Boolean(d.keySet));
      })
      .catch(() => {
        if (on) setGrokReady(false);
      });
    // Videos mode bills at the tunable video cost — fetch it once (the
    // compile-time default covers the gap and any fetch failure).
    fetch("/api/video", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (on && Number.isFinite(d?.cost) && d.cost > 0) setVideoCost(d.cost);
      })
      .catch(() => {});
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
      for (const p of pairsRef.current) {
        if (p.video?.file) URL.revokeObjectURL(p.video.url);
        if (p.image?.file) URL.revokeObjectURL(p.image.url);
      }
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
    // No staging while a batch is live OR mid-run: runPairs/run snapshot their
    // lists at call time, so a drop during "uploading"/"creating" would render
    // a row that silently never joins the created batch.
    if (activeBatchId || phase !== "idle") return;
    if (srcMode === "pairs") {
      await addPairFiles(list);
      return;
    }
    if (srcMode === "frames") {
      const files = [...list].filter((f) => f.type.startsWith("video/"));
      const room = MAX_VIDEOS - videosRef.current.length;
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

  // ── pairs ops (Videos mode) ──────────────────────────────────────────────
  function revokePairSide(s: PairVideo | PairImage | null) {
    if (s?.file) URL.revokeObjectURL(s.url);
  }
  function addPair() {
    if (pairsRef.current.length >= MAX_PAIRS) return;
    const fresh: StagedPair = {
      id: crypto.randomUUID(),
      video: null,
      image: null,
      presetIdx: vp.defPresetIdx,
      fps: vp.defFps,
    };
    pairsRef.current = [...pairsRef.current, fresh];
    setPairs((prev) => (prev.length >= MAX_PAIRS ? prev : [...prev, fresh]));
  }
  function removePair(id: string) {
    pairsRef.current = pairsRef.current.filter((p) => p.id !== id);
    setPairs((prev) => {
      const gone = prev.find((p) => p.id === id);
      if (gone) {
        revokePairSide(gone.video);
        revokePairSide(gone.image);
      }
      return prev.filter((p) => p.id !== id);
    });
  }
  async function setPairVideo(id: string, src: File | string) {
    let side: PairVideo;
    if (typeof src === "string") {
      side = {
        url: src,
        name: src.split("/").pop() ?? "video",
        duration: 0,
        width: -1,
        height: 0,
        remote: true,
      };
    } else {
      const m = await measureVideo(src);
      side = { file: src, url: m.url, name: src.name, duration: m.dur, width: m.w, height: m.h };
    }
    // The pair vanished (clear/remove/seed) while metadata was loading — the
    // fresh object URL would otherwise pin the blob for the tab's lifetime.
    // pairsRef is patched SYNCHRONOUSLY by every pair op, so it's authoritative
    // here (the committed-state effect only reconciles it).
    if (!pairsRef.current.some((p) => p.id === id)) {
      if (side.file) URL.revokeObjectURL(side.url);
      return;
    }
    // A new clip invalidates a seeded maxSecondsOverride — it belonged to the
    // OLD clip's duration; effMaxSeconds re-derives from the new one.
    setPairs((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        revokePairSide(p.video);
        return { ...p, video: side, maxSecondsOverride: undefined };
      }),
    );
    pairsRef.current = pairsRef.current.map((p) =>
      p.id === id ? { ...p, video: side, maxSecondsOverride: undefined } : p,
    );
  }
  async function setPairImage(id: string, src: File | string) {
    let side: PairImage;
    if (typeof src === "string") {
      side = { url: src, name: src.split("/").pop() ?? "image", width: 0, height: 0, remote: true };
    } else {
      const m = await measure(src);
      side = { file: src, url: m.url, name: src.name, width: m.w, height: m.h };
    }
    if (!pairsRef.current.some((p) => p.id === id)) {
      if (side.file) URL.revokeObjectURL(side.url);
      return;
    }
    setPairs((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        revokePairSide(p.image);
        return { ...p, image: side };
      }),
    );
    pairsRef.current = pairsRef.current.map((p) => (p.id === id ? { ...p, image: side } : p));
  }
  function setPairPreset(id: string, presetIdx: number) {
    setPairs((prev) => prev.map((p) => (p.id === id ? { ...p, presetIdx } : p)));
  }
  function setPairFps(id: string, fps: 20 | 30) {
    setPairs((prev) => prev.map((p) => (p.id === id ? { ...p, fps } : p)));
  }
  function setPairPrompt(id: string, prompt: string) {
    setPairs((prev) => prev.map((p) => (p.id === id ? { ...p, prompt } : p)));
  }
  /** the inspector's "Apply to all pairs" escape hatch */
  function applyDefaultsToAllPairs() {
    setPairs((prev) => prev.map((p) => ({ ...p, presetIdx: vp.defPresetIdx, fps: vp.defFps })));
  }
  /** PairList's video element reports metadata for remote-seeded pairs. */
  function patchPairVideoMeta(id: string, dur: number, w: number, h: number) {
    setPairs((prev) =>
      prev.map((p) =>
        p.id === id && p.video ? { ...p, video: { ...p.video, duration: dur, width: w, height: h } } : p,
      ),
    );
  }
  /** Route dropped files: videos fill the first pair missing a video (else a
   *  new pair), images likewise — so dropping 5 clips + 5 refs pairs them up.
   *  Serialized through a queue (rapid double-drops must not plan against the
   *  same open slots), planned synchronously against the pairsRef mirror,
   *  then applied. Files that can't fit (MAX_PAIRS) are counted + toasted —
   *  never silently dropped, and never block later files that DO fit. */
  const pairAddQueue = useRef<Promise<void>>(Promise.resolve());
  function addPairFiles(list: FileList | File[]) {
    const files = [...list];
    const run = async () => {
      const work = pairsRef.current.map((p) => ({ id: p.id, hasV: !!p.video, hasI: !!p.image }));
      const fresh: StagedPair[] = [];
      const slots: { pairId: string; kind: "video" | "image"; file: File }[] = [];
      let skipped = 0;
      for (const f of files) {
        const isVideo = f.type.startsWith("video/");
        if (!isVideo && !f.type.startsWith("image/")) continue;
        let t = work.find((w) => (isVideo ? !w.hasV : !w.hasI));
        if (!t) {
          if (work.length >= MAX_PAIRS) {
            skipped++; // an image may still fit an OPEN slot later — keep going
            continue;
          }
          const np: StagedPair = {
            id: crypto.randomUUID(),
            video: null,
            image: null,
            presetIdx: vp.defPresetIdx,
            fps: vp.defFps,
          };
          fresh.push(np);
          t = { id: np.id, hasV: false, hasI: false };
          work.push(t);
        }
        if (isVideo) t.hasV = true;
        else t.hasI = true;
        slots.push({ pairId: t.id, kind: isVideo ? "video" : "image", file: f });
      }
      if (fresh.length) {
        pairsRef.current = [...pairsRef.current, ...fresh];
        setPairs((prev) => [...prev, ...fresh]);
      }
      for (const s of slots) {
        if (s.kind === "video") await setPairVideo(s.pairId, s.file);
        else await setPairImage(s.pairId, s.file);
      }
      if (skipped > 0) {
        toast({
          title: `${skipped} file${skipped === 1 ? "" : "s"} skipped`,
          detail: `the batch is full — ${MAX_PAIRS} pairs max`,
        });
      }
    };
    pairAddQueue.current = pairAddQueue.current.then(run, run);
    return pairAddQueue.current;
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
    pairsRef.current = [];
    setPairs((prev) => {
      for (const p of prev) {
        revokePairSide(p.video);
        revokePairSide(p.image);
      }
      return [];
    });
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

  const sourceCount =
    srcMode === "frames" ? videos.length : srcMode === "pairs" ? pairs.length : staged.length;
  const undecodable = srcMode === "frames" && videos.some((v) => v.width === 0);
  // Pairs missing either side block the run (SKY needs both); browser-side
  // decodability does NOT (SKY decodes server-side, unlike frame capture).
  const incompletePairs = srcMode === "pairs" ? pairs.filter((p) => !p.video || !p.image).length : 0;
  const totalCost =
    srcMode === "pairs" ? pairs.length * videoCost : sourceCount * repeats * cost;
  const fixedDims = computeDims(mp, RATIOS[ratioIdx], portrait);
  const balance = credits ?? 0;
  const insufficient = credits != null && totalCost > balance;
  const ready =
    phase === "idle" &&
    !activeBatchId &&
    sourceCount > 0 &&
    !insufficient &&
    (srcMode === "pairs"
      ? incompletePairs === 0 // no template/Grok/decodability requirements
      : !undecodable && !!selectedTemplateId && grokReady !== false);

  // Videos mode run: upload any local files (both pair sides), then create the
  // video batch — per-pair output settings ride on each pair. All-or-nothing
  // like the image path: an upload failure aborts before anything is created.
  async function runPairs() {
    const cur = pairsRef.current;
    type UpTask = { file: File; pairId: string; side: "video" | "image" };
    const tasks: UpTask[] = [];
    for (const p of cur) {
      if (p.video?.file) tasks.push({ file: p.video.file, pairId: p.id, side: "video" });
      if (p.image?.file) tasks.push({ file: p.image.file, pairId: p.id, side: "image" });
    }
    const urls = new Map<string, string>(); // `${pairId}:${side}` → R2 url
    const failures: string[] = [];
    await parallel(tasks, 4, async (t) => {
      try {
        urls.set(`${t.pairId}:${t.side}`, await uploadFile(t.file));
        setUploadedCount((c) => c + 1);
      } catch (e) {
        failures.push(`${t.file.name}: ${e instanceof Error ? e.message : e}`);
      }
    });
    if (failures.length > 0) {
      setPhase("idle");
      setError(
        `${failures.length} upload${failures.length === 1 ? "" : "s"} failed — nothing was started, no credits spent. First error: ${failures[0]}`,
      );
      return;
    }

    setPhase("creating");
    try {
      const bodyPairs = cur.map((p) => {
        const preset = VIDEO_PRESETS[p.presetIdx] ?? VIDEO_PRESETS[1];
        return {
          videoUrl: urls.get(`${p.id}:video`) ?? p.video!.url,
          imageUrl: urls.get(`${p.id}:image`) ?? p.image!.url,
          width: preset.w,
          height: preset.h,
          fps: p.fps,
          maxSeconds: effMaxSeconds(p, vp.capSeconds),
          ...(p.prompt?.trim() ? { prompt: p.prompt.trim() } : {}),
        };
      });
      const res = await fetch("/api/bulk/batch-video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(vp.wanUrl.trim()
            ? { wanLoraUrl: vp.wanUrl.trim(), wanLoraStrength: vp.wanStrength }
            : {}),
          ...(vp.poseStrength !== 1 ? { poseStrength: vp.poseStrength } : {}),
          ...(vp.poseEnd !== 1 ? { poseEnd: vp.poseEnd } : {}),
          pairs: bodyPairs,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "video batch create failed");
      // The running grid reuses local previews: video R2 url → object URL.
      const map: Record<string, string> = {};
      cur.forEach((p) => {
        const u = urls.get(`${p.id}:video`);
        if (u && p.video?.file) map[u] = p.video.url;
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

  async function run() {
    if (!ready) return;
    if (srcMode === "pairs") {
      setError(null);
      setPhase("uploading");
      setUploadedCount(0);
      await runPairs();
      return;
    }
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
    // pairs (Videos mode)
    pairs,
    addPair,
    removePair,
    setPairVideo,
    setPairImage,
    setPairPreset,
    setPairFps,
    setPairPrompt,
    applyDefaultsToAllPairs,
    patchPairVideoMeta,
    vp,
    setVp,
    videoCost,
    incompletePairs,
    // run state
    phase,
    uploadedCount,
    error,
    grokReady,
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
