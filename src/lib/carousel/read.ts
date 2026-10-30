// Carousels — the reading (docs/CAROUSELS.md §1, PLAN.md "The flow" step 3). SERVER ONLY.
// ONE Gemini call per photo (make_carousels.py ask_gemini): the photo's facts (shot, face_visible,
// face_notes, holding, framing, keep, left_panel / right_panel) AND n pose sentences per chosen
// style. One user message: the merged prompt's text, then the photo as a JPEG data URL, long side
// 1536 (carousel_prompts.py data_uri). Temperature 0.4, reasoning off (the script sends none), the
// strict json_schema of prompts.ts (the script asked for json_object; chatJson speaks json_schema
// only). One retry on a transient failure, never on a refusal. A `now`-only plan reads with ANALYSE
// alone (mergedPrompt([], n)) and gets no `poses`.
// The answer is checked here — a bad shape is a 502, nothing is guessed; fewer poses than asked is
// NOT a bad shape (only those slides fail, start.ts). The usd is OpenRouter's usage.cost — on the user's own key (PK1).

import { MODELS } from "@/lib/llm-models";
import { chatJson, type ChatErr } from "@/lib/openrouter";
import { WanMediaError, prepImageForLlm } from "@/lib/wan/media";
import { isFaceVisible } from "./types";
import { ANALYSIS_SCHEMA_NAME, analysisJsonSchema, mergedPrompt, type Analysis, type PoseStyle, type Poses } from "./prompts";

/** the long side of the photo as the reader gets it (make_carousels.py: im.thumbnail((1536, 1536))) */
export const READ_EDGE = 1536;
/** docs/CAROUSELS.md: "temperature 0.4" */
export const READ_TEMPERATURE = 0.4;
const CALL_TIMEOUT_MS = 120_000;

export type ReadPhotoResult =
  | { ok: true; analysis: Analysis; poses: Poses; usd: number; model: string }
  | { ok: false; error: string; status: number; refused?: boolean };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const isStrList = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The reader's JSON → { analysis, poses }, or the reason it is the wrong shape. Pure. */
export function checkReading(
  data: unknown,
  styles: readonly PoseStyle[],
): { ok: true; analysis: Analysis; poses: Poses } | { ok: false; error: string } {
  if (!isObj(data)) return { ok: false, error: "the answer is not a JSON object" };
  if (!isFaceVisible(data.face_visible)) return { ok: false, error: `face_visible is ${JSON.stringify(data.face_visible)}` };
  for (const k of ["shot", "face_notes", "holding", "framing"] as const) {
    if (typeof data[k] !== "string") return { ok: false, error: `${k} is not a string` };
  }
  if (!isStrList(data.keep)) return { ok: false, error: "keep is not a list of strings" };
  for (const k of ["left_panel", "right_panel"] as const) {
    if (data[k] !== undefined && data[k] !== null && typeof data[k] !== "string") return { ok: false, error: `${k} is not a string` };
  }
  const poses: Poses = {};
  const uniq = [...new Set(styles)];
  if (uniq.length) {
    if (!isObj(data.poses)) return { ok: false, error: "poses is missing" };
    for (const s of uniq) {
      const list = data.poses[s];
      if (!isStrList(list)) return { ok: false, error: `poses.${s} is not a list of strings` };
      poses[s] = [...list];
    }
  }
  const txt = (v: unknown) => (typeof v === "string" ? v : "");
  const revealOf = (v: unknown) => (typeof v === "string" ? v : null);
  const analysis: Analysis = {
    shot: data.shot as string,
    face_visible: data.face_visible,
    face_notes: data.face_notes as string,
    holding: data.holding as string,
    framing: data.framing as string,
    keep: [...data.keep],
    left_panel: txt(data.left_panel),
    right_panel: txt(data.right_panel),
    reveal_left: revealOf(data.reveal_left),
    reveal_right: revealOf(data.reveal_right),
  };
  return { ok: true, analysis, poses };
}

/** Read one photo (see the header). `src` = an own-storage URL, or its bytes already fetched (the
 *  start flow fetches the photo once for the reading and the Atlas upload). `styles` = the plan's
 *  pose styles (no `now`); `perStyle` = poses asked per style (start.ts passes readCount(plan): the
 *  largest count among the plan's pose styles — each style uses its own first n). Never throws. */
export async function readPhoto(
  src: string | Buffer,
  styles: PoseStyle[],
  perStyle: number,
  opts: { deadlineMs: number; model?: string; /** PK1: the acting user's own OpenRouter key */ key: string },
): Promise<ReadPhotoResult> {
  const deadline = opts.deadlineMs;
  let dataUrl: string;
  try {
    dataUrl = await prepImageForLlm(src, { what: "The photo", edge: READ_EDGE });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: msg, status: e instanceof WanMediaError ? 400 : 502 };
  }
  const model = opts.model ?? MODELS.carouselRead; // the workflows' llm node may pick another (2026-10-07 glue)
  const once = () =>
    chatJson<unknown>({
      key: opts.key,
      model,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: mergedPrompt(styles, perStyle) },
            { type: "image_url", image_url: { url: dataUrl } },
          ],
        },
      ],
      temperature: READ_TEMPERATURE,
      responseFormat: { name: ANALYSIS_SCHEMA_NAME, schema: analysisJsonSchema(styles, perStyle) },
      timeoutMs: Math.max(5_000, Math.min(CALL_TIMEOUT_MS, deadline - Date.now())),
    });
  let r = await once();
  if (!r.ok && r.transient && !r.refused && deadline - Date.now() > 30_000) {
    await pause(2000);
    r = await once();
  }
  if (!r.ok) {
    const err = r as ChatErr;
    if (err.refused) return { ok: false, error: "Gemini declined to read this photo", status: 422, refused: true };
    return { ok: false, error: err.error, status: err.status === 500 ? 500 : 502 };
  }
  const checked = checkReading(r.data, styles);
  if (!checked.ok) return { ok: false, error: `the reading came back in the wrong shape (${checked.error})`, status: 502 };
  return { ok: true, analysis: checked.analysis, poses: checked.poses, usd: Math.round(r.usage.usd * 1e6) / 1e6, model };
}
