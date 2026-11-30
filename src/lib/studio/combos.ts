// Image Studio's combos (CS1, 2026-11-30 — Bartolic: "first you select engine and character … then instead of first
// images pictures, first [the] picture you wanna reproduce. And then we also have like the meta prompt for the prompting
// … the meta prompter is neon"). A combo is an engine made of more than one model: a main model whose settings, price and
// Generate the page uses as they are, plus the models that prepare its pictures and its prompt. Plain data, so another
// combo is one more entry in COMBOS.
//   Character swap = the carousel picture swap locked on 30 Nov (src/lib/tutorials/carouselSwap.ts): Neon describes the
//   picture to reproduce with the meta prompt (neonDescribe), Depth Anything V2 makes its depth map, then Seedream 5.5
//   edit gets [depth map, her pictures in order] and the prompt (swapPrompt) with Neon's answer in its {{neon}} slot.
// "Write the prompt" is ONE run of a two-step definition (prepDefinition: the depth model and the llm step side by side,
// run one after the other by the `one` recipe — src/lib/recipes/index.ts); its stamp is page "prep", so it never lists
// as a Studio try. Pure and client-safe: no fetch, no React. The words are prompts.ts's, imported, never retyped.

import { ARIA_LOOK, neonDescribe, swapPrompt } from "@/lib/reels/prompts";
import { REEL_DEPTH, REEL_NEON, REEL_SWAP } from "@/lib/reels/definition";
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

// ── "Write the prompt": one run, two steps ──────────────────────────────────────────────────────────────────────────
/** the stamp's page for a "Write the prompt" run (never a try: the Studio lists page-less stamps only) */
export const PREP_PAGE = "prep";
/** the long side of the picture Neon reads (the locked run sent it as a 1200 × 1600 JPEG, picture first) */
export const NEON_EDGE = 1600;

/** the run's definition: the depth model on the picture to reproduce, and Neon reading it with the meta prompt — side by
 *  side (neither reads the other), so the `one` recipe runs them one after the other. Pure. */
export function prepDefinition(c: StudioCombo): WorkflowDefinition {
  return {
    name: `${c.name} · the prompt`,
    version: 1,
    inputs: [
      { key: "picture", type: "image", label: "Picture to reproduce", required: true },
      { key: "meta", type: "text", label: "Meta prompt", required: true, maxLength: 20_000 },
    ],
    steps: [
      { key: "depth", kind: "model", title: "Depth map", with: { model: c.depth, image: "$inputs.picture" } },
      {
        key: "describe", kind: "llm", title: `${c.neonName} writes the prompt`,
        with: { model: c.neon, parts: [{ file: "$inputs.picture", kind: "image", image: { edge: NEON_EDGE } }, { text: "$inputs.meta" }], reasoning: true },
      },
    ],
    outputs: [
      { key: "depth", from: "$steps.depth.outputs.url" },
      { key: "text", from: "$steps.describe.outputs.text" },
    ],
  } as WorkflowDefinition;
}
export const prepInputs = (picture: string, meta: string) => ({ picture, meta });
/** the run's note (History, the depth map's row): "Studio · Character swap · Neon's prompt" */
export const prepNoteOf = (c: StudioCombo): string => `Studio · ${c.name} · Neon's prompt`;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** where a "Write the prompt" run stands, read from its view (getRun): its depth map as soon as that step is done, Neon's
 *  answer when it is; a run that ended without an answer is failed. Pure. */
export function prepResultOf(v: { status?: unknown; error?: unknown; outputs?: unknown; steps?: unknown }): {
  state: "working" | "done" | "failed";
  depth: string | null;
  answer: string | null;
  error: string | null;
} {
  const steps = Array.isArray(v.steps) ? v.steps.filter(isObj) : [];
  const out = isObj(v.outputs) ? v.outputs : {};
  const step = (k: string) => steps.find((s) => s.key === k && (s.mapIndex === null || s.mapIndex === undefined));
  const so = (k: string) => (isObj(step(k)?.outputs) ? (step(k)!.outputs as Obj) : {});
  const depth = str(so("depth").url) || str(so("depth").image) || str(out.depth) || null;
  const answer = str(so("describe").text).trim() || str(out.text).trim() || null;
  const status = str(v.status);
  const stepErr = steps.map((s) => str(s.error)).find(Boolean) || null;
  if (status === "failed" || status === "cancelled") return { state: "failed", depth, answer: null, error: str(v.error) || stepErr || "The run failed." };
  if (status === "done") return answer && depth ? { state: "done", depth, answer, error: null } : { state: "failed", depth, answer, error: answer ? "No depth map came back." : "Neon gave no answer." };
  return { state: "working", depth, answer: null, error: null };
}
