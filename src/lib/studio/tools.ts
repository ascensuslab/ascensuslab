// The Studio's tools as engines (CSW3, 2026-12-01 — the Character swap handoff, section 6): Keyframe, Cut-out, Depth
// map and Prompt are picks of the Engine menu ("tool:<key>" in the page's draft). The page stays; the bar asks for
// what the tool needs; what it makes is a try like any other. Cut-out, Depth map and Prompt are this morning's
// helper runs (one-step runs stamped params.studio.page "helper", src/lib/studio/helperTools.ts and helper.ts); Keyframe
// is free and makes no run (POST /api/blueprints/frame), so its tries are kept in the browser. DT1: Draw (shapes and
// marks on a picture, saved as a new picture: an upload, free, no run) is the fifth; its tries are kept in the browser
// too (lib/studio/draw.ts). ED1 (2026-12-21): Edit — the Lightbox's retouch (body, mesh, skin; a picture or a video) as
// the sixth: its tries (the saved edits, each a new output) are kept in the browser too (lib/studio/edit.ts). Pure.

import { PICTURE_READER_USD } from "@/lib/llm-models";
import { CUTOUT, DEPTH, type ImageToolSpec } from "@/lib/studio/helperTools";
import { DEFAULT_MODEL, type StudioPic } from "@/lib/studio/play";
import { isSessionId } from "@/lib/studio/session";
import { readOrigin, type Origin } from "@/lib/originals";

export type ToolKey = "keyframe" | "cutout" | "depth" | "neon" | "draw" | "edit";
export const TOOL_KEYS: readonly ToolKey[] = ["keyframe", "cutout", "depth", "neon", "draw", "edit"];
export const toolId = (k: ToolKey) => `tool:${k}`;
/** the tool an engine id names ("tool:cutout" → "cutout"), else null */
export function toolKeyOf(id: string | null | undefined): ToolKey | null {
  const m = /^tool:(keyframe|cutout|depth|neon|draw|edit)$/.exec(id ?? "");
  return m ? (m[1] as ToolKey) : null;
}
export const isToolEngine = (id: string | null | undefined): boolean => toolKeyOf(id) !== null;
/** the tools that are free and make no run: their tries are kept in the browser (Keyframe's frames, Draw's pictures,
 *  Edit's saved edits) */
export const isBrowserTool = (k: ToolKey | null | undefined): k is "keyframe" | "draw" | "edit" => k === "keyframe" || k === "draw" || k === "edit";

export const TOOL_NAME: Readonly<Record<ToolKey, string>> = { keyframe: "Keyframe", cutout: "Cut-out", depth: "Depth map", neon: "Prompt", draw: "Draw", edit: "Edit" };
/** the picture tools' specs (this morning's: their models, the default first) */
export const IMAGE_TOOL_SPEC: Readonly<Record<"cutout" | "depth", ImageToolSpec>> = { cutout: CUTOUT, depth: DEPTH };
/** the price shown on the tool's button (the handoff's section 10; the app's estimate replaces it once read) */
export const TOOL_PRICE: Readonly<Record<ToolKey, number>> = { keyframe: 0, cutout: 0.02, depth: 0.002, neon: PICTURE_READER_USD, draw: 0, edit: 0 };
/** the tool's one black button */
export const TOOL_VERB: Readonly<Record<ToolKey, string>> = { keyframe: "Take this frame", cutout: "Cut out", depth: "Make the depth map", neon: "Write", draw: "Save", edit: "Save as new" };

/** a run's params.studio → the tool that made it (this morning's helper stamps: tool "prompt" is Prompt) */
export function toolOfStamp(v: unknown): ToolKey | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (o.page !== "helper") return null;
  return o.tool === "cutout" ? "cutout" : o.tool === "depth" ? "depth" : o.tool === "prompt" ? "neon" : null;
}

// ── Keyframe's tries: free, no run — kept in the browser, numbered with the rest ──
export type FrameTry = {
  /** "frame:<uuid>" */
  id: string;
  /** when it was taken (ms) */
  at: number;
  /** the frame, full size, on our storage */
  url: string;
  /** OG1: `origin` = the Trending original the reel is (its frame counts against it) */
  reel: { url: string; label: string; from: string; origin?: Origin };
  /** the time in the reel, its length (s) */
  time: number;
  length: number;
  /** SS1: the Studio session it was taken in (none = from before sessions) */
  session?: string | null;
};
export const FRAME_TRIES_MAX = 40;
export const isFrameTry = (id: string) => id.startsWith("frame:");

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const isUrl = (v: unknown): v is string => typeof v === "string" && /^https?:\/\//.test(v);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

export function readFrameTries(v: unknown): FrameTry[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter(isObj)
    .flatMap((f): FrameTry[] => {
      const r = isObj(f.reel) ? f.reel : null;
      const at = num(f.at);
      const time = num(f.time);
      if (typeof f.id !== "string" || !isFrameTry(f.id) || !isUrl(f.url) || !r || !isUrl(r.url) || at === null || time === null) return [];
      return [{ id: f.id, at, url: f.url, reel: { url: r.url, label: str(r.label, 120), from: str(r.from, 120), ...originOf(r.origin) }, time, length: num(f.length) ?? 0, session: isSessionId(f.session) ? f.session : null }];
    })
    .slice(0, FRAME_TRIES_MAX);
}

/** "0:04.00" — a time to a hundredth (Keyframe) */
export function hundredthClock(s: number): string {
  const t = Math.max(0, Math.round(s * 100) / 100);
  const m = Math.floor(t / 60);
  return `${m}:${(t - m * 60).toFixed(2).padStart(5, "0")}`;
}
/** "0:08.6" — a reel's length to a tenth */
export function lengthClock(s: number): string {
  const t = Math.max(0, Math.round(s * 10) / 10);
  const m = Math.floor(t / 60);
  return `${m}:${(t - m * 60).toFixed(1).padStart(4, "0")}`;
}
/** the frame's number and the reel's count at 30 fps ("Frame 120 of 258") */
export const FPS = 30;
export const frameNo = (t: number) => Math.floor(Math.max(0, t) * FPS + 1e-6);
export const frameCount = (len: number) => Math.max(1, Math.round(len * FPS));

/** a frame as a picture for the bar */
export const framePic = (f: FrameTry, no: number | null): StudioPic => ({ url: f.url, kind: "image", label: `Frame ${hundredthClock(f.time)}`, from: no ? `Try ${no}` : "Keyframe", ...originOf(f.reel.origin) });
/** OG1: a picture's `origin` as a spread — `{ origin }` when it is one, else nothing */
export const originOf = (v: unknown): { origin?: Origin } => {
  const origin = readOrigin(v);
  return origin ? { origin } : {};
};

// ── where a result goes next ──
/** the plain model used last (Use as a picture, Use as the prompt) — Seedream 5.5 Edit if none */
export const LAST_PLAIN_KEY = "studio-play:last-plain:v1";
export const FALLBACK_PLAIN = DEFAULT_MODEL;

/** the place for Neon's words in a prompt or a template */
export const NEON_SLOT = "{{neon}}";
/** Neon's words into a prompt: in the place for them when it has one (or in place of the words put there last time),
 *  else in place of the prompt */
export function promptWithWords(prompt: string, words: string, last: string | null): string {
  const w = words.trim();
  if (prompt.includes(NEON_SLOT)) return prompt.replace(NEON_SLOT, w);
  if (last && last.trim() && prompt.includes(last.trim())) return prompt.replace(last.trim(), w);
  return w;
}

/** a word count ("176 words") */
export const wordCount = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;
