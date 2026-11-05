// The Playground's LLM page /playground/llm/<id> — its pure parts (PV1, 2026-10-30 — Daniel: "do the same thing with
// OpenRouter … everything needs to be reproducible with workflows … we describe the images with an OpenRouter LLM";
// docs/MODELS.md "Providers (PV1)"). No React, no network, no server module (never src/lib/workflows/nodes/llm.ts — it
// carries ffmpeg / sharp): LlmModelPage.tsx and scripts/models-page-golden.mts read these. What lives here:
//   the page's fields (llmPageFields): the llm node's OWN ports for this model (GET /api/workflows?nodes=1&model=<id> —
//     llmShapeFor: pictures only when it reads them, a clip when it watches video, a sound when it hears audio, the
//     response format when it answers to a JSON schema) less LLM_PAGE_HIDDEN (model — the page's; parts, vars,
//     usdOnRow — a workflow's), as the models layer's FieldSpecs — so InputsPanel's panelOf draws them like any model's:
//     `user` the Prompt slot, `system` the first Settings text row, `images` / `video` / `audio` the media groups, the
//     numbers, `seed` the Seed slot, `reasoning` a seg, `response_format` a mono json box;
//   the footer's estimate (llmEstimateLine — llmEstimate.ts's rule on the form's values: "≈ $0.003 a call · on your
//     OpenRouter key"; a free model "free · on your OpenRouter key");
//   a run as a try (llmTryOf — a Playground workflow run + its one llm step's outputs: the text, the JSON, the tokens, the
//     cost, the finish) and its facts line (textFacts — callView's "finish stop · 1210 → 14 tokens · $0.0042").
// The run IS a one-step workflow (src/lib/workflows/oneStep.ts llmDefinition, POST /api/workflows/run-definition).

import type { FieldSpec, LlmEntry } from "@/lib/models/types";
import { estimateLlmCall } from "@/lib/workflows/llmEstimate";
import { fmtCost, type FormValues } from "@/components/models/modelsView";
import { callView } from "@/components/runs/callView";
import { runShortId } from "@/lib/displayIds";
import type { Try } from "@/components/playground/modelPageView";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** the llm node's ports the page never shows: the model (the page's own), a workflow's message parts, {{key}} values and
 *  the cost-on-the-row switch */
export const LLM_PAGE_HIDDEN: readonly string[] = ["model", "parts", "vars", "usdOnRow"];

export const LLM_COPY = {
  onKey: "on your OpenRouter key",
  perCall: "a call",
  free: "free",
  answer: "Answer",
  json: "JSON",
  copy: "Copy",
  copied: "Copied",
  nothingYet: "Nothing yet",
  fillIn: "Write the prompt and press Run.",
  writing: "Writing",
  /** a sound must already be on our storage (the app uploads pictures and clips; a clip's sound is taken too) */
  soundNotOwn: "a sound has to be on your storage — add a clip (its sound is used) or a link from your storage",
  /** the missing key (runSheetView.noProviderKey's words for OpenRouter) */
  noKey: "No OpenRouter key saved · add one in Settings › Keys",
} as const;

/** Why Run cannot go, in the model page's order (modelsView.blockedReasons' words): Fill in <labels> · Uploading · No
 *  OpenRouter key saved (the shell's OpenRouter key state: false = none; null = unknown, not blocked) */
export function llmBlockedReasons(s: { missing: readonly string[]; uploading?: boolean; keySaved: boolean | null }): string[] {
  const out: string[] = [];
  if (s.missing.length) out.push(`Fill in ${s.missing.join(", ")}`);
  if (s.uploading) out.push("Uploading · Run once it’s up");
  if (s.keySaved === false) out.push(LLM_COPY.noKey);
  return out;
}

const FIELD_KEYS = [
  "name", "label", "description", "kind", "required", "default", "nullable", "options", "min", "max", "step", "accept",
  "minItems", "maxItems", "itemObject", "advanced", "maxLength", "hidden", "forced",
] as const;
const FIELD_KINDS = new Set(["text", "textarea", "integer", "number", "boolean", "select", "slider", "upload", "uploads", "json"]);

/** The page's fields from the llm node's ports for the model (the shaped node's `inputs` — FieldSpec + widget, the hidden
 *  ones already out): LLM_PAGE_HIDDEN left out, a {{key}} value port too, the clip's length cap (`maxSeconds`) unless the
 *  model watches video, each as a plain FieldSpec (the widget hint and dependsOn dropped). Order kept. */
export function llmPageFields(ports: readonly Obj[]): FieldSpec[] {
  const out: FieldSpec[] = [];
  const watches = ports.some((p) => isObj(p) && p.name === "video");
  for (const p of ports) {
    if (isObj(p) && p.name === "maxSeconds" && !watches) continue;
    if (!isObj(p) || typeof p.name !== "string" || !FIELD_KINDS.has(String(p.kind))) continue;
    if (LLM_PAGE_HIDDEN.includes(p.name) || p.hidden === true || /^\{\{.*\}\}$/.test(String(p.label ?? ""))) continue;
    const f = Object.fromEntries(FIELD_KEYS.flatMap((k) => (p[k] !== undefined ? [[k, p[k]]] : []))) as FieldSpec;
    out.push({ ...f, label: typeof f.label === "string" && f.label ? f.label : f.name, description: typeof f.description === "string" ? f.description : "", required: f.required === true });
  }
  return out;
}

const strLen = (v: unknown) => (typeof v === "string" ? v.length : 0);
const numOf = (v: unknown): number | undefined => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? n : undefined;
};
const listLen = (v: unknown) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && x).length : typeof v === "string" && v ? 1 : 0);
/** the llm node's estimate rule for a sound (nodes/llm.ts — ≈ 2 min of audio at 32 tokens a second, priced as text) */
const AUDIO_EST_CHARS = 120 * 32 * 4;
/** an unmeasured clip is priced at the longest the step takes (the node's 14 s, or its maxSeconds) */
const CLIP_EST_SECONDS = 14;

/** one call's estimate from the form's values (llmEstimate.ts — the node's own rule), USD */
export function llmEstimateUsd(entry: Pick<LlmEntry, "name" | "free" | "pricing">, values: FormValues): number {
  return estimateLlmCall(entry, {
    promptChars: strLen(values.system) + strLen(values.user) + (listLen(values.audio) ? AUDIO_EST_CHARS : 0),
    images: listLen(values.images),
    videoSeconds: listLen(values.video) ? (numOf(values.maxSeconds) ?? CLIP_EST_SECONDS) : 0,
    maxTokens: numOf(values.max_tokens),
  }).usd;
}
/** The footer's estimate: "≈ $0.003 a call · on your OpenRouter key"; a free model: "free · on your OpenRouter key". */
export function llmEstimateLine(entry: Pick<LlmEntry, "name" | "free" | "pricing">, values: FormValues): string {
  if (entry.free) return `${LLM_COPY.free} · ${LLM_COPY.onKey}`;
  return `≈ ${fmtCost(llmEstimateUsd(entry, values))} ${LLM_COPY.perCall} · ${LLM_COPY.onKey}`;
}

/** a Playground workflow run (workflow_runs — params.source "playground") as the page reads it */
export type LlmRunRow = { id: string; status: string; created_at: string; finished_at?: string | null; inputs?: Obj | null; error?: string | null; params?: Obj | null };
/** its one llm step (workflow_steps) */
export type LlmStepRow = { run_id: string; key: string; status: string; outputs?: Obj | null; usd?: number | null; error?: string | null; finished_at?: string | null };

/** A run of this model (and its step) → the try the strip and the stage show: the text, the JSON, the tokens, the cost
 *  (the step's own usd), the finish; its state from the run; a running one has no text yet. */
export function llmTryOf(run: LlmRunRow, step: LlmStepRow | null): Try {
  const st = run.status === "done" ? "done" : run.status === "failed" || run.status === "cancelled" ? "failed" : "running";
  const o = step?.outputs && isObj(step.outputs) ? step.outputs : null;
  const tok = o && isObj(o.tokens) ? (o.tokens as Obj) : null;
  const res = o && isObj(o.response) ? (o.response as Obj) : null;
  const images = run.inputs && Array.isArray(run.inputs.images) ? run.inputs.images : [];
  const preview = images.find((u): u is string => typeof u === "string" && /^https?:/.test(u)) ?? null;
  return {
    key: run.id,
    id: runShortId(run.id),
    dbId: run.id,
    state: st,
    url: null,
    preview,
    kind: "text",
    ar: 1,
    startedAt: Date.parse(run.created_at) || 0,
    completedAt: run.finished_at ? Date.parse(run.finished_at) || null : null,
    inputs: run.inputs ?? null,
    runId: run.id,
    text: st === "done" && o && typeof o.text === "string" ? o.text : null,
    json: st === "done" && o ? (o.json ?? null) : null,
    tokens: tok && typeof tok.in === "number" && typeof tok.out === "number" ? { in: tok.in, out: tok.out } : null,
    usd: typeof step?.usd === "number" ? step.usd : null,
    finish: res && typeof res.finish_reason === "string" ? res.finish_reason : null,
    error: st === "failed" ? (step?.error ?? run.error ?? null) : null,
  };
}

/** the stage's facts line: callView's ("finish stop · 1210 → 14 tokens · $0.0042"); "" before an answer */
export function textFacts(step: Pick<LlmStepRow, "outputs"> | null): string {
  return (step && callView({ outputs: step.outputs ?? null })?.response?.line) || "";
}

/** what the stage shows: the JSON pretty when the step parsed one (mono), else the text as it came */
export function stageText(t: Pick<Try, "text" | "json">): { body: string; mono: boolean } {
  if (t.json !== null && t.json !== undefined && (isObj(t.json) || Array.isArray(t.json))) return { body: JSON.stringify(t.json, null, 2), mono: true };
  return { body: t.text ?? "", mono: false };
}
