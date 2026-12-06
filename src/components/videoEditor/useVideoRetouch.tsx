"use client";

// The lightbox's quick VIDEO retouch (LE2, 2026-12-05 — docs/changes/2026-12-05-lightbox-editors-le1.md "LE2 · video").
// Adam: "something very light for very quick changes, not a complete editor — mainly the retouch features"; the full
// editor stays in the agency CRM. Contract: src/components/lightbox/retouch/types.ts (the lightbox owns the frame —
// top strip, the stage's place, the side panel / the phone's sheet, Save · Download · Cancel; this hook gives the rest).
//
//   - load: the file is fetched once (`?cors=` + no cache, as the lightbox's Download — an edge copy without CORS
//     headers would taint WebGL), with its progress in `busy`; mediabunny reads its size, frame rate, length, sound;
//   - the project: the CRM engine's model (src/lib/videoEditor/v2) with ONE clip, the whole video; the History of the
//     engine gives Undo / Redo (a slider drag = one step); the clip's `fx` is all that changes;
//   - the stage: the engine's Player on a canvas (stage.tsx), the retouch drawn live by the fx bridge (previewFx, the
//     full engine: WebGL2 + MediaPipe, fx-host.ts); it follows the app's one volume; loops like the lightbox's player;
//     space = play / pause, "\" held = Before (the lightbox leaves both keys to the kind);
//   - the panel: Body, Face, Skin (retouch/panel.tsx); the analysis line in it;
//   - save / download: the CRM's export path (export.ts exportProject + fx-bridge exportFx: decode, retouch, encode
//     HEVC → H.264, the CapCut-signature MOV mux, CapCut's bitrate per pixel), at the SOURCE's own frame size and frame
//     rate, its sound kept; then saveEditedMedia (a NEW video; the original is never touched) or a browser download
//     under CapCut's file name. One render serves both while nothing changes.
//   - closing (`opts` → null): the Player, the fx session, the engine (WebGL context, Worker, models), the segmenter
//     and the object URL are freed. Nothing is kept between openings except the engine's analysis cache (IndexedDB).

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { RetouchOpts, RetouchSession, UseRetouch } from "@/components/lightbox/retouch/types";
import { saveEditedMedia, type SavedEdit } from "@/lib/editedMedia";
import { useAppVolume } from "@/lib/ui/volume";
import { History } from "@/lib/videoEditor/v2/history";
import { type MediaItem, type MediaRef, type Project, newProject, uid } from "@/lib/videoEditor/v2/model";
import { addMedia, findItem, setFx } from "@/lib/videoEditor/v2/ops";
import { Player } from "@/lib/videoEditor/v2/player";
import { exportFx, fxClipTooLong, fxDisposeSession, fxSetCompare, fxSyncProject, previewFx } from "@/lib/videoEditor/v2/fx-bridge";
import { fxActive, readFx } from "@/lib/videoEditor/v2/fx/schema";
import type { ExportResult } from "@/lib/videoEditor/v2/export";
import { releaseEditorFxEngine, retouchFxHost } from "./fx-host";
import { tr } from "./retouch/labels";
import { RetouchPanel } from "./retouch/panel";
import { Note, QuietButton, Spinner, type RetouchState } from "./retouch/retouch-ui";
import { RetouchStage, StageClock } from "./stage";

// ── Loading ─────────────────────────────────────────────────────────────

type Probe = { duration: number; width: number; height: number; fps: number; hasAudio: boolean };

type Loaded = {
  src: string;
  blob: Blob;
  url: string;
  project: Project;
  itemId: string;
  probe: Probe;
};

const pctOf = (f: number) => Math.round(Math.min(1, Math.max(0, f)) * 100);

/** the usual rates, so a measured 29.96 is written as 29.97 and 15.98 as 16 */
const RATES = [12, 15, 16, 20, 23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60] as const;
function snapRate(r: number): number {
  if (!(r > 0) || !Number.isFinite(r)) return 30;
  let best: number = RATES[0];
  for (const x of RATES) if (Math.abs(x - r) < Math.abs(best - r)) best = x;
  return Math.abs(best - r) / best <= 0.03 ? best : Math.round(r * 100) / 100;
}

async function fetchVideo(src: string, signal: AbortSignal, onProgress: (f: number) => void): Promise<Blob> {
  const res = await fetch(`${src}${src.includes("?") ? "&" : "?"}cors=${Date.now()}`, { mode: "cors", credentials: "omit", cache: "reload", signal });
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
  // the file's URL is its identity: the engine's analysis cache finds it again for the same video
  const media: MediaRef = { id: mediaId, kind: "video", name: (name || "video").slice(0, 280), source: { type: "r2", key: src }, duration: p.duration, width: p.width, height: p.height, hasAudio: p.hasAudio };
  const project = addMedia(newProject("lab", p.width > p.height ? "16:9" : "9:16", name || "Video"), { media, id: itemId });
  return { project, itemId };
}

/** the preview follows the app's one volume (the export keeps the clip at 100 %) */
function withVolume(p: Project, level: number, muted: boolean): Project {
  return {
    ...p,
    tracks: p.tracks.map((t) => ({ ...t, items: t.items.map((it) => (it.type === "media" ? { ...it, volume: level, muted } : it)) })),
  };
}

const clipOf = (p: Project, id: string): MediaItem | null => {
  const it = findItem(p, id)?.item;
  return it && it.type === "media" ? it : null;
};

const L = (s: string, ctx?: string) => tr(s, "en", ctx);

const noSub = () => () => undefined;
const noSnap = () => null;

// ── The hook ────────────────────────────────────────────────────────────

export const useVideoRetouch: UseRetouch = (opts: RetouchOpts | null): RetouchSession | null => {
  const src = opts?.src ?? null;
  const name = opts?.name ?? "";
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<{ src: string; pct: number; error: string | null; data: Loaded | null } | null>(null);
  const [work, setWork] = useState<string | null>(null);
  const [workError, setWorkError] = useState<string | null>(null);
  const [compareOn, setCompareOn] = useState(false);
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const [shown, setShown] = useState(false);
  const clock = useMemo(() => new StageClock(), []);
  const playerRef = useRef<Player | null>(null);
  const pxRef = useRef<{ w: number; h: number } | null>(null);
  const exportRef = useRef<{ project: Project; result: Promise<ExportResult>; ac: AbortController } | null>(null);
  /** a render is running (the loop and space wait) */
  const renderingRef = useRef(false);

  const live = load && load.src === src ? load : null;
  const data = live?.data ?? null;

  // ── load (once per file) ──
  useEffect(() => {
    if (!src) return;
    const ac = new AbortController();
    let made: Loaded | null = null;
    (async () => {
      const blob = await fetchVideo(src, ac.signal, (f) => setLoad((l) => (l && l.src === src && (l.data || l.error) ? l : { src, pct: pctOf(f), error: null, data: null })));
      const probe = await probeVideo(blob);
      if (ac.signal.aborted) return;
      const { project, itemId } = projectFor(src, name, probe);
      made = { src, blob, url: URL.createObjectURL(blob), project, itemId, probe };
      setLoad({ src, pct: 100, error: null, data: made });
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
      setWork(null);
      setWorkError(null);
      setCompareOn(false);
      setShown(false);
    };
  }, [src, name, attempt]);

  // ── the engine: freed when the retouch closes ──
  const active = !!src;
  useEffect(() => {
    if (!active) return;
    return () => releaseEditorFxEngine();
  }, [active]);

  // ── history (undo / redo on the clip's fx) ──
  const h = useMemo(() => (data ? new History<Project>(data.project) : null), [data]);
  const present = useSyncExternalStore(h?.subscribe ?? noSub, h?.getSnapshot ?? noSnap, h?.getSnapshot ?? noSnap);

  // the preview's project: the app's volume on the clip
  const vol = useAppVolume();
  const preview = useMemo(() => (present ? withVolume(present, vol.level, vol.muted || vol.level <= 0) : null), [present, vol.level, vol.muted]);
  const previewRef = useRef<Project | null>(preview);
  useEffect(() => {
    previewRef.current = preview;
  });

  // ── the Player ──
  useEffect(() => {
    if (!canvas || !data || !h) return;
    const first = previewRef.current ?? data.project;
    const host = retouchFxHost({
      project: () => previewRef.current ?? data.project,
      mediaBlob: async () => data.blob,
      redraw: () => playerRef.current?.redraw(),
      isPlaying: () => playerRef.current?.isPlaying ?? false,
    });
    let loopT = 0;
    const pl = new Player(first, {
      canvas,
      resolveUrl: () => data.url,
      maxVideos: 2,
      fx: previewFx(host),
      onFirstFrame: () => setShown(true),
      onTime: (t) => clock.set({ t }),
      onState: (s) => clock.set({ playing: s.playing, t: s.time, duration: s.duration }),
      // loops like the lightbox's player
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
  }, [canvas, data, h, clock]);

  useEffect(() => {
    if (!preview) return;
    playerRef.current?.setProject(preview);
    fxSyncProject(preview);
  }, [preview]);

  const getPlayer = useCallback(() => playerRef.current, []);
  const onPixelSize = useCallback((w: number, hh: number) => { pxRef.current = { w, h: hh }; }, []);

  // ── compare (Before) ──
  const setCompare = useCallback((on: boolean) => {
    setCompareOn(on);
    fxSetCompare(on);
    playerRef.current?.redraw();
  }, []);

  // ── keys: space = play / pause, "\" held = Before (the lightbox leaves both to the kind) ──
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
    const up = (e: KeyboardEvent) => { if (isBack(e)) setCompare(false); };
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

  // ── render (the CRM's export path), shared by Save and Download while nothing changes ──
  const render = useCallback((): Promise<ExportResult> => {
    if (!data || !h) return Promise.reject(new Error("The video isn't ready yet."));
    const project = h.present;
    const cur = exportRef.current;
    if (cur && cur.project === project) return cur.result;
    cur?.ac.abort();
    const ac = new AbortController();
    playerRef.current?.pause();
    setWorkError(null);
    setWork("Rendering 0 %");
    let stage: string | null = null;
    let pct = 0;
    const show = () => setWork(stage ? stage.replace(/…$/, "") : `Rendering ${pct} %`);
    const result = (async () => {
      const host = retouchFxHost({ project: () => project, mediaBlob: async () => data.blob, redraw: () => undefined, isPlaying: () => false });
      const fx = await exportFx(host, project, { onStage: (s) => { stage = s; show(); } });
      const { exportProject } = await import("@/lib/videoEditor/v2/export");
      return exportProject(project, async () => data.blob, {
        resolution: "auto",
        fps: "auto",
        size: { w: data.probe.width, h: data.probe.height },
        exactFps: data.probe.fps,
        signal: ac.signal,
        onProgress: (p) => { const n = pctOf(p); if (n !== pct) { pct = n; show(); } },
        ...(fx ? { fx } : {}),
      });
    })();
    const entry = { project, result, ac };
    exportRef.current = entry;
    // a failed render is not kept (the next Save tries again); the callers clear `work`
    renderingRef.current = true;
    result.catch(() => { if (exportRef.current === entry) exportRef.current = null; }).finally(() => { if (exportRef.current === entry || !exportRef.current) renderingRef.current = false; });
    return result;
  }, [data, h]);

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
      const r = await render();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(r.blob);
      a.download = r.filename;
      a.click();
      const href = a.href;
      window.setTimeout(() => URL.revokeObjectURL(href), 10_000);
      setWork(null);
    } catch (e) {
      fail(e);
    }
  }, [render, fail]);

  // ── the clip and the panel's state ──
  const item = present && data ? clipOf(present, data.itemId) : null;
  const fx = item ? readFx(item) : undefined;
  const dirty = fxActive(fx ?? null);
  const tooLong = useMemo(() => (present && data ? fxClipTooLong(present, data.itemId) : false), [present, data]);
  const state = useMemo<RetouchState | null>(() => {
    if (!h || !item || !present) return null;
    return {
      item,
      media: present.media[item.mediaId],
      fx,
      still: false,
      locale: "en",
      L,
      tooLong,
      act: (fn) => { h.apply(fn); },
      gesture: { begin: () => h.begin(), update: (fn) => h.update(fn(h.present)), commit: () => h.commit() },
    };
  }, [h, item, present, fx, tooLong]);

  const reset = useCallback(() => {
    if (!h || !data) return;
    setCompare(false);
    if (readFx(clipOf(h.present, data.itemId) ?? null)) h.push(setFx(h.present, { id: data.itemId, fx: null }));
  }, [h, data, setCompare]);

  if (!opts || !src) return null;

  const loadError = live?.error ?? null;
  const loading = !data && !loadError;
  const probe = data?.probe;
  const aspect = probe ? probe.width / probe.height : 9 / 16;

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

  const panel = state ? (
    <RetouchPanel state={state} phone={opts.phone} />
  ) : (
    <div className={opts.phone ? "vr-panel phone" : "vr-panel"} data-video-retouch="">
      {loadError ? (
        <>
          <Note>{loadError}</Note>
          <QuietButton onClick={() => setAttempt((n) => n + 1)}>{L("Retry")}</QuietButton>
        </>
      ) : (
        <div className="vr-st">
          <Spinner /> <span className="tx">{L("Loading the video")}</span>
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
    undo: h && h.canUndo && !work ? () => { h.undo(); } : null,
    redo: h && h.canRedo && !work ? () => { h.redo(); } : null,
    reset,
    save,
    download,
  };
};
