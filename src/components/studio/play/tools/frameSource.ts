// The reel a frame came from (CSW2 × CSW3, 2026-12-01): a picture tagged "Frame 0:04.00" — a reel's cover frame landed in
// the bar (source/land.ts) or a Keyframe take — keeps its reel here, so its tag's "Pick another frame" opens the bar's
// frame picker (CSW8, frame/FramePick.tsx) on that reel at that time. Kept in the browser (the last 100), as the draft is. CLIENT.

import type { StudioPic } from "@/lib/studio/play";
import { readJson, writeJson } from "./store";

const KEY = "studio-tools:frame-reels:v1";
const MAX = 100;
export type FrameReel = { reel: StudioPic; at: number };
type Row = { frame: string; reel: { url: string; label: string; from: string }; at: number };

const isUrl = (v: unknown): v is string => typeof v === "string" && /^https?:\/\//.test(v);
function rows(): Row[] {
  const v = readJson(KEY);
  if (!Array.isArray(v)) return [];
  return v.filter((r): r is Row => !!r && typeof r === "object" && isUrl((r as Row).frame) && isUrl((r as Row).reel?.url) && Number.isFinite((r as Row).at));
}

/** remember the reel a frame was taken from (at `at` seconds) */
export function rememberReel(frameUrl: string, reel: Pick<StudioPic, "url" | "label" | "from">, at: number): void {
  if (!isUrl(frameUrl) || !isUrl(reel.url)) return;
  const row: Row = { frame: frameUrl, reel: { url: reel.url, label: reel.label, from: reel.from }, at: Math.max(0, at) };
  writeJson(KEY, [row, ...rows().filter((r) => r.frame !== frameUrl)].slice(0, MAX));
}

/** the reel a frame was taken from, else null */
export function reelOfFrame(frameUrl: string): FrameReel | null {
  const r = rows().find((x) => x.frame === frameUrl);
  return r ? { reel: { url: r.reel.url, kind: "video", label: r.reel.label, from: r.reel.from }, at: r.at } : null;
}
