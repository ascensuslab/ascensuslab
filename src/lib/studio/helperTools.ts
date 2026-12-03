// The helper box's picture tools (Create · Studio slice 3, 2026-12-01 — handoff 4b–4d, boards CB-H1, CB-H2): Keyframe
// takes a still out of a reel (on our server, free: POST /api/blueprints/frame, full size, lossless); Cut-out and Depth
// are one picture in, one model, one picture out — each a one-step Studio run on the person's Atlas key, stamped
// params.studio = { v: 1, page: "helper", tool, model, input } (in History, kept out of the Studio feed). Pure.

import { SAM_CUTOUT_MODEL } from "./samCutout";
import type { StudioPic } from "@/lib/studio/play";
import type { Origin } from "@/lib/originals";

export type HelperToolKey = "prompt" | "keyframe" | "cutout" | "depth";
export const HELPER_TOOL_KEYS: readonly HelperToolKey[] = ["prompt", "keyframe", "cutout", "depth"];
export const isHelperToolKey = (v: unknown): v is HelperToolKey => typeof v === "string" && (HELPER_TOOL_KEYS as readonly string[]).includes(v);

/** a tool that runs one model on one picture */
export type ImageToolSpec = {
  key: "cutout" | "depth";
  label: string;
  /** the models it offers (catalog ids and their names), the first the default */
  models: readonly { id: string; name: string }[];
  /** the button before a result, and after one */
  verb: string;
  again: string;
  /** what the result is, in words ("Her cut-out") */
  result: string;
  /** the result's tile shows the checkerboard (a transparent PNG) */
  transparent: boolean;
};

export const CUTOUT: ImageToolSpec = {
  key: "cutout",
  label: "Cut-out",
  models: [
    // 12-02 (the owner): SAM 3 + the free mask cut, first (src/lib/studio/samCutout.ts)
    { id: SAM_CUTOUT_MODEL, name: "SAM 3" },
    { id: "bria/rmbg-2.0/remove-background", name: "Bria RMBG 2.0" },
    { id: "midjourney/v8.2/remove-background", name: "Midjourney V8.2" },
  ],
  verb: "Remove the background",
  again: "Remove the background again",
  result: "The cut-out",
  transparent: true,
};
export const DEPTH: ImageToolSpec = {
  key: "depth",
  label: "Depth",
  models: [{ id: "depth-anything/depth-anything-v2/depth-estimation", name: "Depth Anything V2" }],
  verb: "Make the depth map",
  again: "Make it again",
  result: "The depth map",
  transparent: false,
};
export const IMAGE_TOOLS = { cutout: CUTOUT, depth: DEPTH } as const;

/** what an image tool keeps (per Studio kind, in the browser) and stamps on its run */
export type ToolDraft = { v: 1; model: string; input: StudioPic | null };
export type ToolStamp = { v: 1; page: "helper"; tool: "cutout" | "depth"; model: string; input: { url: string; kind: "image"; origin?: Origin }; samPrompt?: string };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const isUrl = (v: unknown): v is string => typeof v === "string" && /^https?:\/\//.test(v);
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

export const newToolDraft = (spec: ImageToolSpec): ToolDraft => ({ v: 1, model: spec.models[0].id, input: null });

/** a stored draft; anything else → the tool's new draft */
export function readToolDraft(spec: ImageToolSpec, v: unknown): ToolDraft {
  if (!isObj(v) || v.v !== 1) return newToolDraft(spec);
  const model = spec.models.some((m) => m.id === v.model) ? (v.model as string) : spec.models[0].id;
  const i = isObj(v.input) && isUrl(v.input.url) ? v.input : null;
  return { v: 1, model, input: i ? { url: i.url as string, kind: "image", label: str(i.label, 120), from: str(i.from, 120) } : null };
}

/** the run's stamp; `origin` (OG1) = the Trending original the picture is or was made from (the run counts against it) */
export const toolStampOf = (spec: ImageToolSpec, model: string, url: string, samPrompt?: string, origin?: Origin): ToolStamp => ({
  v: 1, page: "helper", tool: spec.key, model, input: { url, kind: "image", ...(origin ? { origin } : {}) }, ...(samPrompt ? { samPrompt } : {}),
});

/** a run's params.studio → its tool and what it ran on; null = not an image tool's run */
export function readToolStamp(v: unknown): ToolStamp | null {
  if (!isObj(v) || v.page !== "helper" || (v.tool !== "cutout" && v.tool !== "depth")) return null;
  const model = str(v.model, 200);
  const url = isObj(v.input) && isUrl(v.input.url) ? v.input.url : null;
  if (!model || !url) return null;
  const samPrompt = str(v.samPrompt, 200).trim();
  return { v: 1, page: "helper", tool: v.tool, model, input: { url, kind: "image" }, ...(samPrompt ? { samPrompt } : {}) };
}

/** Keyframe's tray: the stills taken (full size, on our storage), each with its time */
export type Still = { url: string; at: number };
export type KeyframeDraft = { v: 1; reel: StudioPic | null; stills: Still[] };
export const KEYFRAME_STILLS = 12;

export function readKeyframeDraft(v: unknown): KeyframeDraft {
  if (!isObj(v) || v.v !== 1) return { v: 1, reel: null, stills: [] };
  const r = isObj(v.reel) && isUrl(v.reel.url) ? v.reel : null;
  const stills = (Array.isArray(v.stills) ? v.stills : [])
    .filter(isObj)
    .filter((s) => isUrl(s.url) && typeof s.at === "number" && Number.isFinite(s.at) && s.at >= 0)
    .slice(-KEYFRAME_STILLS)
    .map((s) => ({ url: s.url as string, at: s.at as number }));
  return { v: 1, reel: r ? { url: r.url as string, kind: "video", label: str(r.label, 120), from: str(r.from, 120) } : null, stills };
}

/** "0:04.0" (a tenth of a second) */
export function tenthClock(s: number): string {
  const t = Math.max(0, Math.round(s * 10) / 10);
  const m = Math.floor(t / 60);
  const sec = t - m * 60;
  return `${m}:${sec.toFixed(1).padStart(4, "0")}`;
}

/** a still as a picture for the composer */
export const stillPic = (s: Still): StudioPic => ({ url: s.url, kind: "image", label: `Frame ${tenthClock(s.at)}`, from: "Keyframe" });
