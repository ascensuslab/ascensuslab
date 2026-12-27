"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { RetouchOpts, RetouchSession, UseRetouch } from "@/components/lightbox/retouch/types";
import { saveEditedMedia, type SavedEdit } from "@/lib/editedMedia";
import { useAppVolume } from "@/lib/ui/volume";
import { type MediaItem, type MediaRef, type Project, newProject, uid } from "@/lib/videoEditor/v2/model";
import { addMedia, findItem, setFx } from "@/lib/videoEditor/v2/ops";
import { Player } from "@/lib/videoEditor/v2/player";
import {
  exportFx,
  fxClipTooLong,
  fxDisposeSession,
  fxEnsureAnalysis,
  fxMediaStatus,
  fxSetCompare,
  fxSubscribe,
  fxSyncProject,
  previewFx,
} from "@/lib/videoEditor/v2/fx-bridge";
import { fxActive, readFx, replaceFxPatch } from "@/lib/videoEditor/v2/fx/schema";
import type { ClipFx, ClipFxPatch, FxBodyKey, FxFaceKey } from "@/lib/videoEditor/v2/fx/types";
import type { ExportResult } from "@/lib/videoEditor/v2/export";
import { releaseEditorFxEngine, retouchFxHost } from "@/components/videoEditor/fx-host";
import { RetouchStage, StageClock } from "@/components/videoEditor/stage";
import { hasBody } from "@/components/videoEditor/body/amounts";
import { ClipBody, type BodyStatus } from "@/components/videoEditor/body/clipBody";
import { exportHooks, previewHook, projectWithoutBody } from "@/components/videoEditor/body/hooks";
import { BodyPartIcon } from "@/components/lightbox/retouch/BodyPartIcon";
import { sliderFill } from "@/components/lightbox/retouch/sliderFill";

type V2VideoTab = "body" | "face" | "skin" | "steps";

type Probe = { duration: number; width: number; height: number; fps: number; hasAudio: boolean };
type Loaded = { src: string; blob: Blob; url: string; project: Project; itemId: string; probe: Probe };

/** Consistent UI polarity: negative = smaller/slimmer/shorter, positive = bigger/fuller/longer */
type BodySliderSpec = {
  key: FxBodyKey;
  label: string;
  left: string;
  right: string;
  /** Sign multiplier converting UI value -> video engine v2 value */
  sign: 1 | -1;
};

const VIDEO_BODY_SLIDERS: BodySliderSpec[] = [
  { key: "head", label: "Head", left: "Smaller", right: "Bigger", sign: -1 },
  { key: "neck", label: "Neck", left: "Shorter", right: "Longer", sign: 1 },
  { key: "shoulders", label: "Shoulders", left: "Narrower", right: "Broader", sign: -1 },
  { key: "breasts", label: "Breasts", left: "Smaller", right: "Bigger", sign: 1 },
  { key: "waist", label: "Waist", left: "Slimmer", right: "Wider", sign: -1 },
  { key: "belly", label: "Belly", left: "Flatter", right: "Rounder", sign: -1 },
  { key: "hips", label: "Butt / Hips", left: "Smaller", right: "Fuller", sign: 1 },
  { key: "arms", label: "Arms", left: "Slimmer", right: "Fuller", sign: -1 },
  { key: "thighs", label: "Thighs", left: "Slimmer", right: "Fuller", sign: -1 },
  { key: "legs", label: "Legs", left: "Shorter", right: "Longer", sign: 1 },
];

type FaceSliderSpec = {
  key: FxFaceKey;
  label: string;
  left: string;
  right: string;
  sign: 1 | -1;
};

const VIDEO_FACE_SLIDERS: FaceSliderSpec[] = [
  { key: "width", label: "Face width", left: "Slimmer", right: "Wider", sign: -1 },
  { key: "jaw", label: "Jaw", left: "Slimmer", right: "Wider", sign: -1 },
  { key: "chin", label: "Chin", left: "Shorter", right: "Longer", sign: 1 },
  { key: "eyes", label: "Eyes", left: "Smaller", right: "Bigger", sign: 1 },
  { key: "nose", label: "Nose", left: "Slimmer", right: "Wider", sign: -1 },
  { key: "lips", label: "Lips", left: "Thinner", right: "Fuller", sign: 1 },
  { key: "forehead", label: "Forehead", left: "Smaller", right: "Bigger", sign: -1 },
];

type VideoSkinTone = { tone: number; warmth: number };

type VideoStep = {
  id: string;
  kind: "original" | "body" | "face" | "skin";
  label: string;
  detail: string;
  fx: ClipFx | undefined;
  skinTone: VideoSkinTone;
};

const MAX_STEPS = 40;
const RATES = [12, 15, 16, 20, 23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60] as const;

const WAITING: BodyStatus = { stage: "wait", p: 0, read: false };

/** what the Body tab says about her body on this clip (VB1) */
function bodyText(s: BodyStatus): string {
  switch (s.stage) {
    case "wait":
      return "Getting ready…";
    case "read":
      return s.read ? "Ready" : `Reading her body ${pctOf(s.p)}%`;
    case "background":
      return `Filling the background ${pctOf(s.p)}%`;
    case "fill":
      return `Sharpening the background ${pctOf(s.p)}%`;
    case "parts":
      return "Fitting each body part…";
    case "nobody":
      return "No person found in this clip";
    case "failed":
      return "Her body could not be read";
    case "done":
      return "Ready";
  }
}

const pctOf = (f: number) => Math.round(Math.min(1, Math.max(0, f)) * 100);

function snapRate(r: number): number {
  if (!(r > 0) || !Number.isFinite(r)) return 30;
  let best: number = RATES[0];
  for (const x of RATES) if (Math.abs(x - r) < Math.abs(best - r)) best = x;
  return Math.abs(best - r) / best <= 0.03 ? best : Math.round(r * 100) / 100;
}

async function fetchVideo(src: string, signal: AbortSignal, onProgress: (f: number) => void): Promise<Blob> {
  const res = await fetch(`${src}${src.includes("?") ? "&" : "?"}cors=${Date.now()}`, {
    mode: "cors",
    credentials: "omit",
    cache: "reload",
    signal,
  });
  if (!res.ok) throw new Error(`The video could not be loaded (HTTP ${res.status}).`);
  const total = Number(res.headers.get("content-length")) || 0;
  const type = (res.headers.get("content-type") || "video/mp4").split(";")[0].trim();
  if (!res.body || !total) return new Blob([await res.arrayBuffer()], { type });
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.byteLength;
    onProgress(got / total);
  }
  return new Blob(parts as BlobPart[], { type });
}

async function probeVideo(blob: Blob): Promise<Probe> {
  const { ALL_FORMATS, BlobSource, Input } = await import("mediabunny");
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const [duration, v, a] = await Promise.all([input.computeDuration(), input.getPrimaryVideoTrack(), input.getPrimaryAudioTrack()]);
    if (!v) throw new Error("This file has no video track.");
    if (!(duration > 0)) throw new Error("This video's length could not be read.");
    const st = await v.computePacketStats(120).catch(() => null);
    return { duration, width: v.displayWidth, height: v.displayHeight, fps: snapRate(st?.averagePacketRate ?? 30), hasAudio: Boolean(a) };
  } finally {
    input.dispose();
  }
}

function projectFor(src: string, name: string, p: Probe): { project: Project; itemId: string } {
  const mediaId = uid();
  const itemId = uid();
  const media: MediaRef = {
    id: mediaId,
    kind: "video",
    name: (name || "video").slice(0, 280),
    source: { type: "r2", key: src },
    duration: p.duration,
    width: p.width,
    height: p.height,
    hasAudio: p.hasAudio,
  };
  const project = addMedia(newProject("lab", p.width > p.height ? "16:9" : "9:16", name || "Video"), { media, id: itemId });
  return { project, itemId };
}

function withVolume(p: Project, level: number, muted: boolean): Project {
  return {
    ...p,
    tracks: p.tracks.map((t) => ({
      ...t,
      items: t.items.map((it) => (it.type === "media" ? { ...it, volume: level, muted } : it)),
    })),
  };
}

const clipOf = (p: Project, id: string): MediaItem | null => {
  const it = findItem(p, id)?.item;
  return it && it.type === "media" ? it : null;
};

/** Maps Pale/Tan (-100..100) + Undertone (-100..100) strictly to the GPU skin-masked pass (never touches background/hair/clothes) */
function skinTonePatch(st: VideoSkinTone): ClipFxPatch {
  return {
    skin: {
      tone: st.tone,
      warmth: st.warmth,
    },
  };
}

function cloneFx(fx: ClipFx | undefined): ClipFx | undefined {
  return fx ? (structuredClone(fx) as ClipFx) : undefined;
}

function makeBaseStep(): VideoStep {
  return {
    id: "vstep-base",
    kind: "original",
    label: "Original",
    detail: "Untouched base video",
    fx: undefined,
    skinTone: { tone: 0, warmth: 0 },
  };
}

export const useVideoRetouch: UseRetouch = (opts: RetouchOpts | null): RetouchSession | null => {
  const src = opts?.src ?? null;
  const name = opts?.name ?? "video.mp4";
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<{ src: string; pct: number; error: string | null; data: Loaded | null } | null>(null);
  const [work, setWork] = useState<string | null>(null);
  const [workError, setWorkError] = useState<string | null>(null);
  const [compareOn, setCompareOn] = useState(false);
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const [shown, setShown] = useState(false);

  // Clean v2 UI state
  const [tab, setTab] = useState<V2VideoTab>("body");
  const [skinTone, setSkinTone] = useState<VideoSkinTone>({ tone: 0, warmth: 0 });
  const skinToneRef = useRef(skinTone);

  // Project + Named Steps history
  const [project, setProject] = useState<Project | null>(null);
  const projectRef = useRef<Project | null>(null);

  const [history, setHistory] = useState<{ steps: VideoStep[]; idx: number }>(() => ({
    steps: [makeBaseStep()],
    idx: 0,
  }));
  const [playingSteps, setPlayingSteps] = useState(false);
  const dragStartRef = useRef<{ fx: ClipFx | undefined; skinTone: VideoSkinTone; label: string; kind: VideoStep["kind"]; detail: string } | null>(null);

  const clock = useMemo(() => new StageClock(), []);
  const playerRef = useRef<Player | null>(null);
  const pxRef = useRef<{ w: number; h: number } | null>(null);
  const exportRef = useRef<{ project: Project; result: Promise<ExportResult>; ac: AbortController } | null>(null);
  const renderingRef = useRef(false);

  const live = load && load.src === src ? load : null;
  const data = live?.data ?? null;

  // ── Load video once ──
  useEffect(() => {
    if (!src) return;
    const ac = new AbortController();
    let made: Loaded | null = null;
    (async () => {
      const blob = await fetchVideo(src, ac.signal, (f) =>
        setLoad((l) => (l && l.src === src && (l.data || l.error) ? l : { src, pct: pctOf(f), error: null, data: null })),
      );
      const probe = await probeVideo(blob);
      if (ac.signal.aborted) return;
      const { project: initProject, itemId } = projectFor(src, name, probe);
      made = { src, blob, url: URL.createObjectURL(blob), project: initProject, itemId, probe };
      setLoad({ src, pct: 100, error: null, data: made });
      setProject(initProject);
      setSkinTone({ tone: 0, warmth: 0 });
      setHistory({ steps: [makeBaseStep()], idx: 0 });
      setPlayingSteps(false);
    })().catch((e: unknown) => {
      if (ac.signal.aborted) return;
      setLoad({ src, pct: 0, error: (e as Error)?.message || "The video could not be loaded.", data: null });
    });
    return () => {
      ac.abort();
      if (made) URL.revokeObjectURL(made.url);
      exportRef.current?.ac.abort();
      exportRef.current = null;
      renderingRef.current = false;
      setLoad(null);
      setProject(null);
      setWork(null);
      setWorkError(null);
      setCompareOn(false);
      setShown(false);
    };
  }, [src, name, attempt]);

  // VB1: her body on this clip, read by its own worker (body/clipBody.ts)
  const [clipBody, setClipBody] = useState<ClipBody | null>(null);
  const clipBodyRef = useRef<ClipBody | null>(null);
  const compareRef = useRef(false);
  useEffect(() => {
    if (!data) return;
    const b = new ClipBody(data.blob, () => {
      const pl = playerRef.current;
      if (pl && !pl.isPlaying) pl.redraw();
    });
    clipBodyRef.current = b;
    setClipBody(b);
    return () => {
      b.close();
      if (clipBodyRef.current === b) clipBodyRef.current = null;
      setClipBody(null);
    };
  }, [data]);
  const bodyStatus = useSyncExternalStore(
    useCallback((fn: () => void) => clipBody?.subscribe(fn) ?? (() => undefined), [clipBody]),
    useCallback(() => clipBody?.status() ?? WAITING, [clipBody]),
    () => WAITING,
  );

  // Free fx engine on unmount
  const active = !!src;
  useEffect(() => {
    if (!active) return;
    return () => releaseEditorFxEngine();
  }, [active]);

  // Volume wrapper
  const vol = useAppVolume();
  const preview = useMemo(() => (project ? withVolume(project, vol.level, vol.muted || vol.level <= 0) : null), [project, vol.level, vol.muted]);
  const previewRef = useRef<Project | null>(preview);
  const phoneRef = useRef(Boolean(opts?.phone));
  useEffect(() => {
    skinToneRef.current = skinTone;
    projectRef.current = project;
    previewRef.current = preview;
    phoneRef.current = Boolean(opts?.phone);
  });

  // ── Mount Player ──
  useEffect(() => {
    if (!canvas || !data) return;
    const first = previewRef.current ?? data.project;
    const coarseTouch = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
    const host = retouchFxHost({
      project: () => projectWithoutBody(previewRef.current ?? data.project),
      mediaBlob: async () => data.blob,
      redraw: () => playerRef.current?.redraw(),
      // Desktop keeps full source resolution + Catmull-Rom sharpness while playing (prevents 480p -> 240p blur),
      // while phones / coarse touch devices preserve the adaptive playback safeguard to prevent stutter.
      isPlaying: () => (phoneRef.current || coarseTouch ? (playerRef.current?.isPlaying ?? false) : false),
    });
    let loopT = 0;
    const pl = new Player(first, {
      canvas,
      resolveUrl: () => data.url,
      maxVideos: 2,
      fx: previewHook(previewFx(host), {
        body: () => clipBodyRef.current,
        original: () => compareRef.current,
        playing: () => playerRef.current?.isPlaying ?? false,
      }),
      onFirstFrame: () => setShown(true),
      onTime: (t) => clock.set({ t }),
      onState: (s) => clock.set({ playing: s.playing, t: s.time, duration: s.duration }),
      onEnd: () => {
        window.clearTimeout(loopT);
        loopT = window.setTimeout(() => {
          if (playerRef.current !== pl || renderingRef.current) return;
          pl.seek(0);
          pl.play();
        }, 0);
      },
    });
    playerRef.current = pl;
    clock.set({ t: 0, duration: pl.duration });
    const px = pxRef.current;
    if (px) pl.setSize(px.w, px.h);
    pl.play();
    return () => {
      window.clearTimeout(loopT);
      fxSetCompare(false);
      fxDisposeSession();
      pl.destroy();
      if (playerRef.current === pl) playerRef.current = null;
    };
  }, [canvas, data, clock]);

  useEffect(() => {
    if (!preview) return;
    playerRef.current?.setProject(preview);
    fxSyncProject(projectWithoutBody(preview));
  }, [preview]);

  const getPlayer = useCallback(() => playerRef.current, []);
  const onPixelSize = useCallback((w: number, hh: number) => {
    pxRef.current = { w, h: hh };
  }, []);

  // Subscribe to MediaPipe analysis status for the video
  const mediaId = project && data ? clipOf(project, data.itemId)?.mediaId ?? null : null;
  const fxSnap = useCallback(() => (mediaId ? fxMediaStatus(mediaId) : null), [mediaId]);
  const mediaStatus = useSyncExternalStore(fxSubscribe, fxSnap, fxSnap);

  useEffect(() => {
    if (mediaId && (tab === "face" || tab === "skin")) fxEnsureAnalysis(mediaId, "face", "high");
  }, [mediaId, tab]);

  // the Body tab reads the clip; the first amount asks for the backgrounds behind her. A clip that is still being read
  // stands still, so the slider shows at once and nothing plays over the reading.
  const bodyOn = Boolean(project && data && hasBody(readFx(clipOf(project, data.itemId) ?? null)));
  useEffect(() => {
    if (tab === "body") clipBody?.open();
  }, [clipBody, tab]);
  useEffect(() => {
    if (!bodyOn || !clipBody) return;
    clipBody.want();
    const pl = playerRef.current;
    if (!clipBody.status().read && pl) {
      pl.pause();
      if (!clipBody.has(pl.time)) pl.seek(0);
    }
  }, [bodyOn, clipBody]);

  // ── Compare (Before) & keyboard shortcuts ──
  const setCompare = useCallback((on: boolean) => {
    setCompareOn(on);
    compareRef.current = on;
    fxSetCompare(on);
    playerRef.current?.redraw();
  }, []);

  useEffect(() => {
    if (!data) return;
    const typing = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      if (!el) return false;
      if (el.isContentEditable || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.tagName === "BUTTON") return true;
      return el.tagName === "INPUT" && (el as HTMLInputElement).type !== "range";
    };
    const isBack = (e: KeyboardEvent) => e.key === "\\" || e.code === "Backslash";
    const down = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
      if (e.key === " " && (e.target as HTMLElement | null)?.tagName !== "INPUT") {
        e.preventDefault();
        if (!e.repeat && !renderingRef.current) playerRef.current?.toggle();
      } else if (isBack(e)) {
        e.preventDefault();
        if (!e.repeat) setCompare(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (isBack(e)) setCompare(false);
    };
    const off = () => setCompare(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", off);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", off);
    };
  }, [data, setCompare]);

  // ── Mutation & Steps History helpers ──
  const applyFxToProject = useCallback(
    (nextFx: ClipFx | undefined) => {
      if (!data) return;
      setProject((cur) => {
        if (!cur) return cur;
        const patch = replaceFxPatch(nextFx);
        return setFx(cur, { id: data.itemId, fx: patch ?? null });
      });
    },
    [data],
  );

  const patchLiveFx = useCallback(
    (patch: ClipFxPatch) => {
      if (!data) return;
      setProject((cur) => (cur ? setFx(cur, { id: data.itemId, fx: { on: true, ...patch } }) : cur));
    },
    [data],
  );

  const pushStep = useCallback((kind: VideoStep["kind"], label: string, detail: string, nextFx: ClipFx | undefined, nextSkinTone: VideoSkinTone) => {
    setPlayingSteps(false);
    const step: VideoStep = {
      id: `vstep-${Math.random().toString(36).slice(2, 8)}`,
      kind,
      label,
      detail,
      fx: cloneFx(nextFx),
      skinTone: { ...nextSkinTone },
    };
    setHistory((h) => {
      const prefix = h.steps.slice(0, h.idx + 1);
      const trimmed = prefix.length >= MAX_STEPS ? [prefix[0], ...prefix.slice(-(MAX_STEPS - 2))] : prefix;
      const steps = [...trimmed, step];
      return { steps, idx: steps.length - 1 };
    });
  }, []);

  const beginSlider = useCallback(
    (kind: VideoStep["kind"], label: string, detail: string) => {
      if (!data || !projectRef.current) return;
      const fxNow = readFx(clipOf(projectRef.current, data.itemId) ?? null);
      dragStartRef.current = { fx: cloneFx(fxNow), skinTone: { ...skinToneRef.current }, label, kind, detail };
    },
    [data],
  );

  const commitSlider = useCallback(
    (kind: VideoStep["kind"], label: string, detail: string) => {
      const start = dragStartRef.current;
      dragStartRef.current = null;
      if (!start || !data || !projectRef.current) return;
      const fxNow = readFx(clipOf(projectRef.current, data.itemId) ?? null);
      if (JSON.stringify(start.fx) === JSON.stringify(fxNow) && JSON.stringify(start.skinTone) === JSON.stringify(skinToneRef.current)) {
        return;
      }
      pushStep(kind, label, detail, fxNow, skinToneRef.current);
    },
    [data, pushStep],
  );

  const jumpToStep = useCallback(
    (idx: number) => {
      setHistory((h) => {
        const clamped = Math.max(0, Math.min(h.steps.length - 1, idx));
        const st = h.steps[clamped];
        setSkinTone({ ...st.skinTone });
        applyFxToProject(st.fx);
        return { ...h, idx: clamped };
      });
    },
    [applyFxToProject],
  );

  useEffect(() => {
    if (!playingSteps) return;
    const timer = window.setInterval(() => {
      setHistory((h) => {
        if (h.idx + 1 >= h.steps.length) {
          setPlayingSteps(false);
          return h;
        }
        const nextIdx = h.idx + 1;
        const st = h.steps[nextIdx];
        setSkinTone({ ...st.skinTone });
        applyFxToProject(st.fx);
        return { ...h, idx: nextIdx };
      });
    }, 1100);
    return () => window.clearInterval(timer);
  }, [playingSteps, applyFxToProject]);

  const undo = useCallback(() => {
    setPlayingSteps(false);
    setHistory((h) => {
      if (h.idx <= 0) return h;
      const idx = h.idx - 1;
      const st = h.steps[idx];
      setSkinTone({ ...st.skinTone });
      applyFxToProject(st.fx);
      return { ...h, idx };
    });
  }, [applyFxToProject]);

  const redo = useCallback(() => {
    setPlayingSteps(false);
    setHistory((h) => {
      if (h.idx >= h.steps.length - 1) return h;
      const idx = h.idx + 1;
      const st = h.steps[idx];
      setSkinTone({ ...st.skinTone });
      applyFxToProject(st.fx);
      return { ...h, idx };
    });
  }, [applyFxToProject]);

  const reset = useCallback(() => {
    setCompare(false);
    const zeroTone = { tone: 0, warmth: 0 };
    setSkinTone(zeroTone);
    applyFxToProject(undefined);
    pushStep("original", "Reset all", "Back to original video", undefined, zeroTone);
  }, [setCompare, applyFxToProject, pushStep]);

  // ── Export: clean H.264 MP4 (fixes HEVC / Firefox / Windows playback issue #2!) ──
  const render = useCallback((): Promise<ExportResult> => {
    if (!data || !projectRef.current) return Promise.reject(new Error("The video isn't ready yet."));
    const snap = projectRef.current;
    const cur = exportRef.current;
    if (cur && cur.project === snap) return cur.result;
    cur?.ac.abort();
    const ac = new AbortController();
    playerRef.current?.pause();
    setWorkError(null);
    setWork("Rendering H.264 0 %");
    let stage: string | null = null;
    let pct = 0;
    const show = () => setWork(stage ? stage.replace(/…$/, "") : `Rendering H.264 ${pct} %`);
    const result = (async () => {
      const host = retouchFxHost({
        project: () => projectWithoutBody(snap),
        mediaBlob: async () => data.blob,
        redraw: () => undefined,
        isPlaying: () => false,
      });
      const onStage = (s: string | null) => {
        stage = s;
        show();
      };
      const clip = clipBodyRef.current;
      const engine = await exportFx(host, projectWithoutBody(snap), { onStage });
      const fxHooks = clip && hasBody(readFx(clipOf(snap, data.itemId) ?? null)) ? exportHooks(engine, clip, onStage, bodyText) : engine;
      const { exportProject } = await import("@/lib/videoEditor/v2/export");
      const sourceBitrate = Math.min(24_000_000, Math.max(1_500_000, Math.round((data.blob.size * 8) / Math.max(0.5, data.probe.duration))));
      const baseName = (name || "video").replace(/\.[a-z0-9]{2,5}$/i, "") || "video";
      return exportProject(snap, async () => data.blob, {
        resolution: "auto",
        fps: "auto",
        codec: "h264", // Standard H.264 MP4 for universal playback across macOS, Windows & browsers!
        container: "mp4",
        minBitrate: sourceBitrate,
        filename: `${baseName}-edited.mp4`,
        size: { w: data.probe.width, h: data.probe.height },
        exactFps: data.probe.fps,
        signal: ac.signal,
        onProgress: (p) => {
          const n = pctOf(p);
          if (n !== pct) {
            pct = n;
            show();
          }
        },
        ...(fxHooks ? { fx: fxHooks } : {}),
      });
    })();
    const entry = { project: snap, result, ac };
    exportRef.current = entry;
    renderingRef.current = true;
    result
      .catch(() => {
        if (exportRef.current === entry) exportRef.current = null;
      })
      .finally(() => {
        if (exportRef.current === entry || !exportRef.current) renderingRef.current = false;
      });
    return result;
  }, [data, name]);

  const fail = useCallback((e: unknown): never => {
    const aborted = (e as { name?: string })?.name === "AbortError";
    if (!aborted) setWorkError((e as Error)?.message || "The video could not be rendered.");
    setWork(null);
    throw e;
  }, []);

  const save = useCallback(async (): Promise<SavedEdit> => {
    if (!opts) throw new Error("Nothing to save.");
    try {
      const r = await render();
      setWork("Saving 0 %");
      const saved = await saveEditedMedia(r.blob, {
        name: opts.name,
        kind: "video",
        from: opts.from ?? { url: opts.src },
        width: r.width,
        height: r.height,
        duration: r.duration,
        onProgress: (f) => setWork(`Saving ${pctOf(f)} %`),
      });
      setWork(null);
      return saved;
    } catch (e) {
      return fail(e);
    }
  }, [opts, render, fail]);

  const download = useCallback(async (): Promise<void> => {
    try {
      const base = name.replace(/\.[a-z0-9]{2,5}$/i, "") || "video";
      const curFx = data && projectRef.current ? readFx(clipOf(projectRef.current, data.itemId) ?? null) : undefined;
      // Known Issue #7: if nothing changed, download the untouched original file instead of re-encoding
      if (data && !fxActive(curFx ?? null)) {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(data.blob);
        a.download = name || `${base}.mp4`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        const href = a.href;
        window.setTimeout(() => URL.revokeObjectURL(href), 15_000);
        return;
      }
      const r = await render();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(r.blob);
      a.download = r.filename || `${base}-edited.mp4`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      const href = a.href;
      window.setTimeout(() => URL.revokeObjectURL(href), 15_000);
      setWork(null);
    } catch (e) {
      fail(e);
    }
  }, [data, render, name, fail]);

  if (!opts || !src) return null;

  const item = project && data ? clipOf(project, data.itemId) : null;
  const fx = item ? readFx(item) : undefined;
  const dirty = fxActive(fx ?? null);
  const tooLong = project && data ? fxClipTooLong(project, data.itemId) : false;

  const loadError = live?.error ?? null;
  const loading = !data && !loadError;
  const probe = data?.probe;
  const aspect = probe ? probe.width / probe.height : 9 / 16;

  // Active tab dots
  const bodyDirty = Boolean(fx?.body && Object.values(fx.body).some((v) => typeof v === "number" && v !== 0));
  const faceDirty = Boolean(fx?.face && Object.values(fx.face).some((v) => typeof v === "number" && v !== 0));
  const skinDirty =
    skinTone.tone !== 0 ||
    skinTone.warmth !== 0 ||
    Boolean(fx?.skin && ((fx.skin.smooth ?? 0) > 0 || (fx.skin.conceal ?? 0) > 0 || (fx.skin.even ?? 0) > 0 || (fx.skin.glow ?? 0) !== 0));

  const noFace = mediaStatus?.state === "no-face" || mediaStatus?.state === "no-person";
  const reading = !tooLong && ["wait", "read", "background", "fill", "parts"].includes(bodyStatus.stage) && !(bodyStatus.stage === "read" && bodyStatus.read);

  const statusCard = (
    <div className="v2-lock-card">
      <div className="v2-lock-row">
        <span className="v2-status-pill" title={bodyStatus.stage === "failed" ? bodyStatus.message : undefined}>
          <span className={`v2-tag-dot${reading ? " busy" : ""}`} />
          {tooLong ? "Clip too long (>3 min)" : bodyText(bodyStatus)}
        </span>
        {bodyStatus.stage === "failed" && (
          <button type="button" className="v2-reset-one" onClick={() => clipBody?.retry()}>
            Retry
          </button>
        )}
      </div>
      {reading && bodyOn && <p className="v2-help">You can keep editing.</p>}
    </div>
  );

  const renderBodySlider = (spec: BodySliderSpec) => {
    const raw = (fx?.body?.[spec.key] ?? 0) as number;
    const uiVal = raw * spec.sign;
    const activeSlider = uiVal !== 0;
    return (
      <div key={spec.key} className={`v2-slider${activeSlider ? " active" : ""}${tooLong ? " dim" : ""}`}>
        <div className="v2-slider-head">
          <span className="v2-slider-name">
            <BodyPartIcon part={spec.key} />
            {spec.label}
            {activeSlider && <span className="v2-dot" />}
          </span>
          <span className="v2-slider-val">
            <span>{uiVal > 0 ? `+${uiVal}` : uiVal}</span>
            {activeSlider && (
              <button
                type="button"
                className="v2-reset-one"
                onClick={() => {
                  patchLiveFx({ body: { [spec.key]: 0 } });
                  const nextFx = projectRef.current && data ? readFx(clipOf(setFx(projectRef.current, { id: data.itemId, fx: { body: { [spec.key]: 0 } } }), data.itemId) ?? null) : undefined;
                  pushStep("body", `${spec.label} 0`, "Reset to 0", nextFx, skinToneRef.current);
                }}
                title={`Reset ${spec.label}`}
              >
                ↺
              </button>
            )}
          </span>
        </div>
        <input
          type="range"
          min={-100}
          max={100}
          step={1}
          value={uiVal}
          style={sliderFill(uiVal)}
          disabled={tooLong}
          onPointerDown={() => beginSlider("body", spec.label, "")}
          onPointerUp={() => {
            const cur = ((projectRef.current && data ? readFx(clipOf(projectRef.current, data.itemId) ?? null)?.body?.[spec.key] : 0) ?? 0) * spec.sign;
            commitSlider("body", `${spec.label} ${cur > 0 ? `+${cur}` : cur}`, cur < 0 ? spec.left : cur > 0 ? spec.right : "Reset");
          }}
          onChange={(e) => {
            const v = Number(e.target.value);
            patchLiveFx({ body: { [spec.key]: v * spec.sign } });
          }}
        />
        <div className="v2-ends">
          <span>{spec.left}</span>
          <span>{spec.right}</span>
        </div>
      </div>
    );
  };

  const renderFaceSlider = (spec: FaceSliderSpec) => {
    const raw = (fx?.face?.[spec.key] ?? 0) as number;
    const uiVal = raw * spec.sign;
    const activeSlider = uiVal !== 0;
    return (
      <div key={spec.key} className={`v2-slider${activeSlider ? " active" : ""}${tooLong || noFace ? " dim" : ""}`}>
        <div className="v2-slider-head">
          <span className="v2-slider-name">
            {spec.label}
            {activeSlider && <span className="v2-dot" />}
          </span>
          <span className="v2-slider-val">
            <span>{uiVal > 0 ? `+${uiVal}` : uiVal}</span>
            {activeSlider && (
              <button
                type="button"
                className="v2-reset-one"
                onClick={() => {
                  patchLiveFx({ face: { [spec.key]: 0 } });
                  const nextFx = projectRef.current && data ? readFx(clipOf(setFx(projectRef.current, { id: data.itemId, fx: { face: { [spec.key]: 0 } } }), data.itemId) ?? null) : undefined;
                  pushStep("face", `${spec.label} 0`, "Reset to 0", nextFx, skinToneRef.current);
                }}
              >
                ↺
              </button>
            )}
          </span>
        </div>
        <input
          type="range"
          min={-100}
          max={100}
          step={1}
          value={uiVal}
          style={sliderFill(uiVal)}
          disabled={tooLong || noFace}
          onPointerDown={() => beginSlider("face", spec.label, "")}
          onPointerUp={() => {
            const cur = ((projectRef.current && data ? readFx(clipOf(projectRef.current, data.itemId) ?? null)?.face?.[spec.key] : 0) ?? 0) * spec.sign;
            commitSlider("face", `${spec.label} ${cur > 0 ? `+${cur}` : cur}`, cur < 0 ? spec.left : cur > 0 ? spec.right : "Reset");
          }}
          onChange={(e) => {
            const v = Number(e.target.value);
            patchLiveFx({ face: { [spec.key]: v * spec.sign } });
          }}
        />
        <div className="v2-ends">
          <span>{spec.left}</span>
          <span>{spec.right}</span>
        </div>
      </div>
    );
  };

  const stage = (
    <RetouchStage
      poster={opts.poster}
      aspect={aspect}
      maxW={probe?.width ?? 0}
      setCanvas={setCanvas}
      player={getPlayer}
      onPixelSize={onPixelSize}
      clock={clock}
      ready={!!data}
      shown={shown && !!data}
      original={compareOn}
    />
  );

  const panel = !data ? (
    <div className="v2-panel">
      {loadError ? (
        <>
          <p className="v2-help" style={{ color: "var(--m-red)" }}>
            {loadError}
          </p>
          <div className="v2-action-row">
            <button type="button" onClick={() => setAttempt((n) => n + 1)}>
              Retry
            </button>
          </div>
        </>
      ) : (
        <p className="v2-help">Loading video ({live?.pct ?? 0}%)…</p>
      )}
    </div>
  ) : (
    <div className="v2-panel">
      {/* 4 unified tabs: Body · Face · Skin · Steps */}
      <div className="v2-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "body"} className={tab === "body" ? "on" : ""} onClick={() => setTab("body")}>
          Body {bodyDirty && <span className="v2-dot" />}
        </button>
        <button type="button" role="tab" aria-selected={tab === "face"} className={tab === "face" ? "on" : ""} onClick={() => setTab("face")}>
          Face {faceDirty && <span className="v2-dot" />}
        </button>
        <button type="button" role="tab" aria-selected={tab === "skin"} className={tab === "skin" ? "on" : ""} onClick={() => setTab("skin")}>
          Skin {skinDirty && <span className="v2-dot" />}
        </button>
        <button type="button" role="tab" aria-selected={tab === "steps"} className={tab === "steps" ? "on" : ""} onClick={() => setTab("steps")}>
          Steps{history.steps.length > 1 ? ` ${history.steps.length - 1}` : ""}
        </button>
      </div>

      {/* BODY TAB */}
      {tab === "body" && (
        <>
          {statusCard}
          <div className="v2-scroll">
            {VIDEO_BODY_SLIDERS.map(renderBodySlider)}

            <div className="v2-action-row">
              <button
                type="button"
                disabled={!bodyDirty}
                onClick={() => {
                  const next = cloneFx(fx) ?? {};
                  delete next.body;
                  const clean = fxActive(next) ? next : undefined;
                  applyFxToProject(clean);
                  pushStep("body", "Reset body", "Cleared body edits", clean, skinToneRef.current);
                }}
              >
                Reset body
              </button>
            </div>
          </div>
        </>
      )}

      {/* FACE TAB */}
      {tab === "face" && (
        <div className="v2-scroll">
          {noFace && (
            <p className="v2-help">No front-facing face detected in this clip (side/back angle). Body and Skin edits still work across every frame.</p>
          )}
          {VIDEO_FACE_SLIDERS.map(renderFaceSlider)}
          <div className="v2-action-row">
            <button
              type="button"
              disabled={!faceDirty}
              onClick={() => {
                const next = cloneFx(fx) ?? {};
                delete next.face;
                const clean = fxActive(next) ? next : undefined;
                applyFxToProject(clean);
                pushStep("face", "Reset face", "Cleared face edits", clean, skinToneRef.current);
              }}
            >
              Reset face
            </button>
          </div>
        </div>
      )}

      {/* SKIN TAB — Pale / Tan pigment, Undertone, Smooth, Conceal, Even, Glow */}
      {tab === "skin" && (
        <div className="v2-scroll">
          <div className={`v2-slider${skinTone.tone !== 0 ? " active" : ""}`}>
            <div className="v2-slider-head">
              <span className="v2-slider-name">
                Skin tone (Pale / Tan)
                {skinTone.tone !== 0 && <span className="v2-dot" />}
              </span>
              <span className="v2-slider-val">
                <span>{skinTone.tone > 0 ? `+${skinTone.tone}` : skinTone.tone}</span>
                {skinTone.tone !== 0 && (
                  <button
                    type="button"
                    className="v2-reset-one"
                    onClick={() => {
                      const nextTone = { ...skinToneRef.current, tone: 0 };
                      setSkinTone(nextTone);
                      const patch = skinTonePatch(nextTone);
                      patchLiveFx(patch);
                      const nextFx = projectRef.current ? readFx(clipOf(setFx(projectRef.current, { id: data.itemId, fx: { on: true, ...patch } }), data.itemId) ?? null) : undefined;
                      pushStep("skin", "Skin tone 0", "Reset skin tone", nextFx, nextTone);
                    }}
                  >
                    ↺
                  </button>
                )}
              </span>
            </div>
            <input
              type="range"
              min={-100}
              max={100}
              step={1}
              value={skinTone.tone}
              style={sliderFill(skinTone.tone)}
              onPointerDown={() => beginSlider("skin", "Skin tone", "")}
              onPointerUp={() => {
                const v = skinToneRef.current.tone;
                commitSlider("skin", `Skin tone ${v > 0 ? `+${v}` : v}`, v < 0 ? "Paler skin" : v > 0 ? "Tanner skin" : "Reset");
              }}
              onChange={(e) => {
                const v = Number(e.target.value);
                const nextTone = { ...skinToneRef.current, tone: v };
                setSkinTone(nextTone);
                patchLiveFx(skinTonePatch(nextTone));
              }}
            />
            <div className="v2-ends">
              <span>Paler</span>
              <span>Tanner</span>
            </div>
          </div>

          <div className={`v2-slider${skinTone.warmth !== 0 ? " active" : ""}`}>
            <div className="v2-slider-head">
              <span className="v2-slider-name">
                Undertone
                {skinTone.warmth !== 0 && <span className="v2-dot" />}
              </span>
              <span className="v2-slider-val">
                <span>{skinTone.warmth > 0 ? `+${skinTone.warmth}` : skinTone.warmth}</span>
                {skinTone.warmth !== 0 && (
                  <button
                    type="button"
                    className="v2-reset-one"
                    onClick={() => {
                      const nextTone = { ...skinToneRef.current, warmth: 0 };
                      setSkinTone(nextTone);
                      const patch = skinTonePatch(nextTone);
                      patchLiveFx(patch);
                      const nextFx = projectRef.current ? readFx(clipOf(setFx(projectRef.current, { id: data.itemId, fx: { on: true, ...patch } }), data.itemId) ?? null) : undefined;
                      pushStep("skin", "Undertone 0", "Reset undertone", nextFx, nextTone);
                    }}
                  >
                    ↺
                  </button>
                )}
              </span>
            </div>
            <input
              type="range"
              min={-100}
              max={100}
              step={1}
              value={skinTone.warmth}
              style={sliderFill(skinTone.warmth)}
              onPointerDown={() => beginSlider("skin", "Undertone", "")}
              onPointerUp={() => {
                const v = skinToneRef.current.warmth;
                commitSlider("skin", `Undertone ${v > 0 ? `+${v}` : v}`, v < 0 ? "Cool / Rosy" : v > 0 ? "Golden" : "Reset");
              }}
              onChange={(e) => {
                const v = Number(e.target.value);
                const nextTone = { ...skinToneRef.current, warmth: v };
                setSkinTone(nextTone);
                patchLiveFx(skinTonePatch(nextTone));
              }}
            />
            <div className="v2-ends">
              <span>Cool / Rosy</span>
              <span>Golden</span>
            </div>
          </div>

          {(
            [
              ["smooth", "Smooth skin", 0, 100, "Off", "Soft"],
              ["conceal", "Conceal blemishes", 0, 100, "Off", "Strong"],
              ["even", "Even skin tone", 0, 100, "Off", "Even"],
              ["glow", "Skin glow", -100, 100, "Matte", "Dewy glow"],
            ] as const
          ).map(([k, lbl, min, max, left, right]) => {
            const val = (fx?.skin?.[k] ?? 0) as number;
            const activeSlider = val !== 0;
            return (
              <div key={k} className={`v2-slider${activeSlider ? " active" : ""}`}>
                <div className="v2-slider-head">
                  <span className="v2-slider-name">
                    {lbl}
                    {activeSlider && <span className="v2-dot" />}
                  </span>
                  <span className="v2-slider-val">
                    <span>{min < 0 && val > 0 ? `+${val}` : val}</span>
                  </span>
                </div>
                <input
                  type="range"
                  min={min}
                  max={max}
                  step={1}
                  value={val}
                  style={sliderFill(val, min, max)}
                  onPointerDown={() => beginSlider("skin", lbl, "")}
                  onPointerUp={() => {
                    const cur = (projectRef.current ? readFx(clipOf(projectRef.current, data.itemId) ?? null)?.skin?.[k] : 0) ?? 0;
                    commitSlider("skin", `${lbl} ${cur}`, "Video skin retouch");
                  }}
                  onChange={(e) => patchLiveFx({ skin: { [k]: Number(e.target.value) } })}
                />
                <div className="v2-ends">
                  <span>{left}</span>
                  <span>{right}</span>
                </div>
              </div>
            );
          })}

          <div className="v2-action-row">
            <button
              type="button"
              disabled={!skinDirty}
              onClick={() => {
                const zeroTone = { tone: 0, warmth: 0 };
                setSkinTone(zeroTone);
                const next = cloneFx(fx) ?? {};
                delete next.skin;
                const clean = fxActive(next) ? next : undefined;
                applyFxToProject(clean);
                pushStep("skin", "Reset skin", "Cleared skin edits", clean, zeroTone);
              }}
            >
              Reset skin
            </button>
          </div>
        </div>
      )}

      {/* STEPS TAB */}
      {tab === "steps" && (
        <div className="v2-scroll">
          <div className="v2-steps-bar">
            <button
              type="button"
              disabled={history.idx <= 0}
              onClick={() => {
                setPlayingSteps(false);
                jumpToStep(history.idx - 1);
              }}
            >
              ◀ Prev
            </button>
            <button
              type="button"
              className={playingSteps ? "on" : ""}
              disabled={history.steps.length <= 1}
              onClick={() => {
                if (playingSteps) setPlayingSteps(false);
                else {
                  jumpToStep(0);
                  setPlayingSteps(true);
                }
              }}
            >
              {playingSteps ? "■ Stop" : "▶ Play"}
            </button>
            <button
              type="button"
              disabled={history.idx >= history.steps.length - 1}
              onClick={() => {
                setPlayingSteps(false);
                jumpToStep(history.idx + 1);
              }}
            >
              Next ▶
            </button>
          </div>
          <p className="v2-help">Click any step to preview the live playing video at that exact point in your edit history.</p>
          <div className="v2-step-list">
            {history.steps.map((st, i) => (
              <button
                key={st.id}
                type="button"
                className={`v2-step-item${i === history.idx ? " cur" : ""}${i > history.idx ? " future" : ""}`}
                onClick={() => {
                  setPlayingSteps(false);
                  jumpToStep(i);
                }}
              >
                <span className="v2-step-num">{i}</span>
                <span className="v2-step-meta">
                  <span className="v2-step-title">
                    <span>{st.label}</span>
                    <span className={`v2-step-tag ${st.kind}`}>{st.kind === "original" ? "base" : st.kind}</span>
                  </span>
                  {st.detail && <span className="v2-step-detail">{st.detail}</span>}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  return {
    stage,
    panel,
    ready: !!data && !!item,
    dirty,
    busy: loading ? `Loading ${live?.pct ?? 0} %` : work,
    error: loadError ?? workError,
    compare: data ? { on: compareOn, set: setCompare } : null,
    undo: history.idx > 0 && !work ? undo : null,
    redo: history.idx < history.steps.length - 1 && !work ? redo : null,
    reset,
    save,
    download,
  };
};
