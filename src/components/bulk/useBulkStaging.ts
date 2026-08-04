"use client";

// The Bulk staging store (BulkCtx): sources, template, size, run knobs,
// per-batch overrides, and the run() flow — legacy BulkWorkspace logic moved
// verbatim where it was proven (upload loop, video-frame capture, cost gate),
// extended with url-backed sources (pinboard import / reuse-in-bulk: already
// on R2, never re-uploaded) and Phase V overrides.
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
import { BULK_DEFAULT_DENOISE, normalizeBulkDenoise } from "@/lib/bulk-defaults";
import { RATIOS, computeDims } from "@/lib/dims";
import { fetchTemplates, type Template } from "@/lib/templates";
import { takeBulkSeed, type BulkSeed } from "@/lib/bulk-handoff";
import { captureFrame, fmtTime } from "@/components/VideoScrubber";
import { toast } from "@/components/ui/feedback";

export const MAX_ITEMS = 500;
export const MAX_VIDEOS = 50;
export const MAX_REPEATS = 6; // server cap — the mock's 1–8 was corrected

export type StagedSource =
  | { id: string; kind: "file"; file: File; preview: string; width: number; height: number }
  | { id: string; kind: "url"; url: string; width: number; height: number };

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

function measureUrl(url: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => resolve({ w: 0, h: 0 });
    img.src = url;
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
  const [srcMode, setSrcMode] = useState<"images" | "videos">("images");
  const [videos, setVideos] = useState<StagedVideo[]>([]);
  const videosRef = useRef(videos);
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

  const [phase, setPhase] = useState<"idle" | "uploading" | "creating">("idle");
  const [uploadedCount, setUploadedCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [grokReady, setGrokReady] = useState<boolean | null>(null);
  const [filter, setFilter] = useState<BulkFilter>("all");

  // Set once Run succeeds — the same grid switches to live engine states.
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null);
  // R2 url → local object URL, so the running grid keeps serving the previews
  // it already has instead of re-fetching 500 sources from R2.
  const [previewByUrl, setPreviewByUrl] = useState<Record<string, string>>({});

  // Apply a batch seed (reuse-in-bulk hand-off OR the drawer's reuse chip):
  // resets to a clean staging state with url-backed sources + frozen params.
  function applySeed(seed: BulkSeed, tplList?: Template[]) {
    const list = tplList ?? templates;
    setActiveBatchId(null);
    setPreviewByUrl({});
    setError(null);
    setPhase("idle");
    setSrcMode("images");
    setFilter("all");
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
    // Remote videos (Imports "Use in Bulk") → video-frames mode. Staged
    // synchronously with width -1 = "metadata loading"; each FrameCard's own
    // player reports real duration/dims via patchVideoMeta (a detached async
    // probe here gets eaten by the strict-mode double-mount).
    const vids = seed.videoSources ?? [];
    if (vids.length > 0) {
      setSrcMode("videos");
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
    if (activeBatchId) return;
    if (srcMode === "videos") {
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

  async function importFromPinboard() {
    if (activeBatchId) return;
    try {
      const res = await fetch("/api/pinboard", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "pinboard load failed");
      const pins: { url: string; kind: string }[] = data.pins ?? [];
      const have = new Set(
        stagedRef.current.map((s) => (s.kind === "url" ? s.url : "")).filter(Boolean),
      );
      const images = pins.filter((p) => p.kind === "image" && !have.has(p.url));
      const room = MAX_ITEMS - stagedRef.current.length;
      const takes = images.slice(0, Math.max(0, room));
      if (takes.length === 0) {
        toast({ title: "Nothing to import", detail: "no new image pins on the pinboard" });
        return;
      }
      const dims = await Promise.all(takes.map((p) => measureUrl(p.url)));
      setStaged((prev) => [
        ...prev,
        ...takes.map(
          (p, i): StagedSource => ({
            id: crypto.randomUUID(),
            kind: "url",
            url: p.url,
            width: dims[i].w,
            height: dims[i].h,
          }),
        ),
      ]);
      toast({
        kind: "ok",
        title: "Imported from pinboard",
        detail: `${takes.length} image${takes.length === 1 ? "" : "s"} added — already on R2, nothing re-uploads`,
      });
    } catch (e) {
      toast({ title: "Import failed", detail: e instanceof Error ? e.message : String(e) });
    }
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
    setStaged((prev) => {
      for (const s of prev) if (s.kind === "file") URL.revokeObjectURL(s.preview);
      return [];
    });
    setVideos((prev) => {
      for (const v of prev) URL.revokeObjectURL(v.url);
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

  const sourceCount = srcMode === "videos" ? videos.length : staged.length;
  const undecodable = srcMode === "videos" && videos.some((v) => v.width === 0);
  const totalCost = sourceCount * repeats * cost;
  const fixedDims = computeDims(mp, RATIOS[ratioIdx], portrait);
  const balance = credits ?? 0;
  const insufficient = credits != null && totalCost > balance;
  const ready =
    phase === "idle" &&
    !activeBatchId &&
    sourceCount > 0 &&
    !undecodable &&
    !!selectedTemplateId &&
    !insufficient &&
    grokReady !== false;

  async function run() {
    if (!ready || !selectedTemplateId) return;
    setError(null);
    setPhase("uploading");
    setUploadedCount(0);

    // The upload list: staged FILES (url-backed entries skip upload — they're
    // already on R2); in videos mode, each player's currently-paused frame is
    // captured right here — the videos themselves never leave the browser.
    let list: { file: File; width?: number; height?: number; name: string }[] = [];
    const preUploaded: { sourceUrl: string; width?: number; height?: number }[] = [];
    if (srcMode === "videos") {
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
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const fd = new FormData();
          fd.append("image", s.file);
          const res = await fetch("/api/upload", { method: "POST", body: fd });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
          uploaded[i] = {
            sourceUrl: data.url,
            width: s.width || undefined,
            height: s.height || undefined,
          };
          setUploadedCount((c) => c + 1);
          return;
        } catch (e) {
          if (attempt === 1) {
            failures.push(`${s.name}: ${e instanceof Error ? e.message : e}`);
          }
        }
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
      const items = [
        ...preUploaded,
        ...(uploaded.filter(Boolean) as { sourceUrl: string; width?: number; height?: number }[]),
      ];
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
    importFromPinboard,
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
