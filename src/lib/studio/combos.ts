// Image Studio's combos (CS1, 2026-11-30 — Bartolic: "first you select engine and character … then instead of first
// images pictures, first [the] picture you wanna reproduce. And then we also have like the meta prompt for the prompting
// … the meta prompter is neon"). A combo is an engine made of more than one model: a main model whose settings, price and
// Generate the page uses as they are, plus the models that prepare its pictures and its prompt. Plain data, so another
// combo is one more entry in COMBOS.
//   Character swap = the carousel picture swap locked on 30 Nov (src/lib/tutorials/carouselSwap.ts): Neon describes the
//   picture to reproduce with the meta prompt (neonDescribe), Depth Anything V2 makes its depth map, then Seedream 5.5
//   edit gets [depth map, her pictures in order] and the prompt (swapPrompt) with Neon's answer in its {{neon}} slot.
// "Write the prompt" starts TWO ordinary one-step runs at the same moment (CS1b, Bartolic: "run in parallel", "this
// must be immediate"): the depth model's (oneStep.ts modelDefinition) and Neon's (llmDefinition) — the Playground's own
// path, recipe `one`, no server change. Each is stamped page "prep" (never a Studio try) with its part and the other
// run's id. Pure and client-safe: no fetch, no React. The words are prompts.ts's, imported, never retyped.

import { ARIA_LOOK, neonDescribe, swapPrompt } from "@/lib/reels/prompts";
import { REEL_DEPTH, REEL_NEON, REEL_SWAP } from "@/lib/reels/definition";
import { llmDefinition, modelDefinition } from "@/lib/workflows/oneStep";
import type { CatalogModel, FieldSpec } from "@/lib/models/types";
import type { WorkflowDefinition } from "@/lib/workflows/types";

/** the prompt's slot for Neon's answer */
export const NEON_SLOT = "{{neon}}";

export type StudioCombo = {
  /** "combo:<name>" — the Engine picker's value while the combo is on */
  id: string;
  /** its name in the Engine picker, the page and the try's note */
  name: string;
  /** the picker's line under the name */
  line: string;
  /** the main model: its settings, price and Generate are the page's */
  model: string;
  /** the model that makes the depth map of the picture to reproduce */
  depth: string;
  /** the LLM that reads the picture with the meta prompt */
  neon: string;
  neonName: string;
  /** the meta prompt it starts with */
  meta: string;
  /** the prompt it starts with (holds NEON_SLOT) */
  prompt: string;
};

export const CHARACTER_SWAP: StudioCombo = {
  id: "combo:character-swap",
  name: "Character swap",
  line: "Depth map + Neon's prompt + Seedream 5.5",
  model: REEL_SWAP,
  depth: REEL_DEPTH,
  neon: REEL_NEON,
  neonName: "Gemini 4 Neon",
  meta: neonDescribe(ARIA_LOOK),
  prompt: swapPrompt(ARIA_LOOK, NEON_SLOT),
};

/** every combo, in the Engine picker's order (Image Studio only) */
export const COMBOS: readonly StudioCombo[] = [CHARACTER_SWAP];
export const isComboId = (id: unknown): id is string => typeof id === "string" && id.startsWith("combo:");
export const comboOf = (id: unknown): StudioCombo | null => (isComboId(id) ? (COMBOS.find((c) => c.id === id) ?? null) : null);

/** the prompt as sent: every NEON_SLOT filled with Neon's answer (trimmed). `has` = the prompt holds the slot; `missing` =
 *  it does and there is no answer yet (nothing to send). Pure. */
export function fillNeon(prompt: string, answer: string | null | undefined): { text: string; has: boolean; missing: boolean } {
  const has = prompt.includes(NEON_SLOT);
  const a = (answer ?? "").trim();
  if (!has) return { text: prompt, has, missing: false };
  if (!a) return { text: prompt, has, missing: true };
  return { text: prompt.split(NEON_SLOT).join(a), has, missing: false };
}

/** words in a text (the slot's line: "Neon's answer, 152 words") */
export const wordCount = (s: string | null | undefined): number => (s ?? "").trim().split(/\s+/).filter(Boolean).length;

// ── "Write the prompt": two one-step runs, side by side ─────────────────────────────────────────────────────────────
/** the stamp's page for a "Write the prompt" run (never a try: the Studio lists page-less stamps only) */
export const PREP_PAGE = "prep";
/** the write's two runs: the depth map, Neon's answer */
export type PrepPart = "depth" | "neon";
export const PREP_PARTS: readonly PrepPart[] = ["depth", "neon"];
export const isPrepPart = (v: unknown): v is PrepPart => v === "depth" || v === "neon";
/** the long side of the picture Neon reads (the locked run sent it as a 1200 × 1600 JPEG, picture first) */
export const NEON_EDGE = 1600;

/** the depth run: the depth model as the Playground runs it (its fields as inputs, one Model step) */
export const depthDefinition = (m: Pick<CatalogModel, "id" | "name" | "kind" | "fields">): WorkflowDefinition => modelDefinition(m, { advanced: true });
/** the depth run's inputs: the picture in the model's picture field (the first one that takes a picture) */
export function depthInputs(m: Pick<CatalogModel, "fields">, picture: string): Record<string, unknown> | null {
  const f = m.fields.find((x) => !x.hidden && x.kind === "upload" && (x.accept === "image" || x.accept === undefined));
  return f ? { [f.name]: picture } : null;
}

/** Neon's run: llm · Neon as the Playground runs it (llmDefinition), on two of the node's own ports — `parts` (the
 *  message as an ordered list: the picture first, then the meta prompt) and `reasoning` */
const NEON_FIELDS: FieldSpec[] = [
  { name: "parts", label: "Message parts", description: "The picture to reproduce, then the meta prompt.", kind: "json", required: true },
  { name: "reasoning", label: "Reasoning", description: "On: Neon thinks first.", kind: "boolean", required: false, default: true },
];
export const neonDefinition = (c: StudioCombo): WorkflowDefinition => llmDefinition({ modelId: c.neon, name: c.neonName }, NEON_FIELDS);
export const neonInputs = (picture: string, meta: string) => ({ parts: [{ file: picture, kind: "image", image: { edge: NEON_EDGE } }, { text: meta }], reasoning: true });

/** each run's note (History, the Feed): "Studio · Character swap · depth map" / "… · Neon's prompt" */
export const prepNoteOf = (c: StudioCombo, part: PrepPart): string => `Studio · ${c.name} · ${part === "depth" ? "depth map" : "Neon's prompt"}`;

// ── the price of a write, before the press ─────────────────────────────────────────────────────────────────────────
// The quote's LLM rule (src/lib/workflows/llmEstimate.ts) counts 1,000 tokens a picture and, with no max_tokens, 1,024
// completion tokens, and has no term for reasoning — which Neon bills as completion tokens. For this call it says
// ≈ $0.02; the real one costs about three times that. So Neon's line is the MEASURED cost of the call, not the rule:
// OpenRouter's charge for the locked run's describe call — carousel test 2, source 2 (Trending DgVo0cCiHSY, slide 1,
// 30 Nov 2026; src/lib/tutorials/carouselSwap.ts, step "describe": the picture at 1200 × 1600 + neonDescribe(ARIA_LOOK) +
// reasoning on → a 174-word paragraph) = $0.062619. Shown as "≈". The depth map keeps its own quote ($0.002 a picture).
export const NEON_WRITE_USD = 0.062619;
/** what a write costs: Neon's measured line + the depth run's quote (either part alone when only it is written) */
export const prepUsdOf = (parts: readonly PrepPart[], depthUsd: number | null): number | null => {
  const d = parts.includes("depth") ? depthUsd : 0;
  return d === null ? null : Math.round(((parts.includes("neon") ? NEON_WRITE_USD : 0) + d) * 1e6) / 1e6;
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** where one of the write's runs stands, read from its view (getRun): its value when done (the depth map's URL, Neon's
 *  answer); a run that ended without one is failed. Pure. */
export function prepResultOf(part: PrepPart, v: { status?: unknown; error?: unknown; outputs?: unknown; steps?: unknown }): {
  state: "working" | "done" | "failed";
  value: string | null;
  error: string | null;
} {
  const steps = Array.isArray(v.steps) ? v.steps.filter(isObj) : [];
  const out = isObj(v.outputs) ? v.outputs : {};
  const step = steps.find((x) => x.key === "run" && (x.mapIndex === null || x.mapIndex === undefined));
  const so = isObj(step?.outputs) ? (step!.outputs as Obj) : {};
  const value = (part === "depth" ? str(so.url) || str(so.image) || str(out.image) || str(out.url) : str(so.text).trim() || str(out.text).trim()) || null;
  const status = str(v.status);
  const stepErr = steps.map((x) => str(x.error)).find(Boolean) || null;
  if (status === "failed" || status === "cancelled") return { state: "failed", value: null, error: str(v.error) || stepErr || "The run failed." };
  if (status === "done") return value ? { state: "done", value, error: null } : { state: "failed", value: null, error: part === "depth" ? "No depth map came back." : "Neon gave no answer." };
  return { state: "working", value: null, error: null };
}
