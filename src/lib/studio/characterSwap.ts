// Character swap in the Image Studio (CSW1, 2026-12-01 — the designer's handoff "Character swap as a model, in the old
// Studio", sections 3, 4, 9, 10): the engine's id, its prices, its settings, the run it sends, her three pictures, and
// a try read back as its four steps (To reproduce · Depth map · Neon's paragraph · Swap). Pure: no React, no network —
// the Studio's components, the route and scripts/character-swap-golden.mts read it.
//
// One press = one run of the system workflow "Character swap" (src/lib/characterSwap/definition.ts) through
// POST /api/studio/swap, stamped params.studio (the Studio's StudioStamp + `swap`) so it is a try of the Image Studio, in
// History, and opens again. A try is one take of a run: a press with 2 or 4 tries is one run whose swap step runs once
// per try (Neon and the depth map once), shown as 2 or 4 tries.
// A changed step is a draft on its try (SwapEdit); "Swap again" is a new run given what it reuses (the depth map, Neon's
// paragraph or the whole prompt): the steps it is given are skipped, so nothing already paid runs twice.

import { pickAsset, type CharacterWithAssets } from "@/lib/characters";
import { SWAP_MODEL, SWAP_NEON } from "@/lib/characterSwap/definition";
import { imageClassOf } from "@/lib/models/sizeClass";
import { readLook, neonDescribe } from "@/lib/reels/prompts";
import { nearestShape, ratioOf, shapeOf, usedPictures, type StudioDraft, type StudioPic, type StudioStamp, type StudioValue } from "@/lib/studio/play";
import type { RunView, StepView, WorkflowDefinition } from "@/lib/workflows/types";

/** the engine's id in the Studio's draft and stamps (no model of the catalog has a "custom:" id) */
export const CHARACTER_SWAP = "custom:character-swap";
export const SWAP_NAME = "Character swap";
export const isCharacterSwap = (id: string | null | undefined): boolean => id === CHARACTER_SWAP;

// ── prices (README 10: one Neon call ≈ $0.05, Depth Anything V2 $0.002, Seedream 5.5 Edit as sent $0.054 — the
// carousel test of 2026-11-30 paid $0.0626, $0.002 and $0.0536). Neon is paid by the word: a sum with it is "≈". ──
export const SWAP_PRICES = { neon: 0.05, depth: 0.002, swap: 0.054 } as const;
/** one press: Neon and the depth map once, the swap per try. Pure. */
export const swapPressUsd = (tries: number, swapUsd: number = SWAP_PRICES.swap): number => SWAP_PRICES.neon + SWAP_PRICES.depth + Math.max(1, tries) * swapUsd;
/** "$0.054" · "$0.002" · "$0.11" · "$1.60": cents from a dime up, a tenth of a cent below it (the handoff's figures). Pure. */
export function usd(v: number): string {
  if (v >= 0.1) return `$${v.toFixed(2)}`;
  return `$${v.toFixed(3).replace(/0$/, "")}`;
}

// ── the settings: Quality 1K · 2K · 4K, Shape The picture's · 9:16 · 3:4 · 1:1 (README 4; kept in the draft's
// settings under the engine's id, as a model's are) ──
export const SWAP_QUALITIES = ["1K", "2K", "4K"] as const;
export type SwapQuality = (typeof SWAP_QUALITIES)[number];
export const SWAP_SHAPES = [
  { value: "picture", label: "The picture's" },
  { value: "9:16", label: "9:16" },
  { value: "3:4", label: "3:4" },
  { value: "1:1", label: "1:1" },
] as const;
export type SwapShape = (typeof SWAP_SHAPES)[number]["value"];
export type SwapSettings = { quality: SwapQuality; shape: SwapShape };
export const SWAP_DEFAULTS: SwapSettings = { quality: "2K", shape: "picture" };

export function readSwapSettings(v: Record<string, StudioValue> | undefined): SwapSettings {
  const q = SWAP_QUALITIES.find((x) => x === v?.quality);
  const s = SWAP_SHAPES.find((x) => x.value === v?.shape)?.value;
  return { quality: q ?? SWAP_DEFAULTS.quality, shape: s ?? SWAP_DEFAULTS.shape };
}
/** the folded Settings row: "2K · the picture's shape" · "2K · 9:16" */
export const swapSettingsLine = (s: SwapSettings): string => `${s.quality} · ${s.shape === "picture" ? "the picture's shape" : s.shape}`;

/** Seedream's size for the settings, from its own size options ("W*H", the model's schema): the largest option of the
 *  quality in the shape asked, or nearest the picture's shape; null = Seedream offers none (or the picture's size is
 *  not read yet). Pure. */
export function swapSize(options: readonly { value: string | number; label: string }[], s: SwapSettings, picture: { w: number; h: number } | null = null): string | null {
  const ofClass = options.filter((o) => {
    const sh = shapeOf(o.value);
    return sh && imageClassOf(sh.w, sh.h) === s.quality;
  });
  if (s.shape === "picture") return picture ? (nearestShape(ofClass, picture.w, picture.h)?.value.toString() ?? null) : null;
  let best: { value: string | number; area: number } | null = null;
  for (const o of ofClass) {
    const sh = shapeOf(o.value)!;
    if (ratioOf(sh.w, sh.h) !== s.shape) continue;
    if (!best || sh.w * sh.h > best.area) best = { value: o.value, area: sh.w * sh.h };
  }
  return best ? String(best.value) : null;
}
/** which qualities Seedream offers at all (a quality with no size is not offered). Pure. */
export const swapQualitiesOf = (options: readonly { value: string | number }[]): SwapQuality[] =>
  SWAP_QUALITIES.filter((q) => options.some((o) => {
    const sh = shapeOf(o.value);
    return sh && imageClassOf(sh.w, sh.h) === q;
  }));

// ── her three pictures: face, bust, body (the reel's rule — src/lib/blueprintMode at 8fbb355 reelPictures: her face ★ for
// Seedream, then her body pictures ★ first; the swap sends the first two: the bust and the body, clothes greyed) ──
export type HerThree = { face: string | null; bust: string | null; body: string | null };
export function herThree(c: Pick<CharacterWithAssets, "assets"> | null): HerThree {
  if (!c) return { face: null, bust: null, body: null };
  const face = pickAsset(c as CharacterWithAssets, "face", { model: SWAP_MODEL })?.asset.url ?? null;
  const body = [...(c.assets?.body ?? [])].sort((a, b) => Number(b.is_default) - Number(a.is_default) || a.sort - b.sort).map((a) => a.url);
  return { face, bust: body[0] ?? null, body: body[1] ?? null };
}
export const HER_LABELS: Readonly<Record<keyof HerThree, { alt: string; name: string }>> = {
  face: { alt: "Her face", name: "Face" },
  bust: { alt: "Her bust, grey", name: "Bust" },
  body: { alt: "Her body, grey", name: "Body" },
};
/** why Generate is off (null = it can go): the picture, her, her pictures */
export function swapBlocked(place: StudioPic | null, characterId: string | null, her: HerThree, name: string | null): string | null {
  if (!place) return "Add the picture to reproduce";
  if (!characterId) return "Pick her";
  const miss = (["face", "bust", "body"] as const).filter((k) => !her[k]);
  if (miss.length) return `${name ?? "She"} has no ${miss.map((k) => HER_LABELS[k].name.toLowerCase()).join(" or ")} picture yet (Characters)`;
  return null;
}
/** the picture to reproduce: the draft's first picture in use */
export const swapPlace = (d: Pick<StudioDraft, "pictures">): StudioPic | null => usedPictures(d.pictures).find((p) => p.kind === "image") ?? null;

// ── the run ──
/** what a Swap again reuses from the try it starts from (absent = that step runs) */
export type SwapReuse = { depth?: string; paragraph?: string; prompt?: string };
/** params.studio.swap: the press (tries; the try it was swapped again from and what it reused) */
export type SwapStampPart = { tries: number; from?: { runId: string; take: number; no: number } | null; reused?: (keyof SwapReuse)[] };
export type SwapRequest = {
  id: string;
  place: StudioPic;
  characterId: string;
  her: HerThree;
  size: string;
  tries: number;
  settings: SwapSettings;
  /** her look for Neon and the prompt; absent = the recipe's (the first character's) */
  look?: Record<string, string> | null;
  reuse?: SwapReuse;
  from?: SwapStampPart["from"];
};
/** the POST /api/studio/swap body: the inputs, her, the note, the Studio's stamp. Pure. */
export function swapBody(r: SwapRequest): { id: string; inputs: Record<string, unknown>; characterId: string; note: string; studio: StudioStamp & { swap: SwapStampPart } } {
  const reuse = r.reuse ?? {};
  const reused = (Object.keys(reuse) as (keyof SwapReuse)[]).filter((k) => !!reuse[k]);
  return {
    id: r.id,
    characterId: r.characterId,
    note: `Studio · ${SWAP_NAME}${r.from ? ` · again from try ${r.from.no}` : ""}`,
    inputs: {
      place: r.place.url,
      characterId: r.characterId,
      face: r.her.face,
      bodyRefs: [r.her.bust, r.her.body].filter(Boolean),
      size: r.size,
      takes: r.tries,
      ...(r.look ? { look: r.look } : {}),
      ...Object.fromEntries(reused.map((k) => [k, reuse[k]])),
    },
    studio: {
      v: 1,
      model: CHARACTER_SWAP,
      prompt: "",
      pictures: [{ url: r.place.url, kind: "image", label: r.place.label, from: r.place.from }],
      settings: { quality: r.settings.quality, shape: r.settings.shape },
      characterId: r.characterId,
      template: null,
      edited: false,
      swap: { tries: r.tries, ...(r.from ? { from: r.from } : {}), ...(reused.length ? { reused } : {}) },
    },
  };
}
/** a run's params.studio.swap read back (tries per press); anything else → null. Pure. */
export function readSwapStamp(v: unknown): SwapStampPart | null {
  const s = v && typeof v === "object" ? (v as { swap?: unknown }).swap : null;
  if (!s || typeof s !== "object") return null;
  const o = s as Record<string, unknown>;
  const tries = typeof o.tries === "number" && Number.isInteger(o.tries) ? Math.max(1, Math.min(4, o.tries)) : 1;
  const f = o.from && typeof o.from === "object" ? (o.from as Record<string, unknown>) : null;
  const from = f && typeof f.runId === "string" ? { runId: f.runId, take: Number(f.take) || 1, no: Number(f.no) || 0 } : null;
  const reused = Array.isArray(o.reused) ? o.reused.filter((k): k is keyof SwapReuse => k === "depth" || k === "paragraph" || k === "prompt") : [];
  return { tries, from, reused };
}

// ── a try read back: its four steps ──
export type SwapStepKey = "source" | "depth" | "paragraph" | "swap";
export type SwapStepState = "done" | "running" | "waiting" | "failed" | "reused";
export type SwapStep = {
  key: SwapStepKey;
  name: string;
  /** the line under the name: "Depth Anything V2 · $0.002", or the reason it failed */
  line: string;
  state: SwapStepState;
  /** a picture step's picture */
  url: string | null;
  /** Neon's paragraph */
  text: string | null;
  usd: number;
};
export type SwapTryView = {
  status: "running" | "done" | "failed" | "cancelled";
  steps: SwapStep[];
  /** what the try cost: the shared steps + this try's swap */
  total: number;
  /** the share of its steps done, 0–1 (the running bar) */
  progress: number;
  failed: { step: SwapStep; reason: string } | null;
  /** the picture made, else null */
  result: string | null;
  /** what went to Seedream, in order: [depth, face, bust, body] */
  sent: string[];
  prompt: string;
  /** what Neon was asked (its prompt with her look) */
  asked: string;
  paragraph: string;
};

const NAMES: Record<SwapStepKey, string> = { source: "To reproduce", depth: "Depth map", paragraph: "Neon's paragraph", swap: "Swap" };
export const SWAP_STEP_NAMES = NAMES;
const isObjV = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const s = (v: unknown): string => (typeof v === "string" ? v : "");
const wordsOf = (t: string) => (t.trim() ? t.trim().split(/\s+/).length : 0);

/** "A frame from Trending" · "A slide from Trending" · "Uploaded" · "Try 4" — where the picture came from (its stamp). Pure. */
export function sourceLine(p: Pick<StudioPic, "label" | "from"> | null): string {
  if (!p) return "The picture";
  if (/^Try \d+$/.test(p.label)) return p.label;
  if (/trending/i.test(p.from)) return /slide/i.test(p.label) ? "A slide from Trending" : "A frame from Trending";
  if (/upload/i.test(`${p.from} ${p.label}`)) return "Uploaded";
  return p.from || p.label || "The picture";
}

const stateOf = (st: StepView | undefined): SwapStepState =>
  !st ? "waiting" : st.status === "done" ? "done" : st.status === "failed" || st.status === "cancelled" ? "failed" : st.status === "running" ? "running" : st.status === "skipped" ? "reused" : "waiting";

/** a run of Character swap, at one take (1-based), as the try's steps. `source` = its picture's stamp. Pure. */
export function swapTryOf(view: Pick<RunView, "status" | "steps" | "inputs" | "error">, take: number, source: Pick<StudioPic, "label" | "from"> | null): SwapTryView {
  const step = (key: string) => view.steps.find((x) => x.key === key && x.mapIndex === null);
  const child = view.steps.find((x) => x.key === "swaps" && x.mapIndex === take - 1);
  const inputs = isObjV(view.inputs) ? view.inputs : {};
  const ended = view.status === "done" || view.status === "failed" || view.status === "cancelled";

  const depthStep = step("depth");
  const depthGiven = s(inputs.depth);
  const depthUrl = s(depthStep?.outputs?.url) || depthGiven || null;
  const describe = step("describe");
  const para = step("paragraph");
  const paraGiven = s(inputs.paragraph);
  const promptGiven = s(inputs.prompt);
  const paragraph = s(para?.outputs?.paragraph) || paraGiven || s(describe?.outputs?.text);
  const swapUrl = s(child?.outputs?.url) || null;

  const waitingAfterEnd = (st: SwapStepState): SwapStepState => (ended && (st === "waiting" || st === "running") ? "failed" : st);
  const depthState = depthGiven && depthStep?.status !== "done" ? "reused" : waitingAfterEnd(stateOf(depthStep));
  const paraState: SwapStepState = paraGiven || promptGiven ? "reused" : describe?.status === "done" && para?.status === "failed" ? "failed" : waitingAfterEnd(stateOf(describe));
  // the swap: its own try's step, else (not started yet) the map step's state
  const swapState = child ? waitingAfterEnd(stateOf(child)) : waitingAfterEnd(stateOf(step("swaps")) === "running" ? "running" : "waiting");

  const reason = (st: StepView | undefined) => (st?.error ?? "").trim() || view.error || "It did not run.";
  const line = (state: SwapStepState, ok: string, st: StepView | undefined, reused: string) =>
    state === "failed" ? reason(st) : state === "reused" ? reused : state === "running" ? "Running" : state === "waiting" ? "Waiting" : ok;
  const depthUsd = depthStep?.status === "done" ? depthStep.usd || SWAP_PRICES.depth : 0;
  const neonUsd = describe?.status === "done" ? describe.usd || SWAP_PRICES.neon : 0;
  const swapUsd = child?.status === "done" ? child.usd || SWAP_PRICES.swap : 0;
  const words = wordsOf(paragraph);

  const steps: SwapStep[] = [
    { key: "source", name: NAMES.source, line: sourceLine(source), state: "done", url: s(inputs.place) || null, text: null, usd: 0 },
    { key: "depth", name: NAMES.depth, line: line(depthState, `Depth Anything V2 · ${usd(depthUsd || SWAP_PRICES.depth)}`, depthStep, "Depth Anything V2 · reused"), state: depthState, url: depthUrl, text: null, usd: depthUsd },
    {
      key: "paragraph", name: NAMES.paragraph,
      line: line(paraState, `Gemini 4 Neon · ≈ ${usd(neonUsd || SWAP_PRICES.neon)} · ${words} words`, para?.status === "failed" ? para : describe, promptGiven ? "Not used: the prompt was written by hand" : `Gemini 4 Neon · reused · ${words} words`),
      state: paraState, url: null, text: paragraph || null, usd: neonUsd,
    },
    { key: "swap", name: NAMES.swap, line: line(swapState, `Seedream 5.5 Edit · ${usd(swapUsd || SWAP_PRICES.swap)}`, child ?? step("swaps"), ""), state: swapState, url: swapUrl, text: null, usd: swapUsd },
  ];
  const failedStep = steps.find((x) => x.state === "failed") ?? null;
  const counted = steps.slice(1);
  const progress = counted.filter((x) => x.state === "done" || x.state === "reused").length / counted.length;
  const sentRaw = isObjV(child?.inputs) && Array.isArray(child.inputs.reference_images) ? child.inputs.reference_images : [depthUrl, inputs.face, ...(Array.isArray(inputs.bodyRefs) ? inputs.bodyRefs : [])];
  const askedParts = isObjV(describe?.inputs) && Array.isArray(describe.inputs.parts) ? describe.inputs.parts : [];
  const asked = s(isObjV(askedParts[0]) ? askedParts[0].text : "") || neonDescribe(readLook(inputs.look));
  const prompt = s(isObjV(child?.inputs) ? child.inputs.prompt : "") || s(step("swapPrompt")?.outputs?.prompt) || promptGiven;
  const status = view.status === "cancelled" ? "cancelled" : swapUrl && swapState === "done" ? "done" : failedStep || view.status === "failed" ? "failed" : "running";
  return {
    status,
    steps,
    total: depthUsd + neonUsd + swapUsd,
    progress,
    failed: failedStep ? { step: failedStep, reason: failedStep.line } : status === "failed" ? { step: steps[3], reason: view.error ?? "The run failed." } : null,
    result: status === "done" ? swapUrl : null,
    sent: sentRaw.map(s).filter(Boolean),
    prompt,
    asked,
    paragraph,
  };
}

// ── changing a step: a draft on the try (README 4, "Changing a step") ──
/** what was changed on a try: Neon's words, the prompt as written, or the depth map to make again */
export type SwapEdit = { paragraph?: string; prompt?: string; depthAgain?: true };
/** the edit's Next row: what changed, what runs again and what it costs; null = nothing changed. Pure. */
export function swapChange(edit: SwapEdit, t: Pick<SwapTryView, "paragraph" | "prompt">): { line: string; usd: number; button: string } | null {
  const para = edit.paragraph !== undefined && edit.paragraph.trim() !== t.paragraph.trim();
  const prompt = edit.prompt !== undefined && edit.prompt.trim() !== t.prompt.trim();
  if (edit.depthAgain) return { line: "Depth map to make again. The depth map and the swap run again.", usd: SWAP_PRICES.depth + SWAP_PRICES.swap, button: "Swap again" };
  if (prompt) return { line: "The prompt changed. Only the swap runs again.", usd: SWAP_PRICES.swap, button: "Swap again" };
  if (para) return { line: "Neon's paragraph changed. Only the swap runs again.", usd: SWAP_PRICES.swap, button: "Swap again" };
  return null;
}
/** what a Swap again reuses: the try's depth map unless it is made again; the changed prompt, else the (changed or kept)
 *  paragraph. Pure. */
export function swapReuse(edit: SwapEdit, t: Pick<SwapTryView, "paragraph" | "prompt" | "steps">): SwapReuse {
  const depth = t.steps.find((x) => x.key === "depth")?.url ?? undefined;
  const prompt = edit.prompt !== undefined && edit.prompt.trim() !== t.prompt.trim() ? edit.prompt.trim() : undefined;
  const paragraph = prompt ? undefined : (edit.paragraph ?? t.paragraph).trim() || undefined;
  return { ...(depth && !edit.depthAgain ? { depth } : {}), ...(paragraph ? { paragraph } : {}), ...(prompt ? { prompt } : {}) };
}
/** the words that differ from the original, as [same, changed] runs — the marked words on the stage. Pure. */
export function markedRuns(before: string, after: string): { text: string; changed: boolean }[] {
  const a = before.split(/(\s+)/);
  const b = after.split(/(\s+)/);
  let p = 0;
  while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let q = 0;
  while (q < a.length - p && q < b.length - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++;
  const out = [
    { text: b.slice(0, p).join(""), changed: false },
    { text: b.slice(p, b.length - q).join(""), changed: true },
    { text: b.slice(b.length - q).join(""), changed: false },
  ];
  return out.filter((r) => r.text);
}

/** Write again (README 4): Neon alone, asked what the try's Neon was asked, on the same picture — a one-step run (the
 *  `one` recipe; History shows its request and answer). Its words replace the paragraph in the try's draft. Pure. */
export function writeAgainDefinition(asked: string, place: string): WorkflowDefinition {
  return {
    name: `${SWAP_NAME} · Neon's paragraph`,
    version: 1,
    inputs: [],
    steps: [{ key: "run", kind: "llm", title: "LLM · Gemini 4 Neon", with: { model: SWAP_NEON, parts: [{ text: asked }, { file: place, kind: "image" }], reasoning: true }, retry: { on: "transient", times: 1 }, timeoutS: 300 }],
    outputs: [{ key: "text", from: "$steps.run.outputs.text" }],
  };
}
