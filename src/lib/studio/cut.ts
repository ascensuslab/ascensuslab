// VC1 (2026-12-18, Bartolic: "if the video is like 20 seconds and it's already in inputs, if I right-click it in inputs,
// I'm able to see the video editor and timeline and then just cut it for a shorter duration. Sometimes the models only
// accept 15-second videos"). The pure half of the bar's video cut: the range the editor opens on and keeps (inside the
// clip, CUT_MIN_S … CUT_MAX_S long), the trim route's body, and the bar's input with the cut in its place. The browser
// half: components/studio/play/cut/ (CutPick = the editor, useCutInputs = the Studio's side), the content menu's row
// (contentMenu/inputCut.ts). The cut itself is /api/video/trim (lib/trimServer.ts): a NEW frame-accurate mp4 under the
// account's uploads; the original file is never touched. `npm run video-cut:golden`.

import type { StudioPic } from "./play";
import { lengthClock } from "./tools";

/** the shortest and the longest cut /api/video/trim makes (readVideoTrimBody: 1–30 s) */
export const CUT_MIN_S = 1;
export const CUT_MAX_S = 30;

/** a part of the clip, seconds from its start */
export type CutRange = { start: number; end: number };

/** to a hundredth (what the editor shows, what the route gets) */
const q = (s: number): number => Math.round(s * 100) / 100;
const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/** the longest cut here: CUT_MAX_S, or the place's own limit when it is shorter (a plain model takes ≤ 15 s) */
export const mostOf = (limit: number | null | undefined): number => (limit && limit > 0 ? Math.min(CUT_MAX_S, limit) : CUT_MAX_S);

/** where the editor opens: the whole clip; a clip longer than the place takes (or than a cut can be): its first seconds */
export function firstRange(len: number, limit: number | null | undefined): CutRange {
  if (!(len > 0)) return { start: 0, end: 0 };
  return { start: 0, end: q(Math.min(len, mostOf(limit))) };
}

/** one handle moved to `to`: kept inside the clip, at least CUT_MIN_S (the whole clip when shorter) and at most `most`
 *  from the other handle — which stays where it is */
export function movedRange(r: CutRange, which: "start" | "end", to: number, len: number, most: number = CUT_MAX_S): CutRange {
  const min = Math.min(CUT_MIN_S, len);
  if (which === "start") {
    const start = clamp(to, Math.max(0, r.end - most), r.end - min);
    return { start: q(Math.max(0, start)), end: r.end };
  }
  const end = clamp(to, r.start + min, Math.min(len, r.start + most));
  return { start: r.start, end: q(Math.min(len, end)) };
}

/** the range dragged whole by `by` seconds: its length kept, inside the clip */
export function shiftedRange(r: CutRange, by: number, len: number): CutRange {
  const n = r.end - r.start;
  const start = clamp(r.start + by, 0, Math.max(0, len - n));
  return { start: q(start), end: q(Math.min(len, start + n)) };
}

/** the length of the cut */
export const lengthOf = (r: CutRange): number => q(r.end - r.start);

/** the cut changes the clip (the whole clip = nothing to cut; a twentieth of a second at the end is the clip's own) */
export const cutsSomething = (r: CutRange, len: number): boolean => len > 0 && (r.start >= 0.01 || r.end <= len - 0.05);

/** why Cut is off (null = it can run): nothing read yet, nothing to cut, too short or too long for the route */
export function cutBlocked(r: CutRange, len: number): string | null {
  if (!(len > 0)) return CUT_WORDS.reading;
  if (!cutsSomething(r, len)) return CUT_WORDS.nothing;
  const n = lengthOf(r);
  if (n < CUT_MIN_S - 0.001) return CUT_WORDS.tooShort;
  if (n > CUT_MAX_S + 0.001) return CUT_WORDS.tooLong;
  return null;
}

/** /api/video/trim's body for the cut */
export const trimBodyOf = (url: string, r: CutRange): { url: string; start: number; seconds: number } => ({ url, start: q(r.start), seconds: q(r.end - r.start) });

/** the input with the cut as its file: its words, where it came from, its tick, hers kept; the still is the cut's own */
export function cutPicOf(pic: StudioPic, url: string): StudioPic {
  const out: StudioPic = { ...pic, url };
  delete out.poster;
  return out;
}

/** the bar's pictures with the one at `from` replaced by the cut, where it was (nothing else moves); the same cut twice
 *  is kept once. Unchanged when `from` is not there. */
export function withCut(pics: readonly StudioPic[], from: string, cut: StudioPic): StudioPic[] {
  if (!pics.some((p) => p.url === from)) return [...pics];
  const seen = new Set<string>();
  const out: StudioPic[] = [];
  for (const p of pics) {
    const it = p.url === from ? cut : p;
    if (seen.has(it.url)) continue;
    seen.add(it.url);
    out.push(it);
  }
  return out;
}

export const CUT_WORDS = {
  title: "Cut the video",
  note: "Drag the two handles: the part between them takes the video's place in the bar. The original is kept.",
  start: "Start",
  end: "End",
  length: "Length",
  of: (len: number) => `of ${lengthClock(len)}`,
  limit: (s: number) => `Up to ${Math.round(s)} s here`,
  most: `A cut is ${CUT_MIN_S}–${CUT_MAX_S} s`,
  play: "Play the cut",
  pause: "Pause",
  startHandle: "The cut's start",
  endHandle: "The cut's end",
  range: "The cut: drag it to move it",
  go: "Cut",
  going: "Cutting…",
  free: "Free",
  goTip: "A new video of just this part, on our server (free). The original stays as it is.",
  reading: "Reading the video…",
  nothing: "Drag the start or the end first",
  tooShort: `A cut is at least ${CUT_MIN_S} s`,
  tooLong: `A cut is at most ${CUT_MAX_S} s`,
  done: (s: number) => `Cut to ${lengthClock(s)}`,
  doneDetail: "It took the video's place in the bar.",
  failed: "Not cut",
  gone: "The video is no longer in the bar",
} as const;
