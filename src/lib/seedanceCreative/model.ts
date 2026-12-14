// SC1 (2026-12-12, docs/changes/2026-12-12-seedance-creative-sc1.md): the Video Studio's "Seedance creative" engine —
// the owner's Seedance 2.5 Original Creative Video Engine (src/lib/seedance/creativeEngine, his package's four files as
// he wrote them) wired into the app. A clip, her references and any labelled products / props / a scene → Gemini 4 Neon
// (OpenRouter, reasoning effort medium) watches the clip and sees every picture, then writes the Seedance 2.5 prompt with
// the exact @Image1..@ImageN tags (his system prompt, his presets) → his checker → one repair call when it fails. The
// prompt lands in the Studio's bar, to read and edit; Generate is then ONE plain Seedance 2.5 Reference-to-video try with
// those pictures in that order. The clip is NEVER sent to Seedance (his rule: includeSourceVideoRef stays false).
// This file: the write run's outline (the system workflow "Seedance creative · prompt"), its ask read from the run's
// inputs (the worker trusts nothing it is handed), and the llm node's fields from his PreparedLlmRequest. Pure.
// ET2 (2026-12-13, the owner: "seedance prompt is fully written with neon right so we just have to add stuff that neon
// needs to take into consideration and the style"): Generate is ONE run of the system workflow "Seedance creative"
// (scVideoDefinition): the same write steps, then Seedance 2.5 with Neon's prompt — no prompt box, no Write press.

import { buildAssetManifest, resolveDurationSeconds, SEEDANCE_MAX_DURATION_S, SEEDANCE_MIN_DURATION_S } from "@/lib/seedance/creativeEngine/manifest";
import { buildPreparedLlmRequest, DEFAULT_NEON_MODEL } from "@/lib/seedance/creativeEngine/prompt-builder";
import { buildRepairUserMessage, normalizeSeedancePrompt, validateSeedancePrompt } from "@/lib/seedance/creativeEngine/validator";
import type { AppealPreset, AssetManifest, EngineRequest, NamedAssetInput, PhysicsPreset, PreparedLlmRequest, SeedanceRatio, ValidationReport } from "@/lib/seedance/creativeEngine/types";
import type { StepSpec, WorkflowDefinition } from "@/lib/workflows/types";

export const SC_SLUG = "seedance-creative";
export const SC_VERSION = 1;
/** Gemini 4 Neon on OpenRouter, the package's DEFAULT_NEON_MODEL ("google/gemini-4-neon") */
export const SC_NEON = DEFAULT_NEON_MODEL;
/** the video model of the Generate press (his payload contract: Atlas Cloud's Seedance 2.5 Reference-to-video) */
export const SC_VIDEO_MODEL = "bytedance/seedance-2.5/reference-to-video";
/** the longest clip Neon watches (the llm node's cap for a step that says so). LS1 (2026-12-12): longer than Seedance's
 *  own 4–30 s — a clip longer than the Length is condensed into it (scLengthLine), so a 90 s reel can be a 15 s short */
export const SC_CLIP_MAX_S = 120;
/** every picture goes to Neon too, and the llm node sends at most 10 in one message (nodes/llm.ts LLM_MAX_IMAGES) */
export const SC_MAX_IMAGES = 10;
/** the pictures Neon reads at this long edge (labels on packaging legible; the carousel reader's 1536) */
export const SC_EDGE = 1536;
export const SC_STEP = { plan: "plan", write: "write", check: "check", repair: "repair", final: "final", video: "video" } as const;
/** ET2: the one-press run (write + Seedance) */
export const SC_VIDEO_SLUG = "seedance-creative-video";
export const SC_VIDEO_VERSION = 1;

export const PHYSICS_PRESETS: readonly PhysicsPreset[] = ["pronounced", "natural", "subtle"];
export const APPEAL_PRESETS: readonly AppealPreset[] = ["flirty", "sultry", "natural", "candid"];
export const SC_RATIOS: readonly SeedanceRatio[] = ["9:16", "16:9", "4:3", "1:1", "3:4", "21:9", "adaptive"];
/** the kinds of added files besides hers (his NamedAssetInput roles). SC-1L (2026-12-14): the bar sends only
 *  "reference" (Neon works out what each is); product / prop / scene are still read for a request made before */
export type ScItemRole = "reference" | "product" | "prop" | "scene";
/** SC-1L: the sounds Seedance 2.5 takes (it refuses M4A and the rest; nothing is converted) */
export const SC_SOUND_EXT: readonly string[] = ["wav", "mp3"];
export const scSoundOk = (url: string): boolean => SC_SOUND_EXT.includes((/\.([a-z0-9]+)(?:[?#]|$)/i.exec(url)?.[1] ?? "").toLowerCase());
export const SC_LIMITS = { label: 80, usage: 300, note: 2000, look: 2000 } as const;

const RETRY = { on: "transient", times: 1 } as const;
const code = "// runs in src/lib/recipes/seedanceCreative.ts";
const script = (key: string, title: string, inputs: string[], outputs: string[]): StepSpec => ({
  key, kind: "script", title,
  with: { code, ports: { inputs: inputs.map((k) => ({ key: k, type: "any", optional: true })), outputs: outputs.map((k) => ({ key: k, type: "any" })) } },
});
const neonStep = (key: string, title: string): StepSpec => ({
  key, kind: "llm", title,
  with: { model: SC_NEON, system: "His Creative Engine system prompt (buildCreativeEngineSystemPrompt)", parts: [{ text: "The manifest, then each attachment's label and file" }], reasoning: "medium", temperature: 0.45, max_tokens: 8192, maxSeconds: SC_CLIP_MAX_S },
  retry: RETRY, timeoutS: 300,
});

const REQUEST_INPUT = { key: "request", type: "json", widget: "json", label: "The Creative Engine request", required: true, note: "clip, her references, the labelled pictures, the presets (EngineRequest)" } as const;
const WRITE_STEPS: StepSpec[] = [
  script(SC_STEP.plan, "Slots and Neon's request", ["request"], ["manifest", "write", "wordRange"]),
  neonStep(SC_STEP.write, "Gemini 4 Neon writes the prompt"),
  script(SC_STEP.check, "Tags and sections checked", ["text", "manifest", "wordRange"], ["prompt", "ok", "report"]),
  neonStep(SC_STEP.repair, "Gemini 4 Neon fixes what the check found"),
  script(SC_STEP.final, "The prompt", ["first", "second", "manifest", "wordRange"], ["prompt", "ok", "report", "repaired"]),
];

/** the write run: plan (his manifest + Neon's request) → write (Neon) → check (his normalizer + validator) → repair
 *  (Neon once more, only when the check failed) → final (the check again). ET2: no press starts it any more (the bar's
 *  Generate is scVideoDefinition); kept so a run made before reads and continues as it was. */
export const scDefinition: WorkflowDefinition = {
  name: "Seedance creative · prompt",
  slug: SC_SLUG,
  version: SC_VERSION,
  description: "A clip, her references and labelled products / props / a scene → Gemini 4 Neon watches the clip and writes the Seedance 2.5 prompt with @Image1..@ImageN (the Creative Engine's system prompt and presets), checked, repaired once if needed. The clip is never sent to Seedance.",
  inputs: [{ ...REQUEST_INPUT }],
  steps: WRITE_STEPS,
  outputs: [
    { key: "prompt", from: `$steps.${SC_STEP.final}.outputs.prompt` },
    { key: "ok", from: `$steps.${SC_STEP.final}.outputs.ok` },
    { key: "report", from: `$steps.${SC_STEP.final}.outputs.report` },
  ],
};

/** ET2: the Generate press — the write steps, then ONE Seedance 2.5 Reference-to-video call with Neon's prompt and
 *  @Image1..N in his manifest's order (the clip never goes). The paid step is not retried (a lost answer can still be a
 *  billed job — the Seedance built-in's rule); the estimate prices it at the bar's settings (`params`). */
export const scVideoDefinition: WorkflowDefinition = {
  name: "Seedance creative",
  slug: SC_VIDEO_SLUG,
  version: SC_VIDEO_VERSION,
  description: "One press: a clip, her references and labelled products / props / a scene → Gemini 4 Neon watches the clip and writes the Seedance 2.5 prompt with @Image1..@ImageN (the Creative Engine's system prompt and presets), checked, repaired once if needed → Seedance 2.5 Reference-to-video with those pictures in that order. The clip is never sent to Seedance.",
  inputs: [
    { ...REQUEST_INPUT },
    { key: "params", type: "json", widget: "json", label: "Seedance 2.5's settings", required: false, note: "its Atlas schema's, as the bar set them (duration, resolution, ratio …); never the prompt or the pictures" },
  ],
  steps: [
    ...WRITE_STEPS,
    { key: SC_STEP.video, kind: "model", title: "Seedance 2.5 Reference-to-video", with: { model: SC_VIDEO_MODEL, inputs: "$inputs.params", budget: { duration: SEEDANCE_MAX_DURATION_S } }, timeoutS: 5400 },
  ],
  outputs: [
    { key: "video", from: `$steps.${SC_STEP.video}.outputs.video` },
    { key: "prompt", from: `$steps.${SC_STEP.final}.outputs.prompt` },
  ],
};

/** Seedance's fields the run writes itself (never the bar's) */
export const SC_VIDEO_OWN: readonly string[] = ["model", "prompt", "reference_images", "reference_videos", "reference_audios"];
/** ET2: Seedance's settings as the bar sends them → the plain values the run passes on (its schema's names; no prompt,
 *  no files: the pictures come from the manifest), or why not. Pure. */
export function readScVideoParams(raw: unknown): { params: Obj } | { error: string } {
  if (raw === undefined || raw === null) return { params: {} };
  if (!isObj(raw)) return { error: "Seedance's settings must be an object." };
  const out: Obj = {};
  for (const [k, v] of Object.entries(raw)) {
    if (SC_VIDEO_OWN.includes(k) || v === null || v === undefined || v === "") continue;
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,40}$/.test(k)) return { error: `"${k.slice(0, 40)}" is not one of Seedance's settings.` };
    const plain = typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v)) || (typeof v === "string" && v.length <= 200 && !/^(https?:|data:|asset:)/i.test(v.trim()));
    if (!plain) return { error: `Seedance's ${k} must be a plain value.` };
    out[k] = v;
  }
  if (Object.keys(out).length > 30) return { error: "Too many Seedance settings." };
  return { params: out };
}
/** ET2: why Neon's prompt does not go to Seedance (null: it goes) — the Generate press's old rule, now checked in the
 *  run: a prompt, and no tag the bar has no picture for. Pure. */
export function scVideoStop(f: { prompt: string; report: ValidationReport | null }): string | null {
  if (!f.prompt.trim()) return "Neon gave no prompt. Nothing was sent to Seedance.";
  const unknown = f.report?.unknownSlots ?? [];
  if (unknown.length) return `Neon's prompt names ${unknown.join(", ")}, which ${unknown.length > 1 ? "are" : "is"} not in the bar. Nothing was sent to Seedance; press Generate again.`;
  return null;
}

// ── the request, read (the worker's and the golden's) ────────────────────────────────────────────────────────────
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const longText = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** the request as the bar sends it → his EngineRequest (only what he defines; the clip never goes to Seedance), or why
 *  not. `isOwnUrl`: every file must be one of the account's own (the llm node refuses anything else anyway). Pure. */
export function readScRequest(raw: unknown, isOwnUrl: (u: unknown) => boolean): EngineRequest | { error: string } {
  if (!isObj(raw)) return { error: "The request is missing." };
  const clip = raw.sourceVideo;
  if (typeof clip !== "string" || !isOwnUrl(clip)) return { error: "The clip must be one of your own videos." };
  const meta = isObj(raw.sourceMeta) ? raw.sourceMeta : {};
  const seconds = num(meta.durationSeconds);
  if (!seconds || seconds <= 0) return { error: "The clip's length was not read." };
  if (seconds > SC_CLIP_MAX_S + 0.5) return { error: `The clip is ${Math.round(seconds)} s: Neon watches at most ${SC_CLIP_MAX_S} s. Trim it first.` };
  const width = num(meta.width);
  const height = num(meta.height);
  const m = isObj(raw.model) ? raw.model : {};
  const pic = (v: unknown, what: string): string | null | { error: string } => {
    if (v === undefined || v === null || v === "") return null;
    return typeof v === "string" && isOwnUrl(v) ? v : { error: `${what} must be one of your own pictures.` };
  };
  const face = pic(m.face, "Her face");
  if (!face) return { error: "Her face picture is missing." };
  if (typeof face !== "string") return face;
  const opt: Record<"expressions" | "body" | "outfit", string | null> = { expressions: null, body: null, outfit: null };
  for (const k of ["expressions", "body", "outfit"] as const) {
    const v = pic(m[k], k === "outfit" ? "The outfit" : `Her ${k}`);
    if (v && typeof v !== "string") return v;
    opt[k] = v;
  }
  const named = (list: unknown, roles: readonly NonNullable<NamedAssetInput["role"]>[], what: string): NamedAssetInput[] | { error: string } => {
    const out: NamedAssetInput[] = [];
    for (const x of Array.isArray(list) ? list : []) {
      if (!isObj(x)) continue;
      if (typeof x.uri !== "string" || !isOwnUrl(x.uri)) return { error: `${what} must be your own files.` };
      const role = roles.includes(x.role as NonNullable<NamedAssetInput["role"]>) ? (x.role as NamedAssetInput["role"]) : roles[0];
      // SC-1L: a video or a sound is only ever an added reference (Seedance gets it as @VideoN / @AudioN)
      const kind = (x.kind === "video" || x.kind === "audio") && role === "reference" ? x.kind : undefined;
      if (kind === "audio" && !scSoundOk(x.uri)) return { error: "Seedance 2.5 takes WAV or MP3 sounds only. Convert the sound first." };
      const usage = text(x.usage, SC_LIMITS.usage);
      out.push({ uri: x.uri, label: text(x.label, SC_LIMITS.label), role, ...(kind ? { kind } : {}), ...(usage ? { usage } : {}) });
    }
    return out;
  };
  const extras = named(m.extras, ["character_extra"], "Her extra pictures");
  if (!Array.isArray(extras)) return extras;
  const assets = named(raw.assets, ["reference", "product", "prop", "scene"], "The references");
  if (!Array.isArray(assets)) return assets;
  const o = isObj(raw.options) ? raw.options : {};
  const physics = PHYSICS_PRESETS.includes(o.physics as PhysicsPreset) ? (o.physics as PhysicsPreset) : "pronounced";
  const appeal = APPEAL_PRESETS.includes(o.appeal as AppealPreset) ? (o.appeal as AppealPreset) : "flirty";
  const d = num(o.duration);
  const duration = d === null ? "auto" : Math.min(Math.max(Math.round(d), SEEDANCE_MIN_DURATION_S), SEEDANCE_MAX_DURATION_S);
  const ratio = SC_RATIOS.includes(o.ratio as SeedanceRatio) ? (o.ratio as SeedanceRatio) : "auto";
  const note = longText(o.note, SC_LIMITS.note);
  const look = longText(m.look, SC_LIMITS.look);
  const req: EngineRequest = {
    sourceVideo: clip,
    sourceMeta: { durationSeconds: seconds, ...(width && height ? { width, height } : {}) },
    model: { face, ...opt, extras, ...(look ? { look } : {}) },
    assets,
    // his defaults, as he set them (language English, audio auto, no background music, Neon at medium); the clip stays
    // out of Seedance whatever is sent
    options: { physics, appeal, ...(note ? { note } : {}), duration, ratio, includeSourceVideoRef: false, llmModel: SC_NEON, reasoningEffort: "medium", autoRepair: true },
  };
  try {
    const n = buildAssetManifest(req).images.length;
    if (n > SC_MAX_IMAGES) return { error: `${n} pictures: Neon sees at most ${SC_MAX_IMAGES} in one call. Take some out.` };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  return req;
}

// ── LS1: the Length (the bar's slider = Seedance's duration) ───────────────────────────────────────────────────────
/** the video is shorter than the clip: Neon condenses it (a second of rounding is no condensing) — the write run's line
 *  and the bar's tag read the same rule. Pure. */
export const isCondensed = (clipSeconds: number, target: number): boolean => clipSeconds > 0 && target > 0 && target < clipSeconds - 1;
/** the line Neon is given when the video is shorter than the clip (the owner, 12-12: "if we slide it down, then Neon will
 *  summarize this video into like a more compact version"); null when the Length is the clip's (a second of rounding
 *  is no condensing). Pure. */
export function scLengthLine(clipSeconds: number, target: number): string | null {
  if (!isCondensed(clipSeconds, target)) return null;
  return `LENGTH: the source clip runs ${clipSeconds.toFixed(1)}s, but the Seedance video is ${target}s. Condense the whole clip into a compact ${target}-second version: keep its hook, its story and its key beats in their original order, shorten or merge the rest, keep its style (one take or cuts) and spread the timeline over 0.0s – ${target}.0s. Do not just copy the first ${target} seconds.`;
}
/** the request with the Length's line before the owner's note (his "USER CREATIVE DIRECTION" block carries both).
 *  Pure. */
export function withLengthLine(req: EngineRequest): EngineRequest {
  const seconds = req.sourceMeta?.durationSeconds ?? 0;
  const line = scLengthLine(seconds, resolveDurationSeconds(req.options?.duration, req.sourceMeta));
  if (!line) return req;
  const note = req.options?.note?.trim();
  return { ...req, options: { ...req.options, note: note ? `${line}\n\n${note}` : line } };
}

// ── the llm node's fields (his providers.ts message, as the app's llm node takes it) ────────────────────────────────
/** his PreparedLlmRequest → the llm node's fields: the system prompt; the user message = the manifest text, then each
 *  attachment's "[ATTACHMENT <tag> — <label>]" line followed by its file (the clip, @Image1..N) — the order his
 *  buildOpenRouterUserParts sends; reasoning effort, temperature and max_tokens as he set them. Pure. */
export function neonFields(llm: PreparedLlmRequest): Obj {
  const parts: Obj[] = [{ text: llm.userTextPreamble }];
  for (const a of llm.attachments) {
    parts.push({ text: `[ATTACHMENT ${a.tag} — ${a.label}]` });
    parts.push({ file: a.uri, kind: a.kind, ...(a.kind === "image" ? { image: { edge: SC_EDGE } } : {}) });
  }
  return {
    model: llm.model,
    system: llm.system,
    parts,
    reasoning: llm.reasoningEffort,
    temperature: llm.temperature,
    max_tokens: llm.maxTokens,
    maxSeconds: SC_CLIP_MAX_S,
  };
}

/** the plan step: his manifest and Neon's request, from the run's request. Throws the words when the request is not
 *  one (the step fails with them, nothing is paid). Pure. */
export function scPlanOf(i: { request?: unknown }, isOwnUrl: (u: unknown) => boolean): { manifest: AssetManifest; write: Obj; wordRange: [number, number] } {
  const read = readScRequest(i.request, isOwnUrl);
  if ("error" in read) throw new Error(read.error);
  const req = withLengthLine(read);
  const manifest = buildAssetManifest(req);
  const built = buildPreparedLlmRequest(req, manifest, req.sourceMeta!);
  return { manifest, write: neonFields(built.llmRequest), wordRange: built.wordRange };
}

/** a check: his normalizer, then his validator. Pure. */
export function scCheckOf(i: { text?: unknown; manifest?: unknown; wordRange?: unknown }): { prompt: string; ok: boolean; report: ValidationReport } {
  const prompt = normalizeSeedancePrompt(typeof i.text === "string" ? i.text : "");
  const range = Array.isArray(i.wordRange) && i.wordRange.length === 2 ? (i.wordRange as [number, number]) : undefined;
  const report = validateSeedancePrompt(prompt, i.manifest as AssetManifest, range);
  return { prompt, ok: report.ok, report };
}

/** the repair call: the first call's fields with his repair message last (his CLI sends it as a second user turn after
 *  the answer; the llm node takes one user turn, and his message carries the previous prompt whole). Pure. */
export function scRepairOf(write: Obj, check: { prompt: string; report: ValidationReport }, manifest: AssetManifest): Obj {
  const parts = Array.isArray(write.parts) ? write.parts : [];
  return { ...write, parts: [...parts, { text: buildRepairUserMessage(check.prompt, check.report, manifest) }] };
}

// ── the Write press's price (shown on its button; OpenRouter bills the account's own key) ─────────────────────────
/** Gemini 4 Neon's list price per million tokens (OpenRouter, 12-12), when the live list was not read */
export const SC_NEON_PRICE = { prompt: 3, completion: 15 } as const;
/** ≈ tokens: his system prompt + the manifest, a second of clip (frames + sound), a picture at 1536, what Neon writes
 *  (thinking at effort medium + the prompt) */
const SC_TOKENS = { base: 7_000, perSecond: 300, perImage: 1_100, perSoundSecond: 32, out: 4_000 } as const;
/** ≈ one Write: one Neon call (a repair, only when the check fails, is a second). SC-1L: Neon also watches the
 *  reference videos and hears the reference sounds (`videoSeconds`, `soundSeconds`: theirs in all). Pure. */
export function scWriteUsd(o: { seconds: number | null; images: number; videoSeconds?: number; soundSeconds?: number; pricing?: { prompt: number; completion: number } | null }): number {
  const p = o.pricing ?? SC_NEON_PRICE;
  const tin =
    SC_TOKENS.base +
    Math.max(0, Math.min(SC_CLIP_MAX_S, o.seconds ?? SC_CLIP_MAX_S)) * SC_TOKENS.perSecond +
    Math.max(0, o.images) * SC_TOKENS.perImage +
    Math.max(0, o.videoSeconds ?? 0) * SC_TOKENS.perSecond +
    Math.max(0, o.soundSeconds ?? 0) * SC_TOKENS.perSoundSecond;
  return (tin * p.prompt + SC_TOKENS.out * p.completion) / 1e6;
}
