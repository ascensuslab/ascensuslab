"use client";

// ONE volume for the whole app: a level 0–1 and a mute, per browser (localStorage "rs.volume"), default
// { level: 0.3, muted: false }. Every <video> that can play with sound follows it (every VideoStill hover play, the
// lightbox and its Side by side, the Studio's and the Playground's stage). The control is SoundTool in
// src/components/shell/ViewTools.tsx.
//   - useAppVolume()        the current { level, muted } (useSyncExternalStore; the server and the hydration pass draw the
//                           default, the stored one follows at once)
//   - setVolumeLevel / setVolumeMuted / toggleVolumeMuted / stepVolume   the writers (each persists and tells every follower)
//   - ensureAudible()       VP2: a voice's play click turns the sound back on when muted / at 0 (the user asked to hear it)
//   - applyVolume(video)    `video.volume = level; video.muted = muted || level === 0`
//   - followVolume(video)   the video follows every change at once (→ the unfollow); a ref callback's job
//   - audibleOf(v)          whether it plays with sound (not muted, level > 0)
// The first read seeds from the old per-page Sound pref ("rs.trending.sound"): "on" → muted false, "off" → muted true;
// the old key is then removed. Pure parts (readVolume, clampLevel, seedOf) are exported for the goldens.

import { useSyncExternalStore } from "react";

export type AppVolume = { level: number; muted: boolean };

export const VOLUME_KEY = "rs.volume";
/** the old per-page Sound pref — read once to seed the mute, then removed */
export const LEGACY_SOUND_KEY = "rs.trending.sound";
/** the default level */
export const DEFAULT_VOLUME: AppVolume = Object.freeze({ level: 0.3, muted: false }) as AppVolume;
/** the step of the wheel and the arrow keys */
export const VOLUME_STEP = 0.05;

/** 0–1, two decimals (a slider's 0–100 maps 1:1); not a number → the default level */
export function clampLevel(n: unknown): number {
  const v = typeof n === "number" ? n : typeof n === "string" && n.trim() !== "" ? Number(n) : NaN;
  if (!Number.isFinite(v)) return DEFAULT_VOLUME.level;
  return Math.round(Math.min(1, Math.max(0, v)) * 100) / 100;
}

/** the stored value (JSON) → a volume; anything unreadable → null (the caller seeds) */
export function readVolume(raw: string | null): AppVolume | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as unknown;
    if (!o || typeof o !== "object") return null;
    const r = o as { level?: unknown; muted?: unknown };
    return { level: clampLevel(r.level), muted: r.muted === true };
  } catch {
    return null;
  }
}

/** the first run: the old Sound pref seeds the mute ("on" → heard, "off" → muted); none → the default */
export function seedOf(legacy: string | null): AppVolume {
  if (legacy === "on") return { level: DEFAULT_VOLUME.level, muted: false };
  if (legacy === "off") return { level: DEFAULT_VOLUME.level, muted: true };
  return { ...DEFAULT_VOLUME };
}

/** heard at all (not muted, level above 0) */
export const audibleOf = (v: AppVolume): boolean => !v.muted && v.level > 0;

/** "30 %" (the slider's readout) */
export const percentOf = (level: number): number => Math.round(clampLevel(level) * 100);

// ── the store ──
let state: AppVolume = DEFAULT_VOLUME;
let loaded = false;
const listeners = new Set<() => void>();
const videos = new Set<HTMLVideoElement>();

function load(): void {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const stored = readVolume(localStorage.getItem(VOLUME_KEY));
    if (stored) state = stored;
    else {
      state = seedOf(localStorage.getItem(LEGACY_SOUND_KEY));
      localStorage.setItem(VOLUME_KEY, JSON.stringify(state));
    }
    localStorage.removeItem(LEGACY_SOUND_KEY);
  } catch {
    // storage refused (a private window): the default for the visit
  }
}

function set(next: AppVolume): void {
  load();
  const v = { level: clampLevel(next.level), muted: !!next.muted };
  if (v.level === state.level && v.muted === state.muted) return;
  state = v;
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(VOLUME_KEY, JSON.stringify(v));
    } catch {
      // not kept
    }
  }
  for (const el of videos) applyVolume(el, v);
  listeners.forEach((l) => l());
}

/** the current volume (the stored one once read) */
export function getVolume(): AppVolume {
  load();
  return state;
}

export function subscribeVolume(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/** a level 0–1; dragging up from 0 unmutes (a level picked is a level heard) */
export function setVolumeLevel(level: number): void {
  const l = clampLevel(level);
  set({ level: l, muted: l > 0 ? false : getVolume().muted });
}
export function setVolumeMuted(muted: boolean): void {
  set({ ...getVolume(), muted });
}
/** the button's click: mute ↔ unmute (unmuting at level 0 brings the default level back) */
export function toggleVolumeMuted(): void {
  const v = getVolume();
  if (v.muted || v.level === 0) set({ level: v.level > 0 ? v.level : DEFAULT_VOLUME.level, muted: false });
  else set({ ...v, muted: true });
}
/** VP2: a click that asks to HEAR something (a voice's play): muted or at 0 → the sound comes back (level 0 → the default
 *  level), every follower and the Sound control with it. True when it changed anything. */
export function ensureAudible(): boolean {
  const v = getVolume();
  if (audibleOf(v)) return false;
  set({ level: v.level > 0 ? v.level : DEFAULT_VOLUME.level, muted: false });
  return true;
}
/** the wheel / the arrow keys: ± one step (5 %) */
export function stepVolume(dir: 1 | -1): void {
  setVolumeLevel(getVolume().level + dir * VOLUME_STEP);
}

/** the video plays at the app's volume (muted when muted, or at 0) */
export function applyVolume(video: HTMLVideoElement, v: AppVolume = getVolume()): void {
  video.volume = clampLevel(v.level);
  video.muted = !audibleOf(v);
}

/** the video follows every change at once (applied now too) → the unfollow */
export function followVolume(video: HTMLVideoElement): () => void {
  videos.add(video);
  applyVolume(video);
  return () => {
    videos.delete(video);
  };
}

/** a ref callback for a <video>: it follows the app volume while mounted (React 19 runs the returned cleanup) */
export function volumeRef(video: HTMLVideoElement | null): (() => void) | void {
  if (video) return followVolume(video);
}

// the server and the hydration pass draw the default (the stored value never reaches the server's HTML); a script
// without a window (the goldens) reads the module's own state, so a golden can set it
const serverSnapshot = (): AppVolume => (typeof window === "undefined" ? state : DEFAULT_VOLUME);

export function useAppVolume(): AppVolume {
  return useSyncExternalStore(subscribeVolume, getVolume, serverSnapshot);
}
