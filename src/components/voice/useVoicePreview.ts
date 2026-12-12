"use client";

// VP1 (2026-12-12, docs/VOICE.md "Hear her voice"): the page's ONE voice preview player — a click on a voice's orb plays
// that voice's free sample (lib/voice/preview.ts previewSourceOf: the agency's ~5 s file), a second click stops it, and a
// click on another orb switches to it. It takes the page's one-at-a-time slot (onePlayer.ts): a voice tile or a line that
// starts pauses the preview, and the preview pauses them. One <audio> made on the first click, at the app's one volume
// (followVolume). The agency's host sends no CORS headers: no Web Audio here, the orb keeps the kit's speech motion.
import { useEffect, useSyncExternalStore } from "react";
import { followVolume } from "@/lib/ui/volume";
import { nextPreview } from "@/lib/voice/preview";
import { claimPlayback, releasePlayback } from "./onePlayer";

type State = { key: string | null; loading: boolean; failed: ReadonlySet<string> };

let state: State = { key: null, loading: false, failed: new Set() };
let audio: HTMLAudioElement | null = null;
const subs = new Set<() => void>();

function set(p: Partial<State>) {
  state = { ...state, ...p };
  subs.forEach((f) => f());
}
function subscribe(f: () => void) {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
}

function player(): HTMLAudioElement {
  if (audio) return audio;
  const a = new Audio();
  a.preload = "none";
  followVolume(a as unknown as HTMLVideoElement);
  // a switch to another voice pauses and starts again at once (paused is false again by the time `pause` arrives): ignored
  const stopped = () => {
    if (!a.paused) return;
    releasePlayback(a);
    if (state.key || state.loading) set({ key: null, loading: false });
  };
  a.addEventListener("playing", () => {
    if (state.loading) set({ loading: false });
  });
  a.addEventListener("pause", stopped);
  a.addEventListener("ended", stopped);
  a.addEventListener("error", () => {
    const k = state.key;
    if (!k) return;
    releasePlayback(a);
    set({ key: null, loading: false, failed: new Set(state.failed).add(k) });
  });
  audio = a;
  return a;
}

/** stop the preview (a no-op when none plays) */
export function stopVoicePreview(): void {
  if (audio && !audio.paused) audio.pause();
  else if (state.key) set({ key: null, loading: false });
}

/** a click on the orb of voice `key` (its sample `url`): play it, or stop it when it is the one playing */
export function toggleVoicePreview(key: string, url: string): void {
  const next = nextPreview(state.key, key);
  if (!next) return stopVoicePreview();
  const a = player();
  if (!a.paused) a.pause(); // the voice before stops (its `pause` event is ignored: play() below runs first)
  const failed = new Set(state.failed);
  failed.delete(key);
  set({ key, loading: true, failed });
  if (a.src !== url) a.src = url;
  a.currentTime = 0;
  claimPlayback(a);
  void a.play().catch((e: unknown) => {
    // refused (autoplay rules) or the file failed: the orb goes still; a file the browser can't play is marked (the tip says so)
    if (state.key !== key) return; // a later click took over (its own pause aborted this one)
    releasePlayback(a);
    const broken = e instanceof DOMException && e.name === "NotSupportedError";
    set({ key: null, loading: false, ...(broken ? { failed: new Set(state.failed).add(key) } : {}) });
  });
}

// the orbs on screen per voice: when the last orb of the voice playing goes (its menu closed after a pick keeps the head's
// orb; leaving the page removes them all), the sample stops — never a voice heard with no orb to stop it
const mounted = new Map<string, number>();

/** this voice's preview state: playing (or starting), and whether its last try failed */
export function useVoicePreview(key: string): { playing: boolean; loading: boolean; failed: boolean } {
  const s = useSyncExternalStore(subscribe, () => state, () => state);
  useEffect(() => {
    mounted.set(key, (mounted.get(key) ?? 0) + 1);
    return () => {
      const n = (mounted.get(key) ?? 1) - 1;
      if (n > 0) mounted.set(key, n);
      else {
        mounted.delete(key);
        // after the commit: an orb of the same voice mounted in it (her pick moved to the head) keeps the sample going
        queueMicrotask(() => {
          if (!mounted.has(key) && state.key === key) stopVoicePreview();
        });
      }
    };
  }, [key]);
  const mine = s.key === key;
  return { playing: mine, loading: mine && s.loading, failed: s.failed.has(key) };
}
