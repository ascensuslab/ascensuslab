// The voice tile's waveform (CH1, 2026-11-05 — opus5-changes/2026-11-05-character-library-voices-ch1/BRIEF.md §2; Daniel:
// "instead make it like a … visual indicator of the voice, not just like the basic play button … a visual representation of
// the voice, so it looks nice"). PURE (no React, no fetch, no Web Audio): the Character page's VoiceTile
// (src/components/characters/VoiceTile.tsx) decodes a sample once and hands its channels here; scripts/characters-ui-golden.mts
// pins every function.
//   peaksOf(samples, n)    a decoded sample (one channel, or every channel) → n RMS buckets, the loudest = 1 (3 decimals);
//                          silence / nothing → n zeros
//   seededBars(id, n)      the pattern drawn when there is nothing to decode (the agency's host sends no CORS headers, a bad
//                          file, the sample not played yet): a smooth pseudo-random envelope seeded from the voice's id —
//                          the same bars for the same voice on every render, never flat (stretched to 0.15…1), another id
//                          another pattern
//   barHeights(v, h, min)  the bars' heights in px (min … h)
//   voiceClock(t, d)       "0:00 / 0:07" (the duration "–:––" until the sample's metadata is read — preload none)
//   canDecodeSample(url)   the sample can be read by fetch (our storage answers CORS for the app's origins); the agency's
//                          media host does not (its preflight answers 204 without Access-Control headers — probed
//                          2026-11-05), so its samples draw the seeded bars and nothing is fetched (no console error)
import { isOwnStorageUrl } from "@/lib/media";

/** the bars of a voice tile */
export const VOICE_BARS = 48;
/** the bars' box (px) and the lowest bar */
export const VOICE_BAR_H = 28;
export const VOICE_BAR_MIN = 3;

const r3 = (x: number): number => Math.round(x * 1000) / 1000;

const isChannels = (s: ArrayLike<number> | readonly ArrayLike<number>[]): s is readonly ArrayLike<number>[] =>
  Array.isArray(s) && s.length > 0 && typeof s[0] !== "number";

/** A decoded sample → `n` RMS buckets over its length (every channel in a bucket counts), normalised so the loudest bucket
 *  is 1 (3 decimals). Nothing to read, or silence → n zeros. A bucket shorter than one sample reads the sample it starts on. */
export function peaksOf(samples: ArrayLike<number> | readonly ArrayLike<number>[], n: number = VOICE_BARS): number[] {
  const count = Math.max(1, Math.floor(Number.isFinite(n) ? n : VOICE_BARS));
  const chans: readonly ArrayLike<number>[] = isChannels(samples) ? samples : [samples as ArrayLike<number>];
  const len = chans.length ? Math.min(...chans.map((c) => c.length)) : 0;
  if (!len) return Array.from({ length: count }, () => 0);
  const rms: number[] = [];
  for (let b = 0; b < count; b++) {
    const from = Math.min(len - 1, Math.floor((b * len) / count));
    const to = Math.min(len, Math.max(from + 1, Math.floor(((b + 1) * len) / count)));
    let sum = 0;
    let k = 0;
    for (const ch of chans) {
      for (let i = from; i < to; i++) {
        const v = Number(ch[i]);
        if (Number.isFinite(v)) sum += v * v;
        k++;
      }
    }
    rms.push(k ? Math.sqrt(sum / k) : 0);
  }
  const max = Math.max(...rms);
  return rms.map((v) => (max > 0 ? r3(v / max) : 0));
}

/** FNV-1a, 32 bits */
function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: a small seeded generator (0 ≤ x < 1) */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The pattern for a voice with nothing decoded (see the header): `n` values in 0.15…1 (3 decimals) from the voice's id —
 *  pseudo-random values smoothed twice (a 1-2-1 average) and mixed with a little of the raw texture, under a speech-like
 *  envelope (up from the start, down at the end), then stretched so the lowest is 0.15 and the highest 1. */
export function seededBars(id: string, n: number = VOICE_BARS): number[] {
  const count = Math.max(1, Math.floor(Number.isFinite(n) ? n : VOICE_BARS));
  const next = seeded(hash32(`voice:${id}`));
  const raw = Array.from({ length: count + 4 }, () => next());
  const smooth = (xs: readonly number[]) => xs.map((_, i) => (xs[Math.max(0, i - 1)] + 2 * xs[i] + xs[Math.min(xs.length - 1, i + 1)]) / 4);
  const soft = smooth(smooth(raw));
  const out = Array.from({ length: count }, (_, i) => {
    const x = (i + 0.5) / count;
    const env = 0.3 + 0.7 * Math.sqrt(Math.sin(Math.PI * x));
    return env * (0.62 * soft[i + 2] + 0.38 * raw[i + 2]);
  });
  const lo = Math.min(...out);
  const hi = Math.max(...out);
  return out.map((v) => r3(hi > lo ? 0.15 + 0.85 * ((v - lo) / (hi - lo)) : 0.6));
}

/** The bars' heights in whole px: a value 0…1 → `min` … `h` (anything outside clamped). */
export function barHeights(values: readonly number[], h: number = VOICE_BAR_H, min: number = VOICE_BAR_MIN): number[] {
  return values.map((v) => Math.round(min + (h - min) * Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0))));
}

/** "0:07" (whole seconds; the lightbox's clockOf rule) */
const clockOf = (seconds: number): string => {
  const s = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** "0:03 / 0:07"; the duration not known yet (nothing loaded — preload none) → "0:00 / –:––". */
export const voiceClock = (t: number, duration: number): string => `${clockOf(t)} / ${duration > 0 && Number.isFinite(duration) ? clockOf(duration) : "–:––"}`;

/** The sample can be fetched and decoded in the browser: a file on our storage (CORS for the app's origins). */
export const canDecodeSample = (url: unknown): url is string => isOwnStorageUrl(url);
