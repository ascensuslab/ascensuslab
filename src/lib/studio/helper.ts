// The Studio's helper box (Create · Studio slice 2, 2026-12-01 — the designer's handoff, sections 4 and 5). Pure: no
// React, no network, no server module — the helper's hooks, the templates route and scripts/studio-play-golden.mts read
// it.
//
// The Prompt tool: an OpenRouter LLM (the picture reader by default, MODELS.pictureReader — PR1) reads the helper's own
// pictures and reels with a TEMPLATE and writes the prompt. A template's text has three kinds of slot:
//   @1, @2…     its numbered inputs (the helper's ticked tiles, in order, pictures and reels counted together); sent as
//               "[1]", and each file goes in labelled "[1]" (one file alone goes in unlabelled, as the recipe sends it)
//   {{look}}    her look — how Neon writes her in ("instead write that she is …"); per character, her page's words (her
//               look's describe; none = the slot goes, never another character's words)
//               default (the reel recipe's own default, src/lib/reels/prompts.ts readLook)
//   {{note}}    your note — the one thing people write; empty = the slot goes and the text reads as written
// The answer is never pasted for you: Ready → Copy → paste in the composer's prompt.
//
// A template is the account's own (workflow_presets "studio:helper", src/lib/studio/helperTemplates.ts), written by hand;
// TM1 (2026-12-03): there are no built-ins — the engines keep their instructions in themselves. A template declares its
// inputs in order (`needs`); one taken `from` her (bust, body) is filled from the character, the others from the tool's
// ticked pictures; a required one missing keeps Write off with the reason (templateInputs).

import { readLook } from "@/lib/reels/prompts";
import { MODELS, PICTURE_READER_BEFORE } from "@/lib/llm-models";
import type { StudioPic } from "@/lib/studio/play";
import type { WorkflowDefinition } from "@/lib/workflows/types";

export type HelperPicKind = "image" | "video";
/** one input a template reads: "The reel to remake", "An outfit" (optional); `from` her = filled from the character
 *  (her bust / body picture, Character swap's rule), else the next ticked picture */
export type HelperNeed = { label: string; optional: boolean; kind: HelperPicKind | "any"; from?: "bust" | "body" };
/** a run kept as an example of use: its inputs, the note it was given, what the model wrote */
export type HelperExample = { name: string; pictures: { url: string; kind: HelperPicKind }[]; note: string; answer: string; model: string };
export type HelperTemplate = {
  /** the saved row's uuid */
  id: string;
  name: string;
  /** one line under the name */
  line: string;
  /** what it writes ("one paragraph") — the detail's "Reads … · writes …" */
  writes: string;
  needs: HelperNeed[];
  text: string;
  examples: HelperExample[];
  updatedAt: string | null;
  /** a row naming a former built-in (TM1): kept, not listed */
  hidden?: true;
};

/** the Prompt tool as it is set (kept per Studio kind in the browser; stamped on a Generate as `helper`) */
export type HelperDraft = {
  v: 1;
  /** the OpenRouter model id */
  model: string;
  templateId: string | null;
  /** the template's text as edited for this run */
  text: string;
  note: string;
  /** her look's words for this run */
  look: string;
  pictures: StudioPic[];
};
/** the helper's part of a result (params.studio.helper): the draft + the answer it gave */
export type HelperStamp = HelperDraft & { templateName: string | null; answer: string | null; runId: string | null };

/** PR1 (12-03): the picture reader (DeepSeek V4.1 Flash; Gemini 4 Neon before) */
export const HELPER_DEFAULT_MODEL = MODELS.pictureReader;
/** the short list of the model menu (the rest behind "All models"), in order */
export const HELPER_MODELS: readonly string[] = [MODELS.pictureReader, "google/gemini-3.8-flash", "x-ai/grok-4.7"];
/** what one call takes (the llm node: ≤ 10 pictures, ≤ 1 clip) */
export const HELPER_LIMITS = { pictures: 10, reels: 1, reelSeconds: 30, note: 2000, text: 30000, examples: 6, count: 100, name: 80, line: 200 } as const;
/** her look's words for {{look}}: her page's describe, none = "" (the slot goes). Pure. */
export const lookWords = (look: unknown): string => readLook(look).describe;
export const DEFAULT_LOOK = "";

/** a slot in a template's text: @1… · {{look}} · {{note}} */
export const HELPER_TOKEN_RE = /@(\d{1,2})(?![\w])|\{\{(look|note)\}\}/g;

export const newHelperDraft = (): HelperDraft => ({ v: 1, model: HELPER_DEFAULT_MODEL, templateId: null, text: "", note: "", look: DEFAULT_LOOK, pictures: [] });

/** the ticked pictures' numbers, in order ("1", "2"…; "" for a left-out one) */
export function helperNumbers(pics: readonly { off?: boolean }[]): string[] {
  let n = 0;
  return pics.map((p) => (p.off ? "" : String(++n)));
}

/** the text as the model reads it: @N → [N], her look, the note (none → the slot goes, the spaces closed) */
export function fillTemplate(text: string, slots: { look: string; note: string }): string {
  return text
    .replace(HELPER_TOKEN_RE, (_m, n: string | undefined, slot: string | undefined) => (n ? `[${Number(n)}]` : slot === "look" ? slots.look.trim() : slots.note.trim()))
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .trim();
}

export type HelperPart = { text: string } | { file: string; kind: HelperPicKind };
/** the user message as the llm node's ordered `parts`: the text, then each ticked file (labelled [N] when there are
 *  several — one file alone goes in as the reel recipe sends it) */
export function helperParts(text: string, pics: readonly { url: string; kind: HelperPicKind; off?: boolean }[]): HelperPart[] {
  const used = pics.filter((p) => !p.off);
  const files = used.flatMap((p, i): HelperPart[] => [...(used.length > 1 ? [{ text: `[${i + 1}]` }] : []), { file: p.url, kind: p.kind }]);
  return [{ text }, ...files];
}

/** the call as a one-step workflow (reproducible, as every Studio try: History shows its request and answer): one llm
 *  step on the model, the message as ordered parts, reasoning on (the reel recipe's Neon calls), a reel up to 30 s */
export function helperDefinition(m: { modelId: string; name: string }, parts: readonly HelperPart[]): WorkflowDefinition {
  const reel = parts.some((p) => "file" in p && p.kind === "video");
  return {
    name: `Prompt · ${m.name}`.slice(0, 80),
    version: 1,
    inputs: [],
    steps: [{ key: "run", kind: "llm", title: `LLM · ${m.name}`.slice(0, 80), with: { model: m.modelId, parts: [...parts], reasoning: true, ...(reel ? { maxSeconds: HELPER_LIMITS.reelSeconds } : {}) }, retry: { on: "transient", times: 1 }, timeoutS: 300 }],
    outputs: [{ key: "text", from: "$steps.run.outputs.text" }],
  };
}

/** "Reads a picture" · "Reads a reel" · "Reads up to 4 pictures or reels" */
export function readsLine(needs: readonly HelperNeed[]): string {
  const n = needs.length;
  const kinds = new Set(needs.map((x) => x.kind));
  const word = kinds.size === 1 && kinds.has("image") ? ["picture", "pictures"] : kinds.size === 1 && kinds.has("video") ? ["reel", "reels"] : ["picture or reel", "pictures or reels"];
  if (n <= 1) return `Reads a ${word[0]}`.replace("a picture or reel", "a picture or a reel");
  return needs.every((x) => !x.optional) ? `Reads ${n} ${word[1]}` : `Reads up to ${n} ${word[1]}`;
}
/** the template's kind for the dialog's All | Pictures | Reels: what its first input is */
export const templateReads = (t: Pick<HelperTemplate, "needs">): HelperPicKind | "any" => t.needs[0]?.kind ?? "any";

/** why a model cannot take the ticked tiles (null = it can): it reads no pictures, it watches no reels, too many */
export function helperRefusal(m: { name: string; vision: boolean; video: boolean } | null, pics: readonly { kind: HelperPicKind; off?: boolean }[]): string | null {
  const used = pics.filter((p) => !p.off);
  const reels = used.filter((p) => p.kind === "video").length;
  if (!m) return null;
  if (used.length && !m.vision && !m.video) return `${m.name} can't see pictures`;
  if (reels && !m.video) return `${m.name} can't watch reels: untick them to use it`;
  if (used.length - reels && !m.vision) return `${m.name} can't see pictures: untick them to use it`;
  if (reels > HELPER_LIMITS.reels) return `One reel per call: untick ${reels - HELPER_LIMITS.reels === 1 ? "one" : "the others"}`;
  if (used.length - reels > HELPER_LIMITS.pictures) return `At most ${HELPER_LIMITS.pictures} pictures per call`;
  return null;
}

// ── no built-ins (TM1, 2026-12-03, the owner: "template was supposed to be the feature for manual stuff, not the automatic
// engine stuff … manually added templates should be there"): the list holds only the templates the account wrote. The
// engines' instructions live in the engines (Character swap: lib/characterSwap/templates.ts; Describe & generate:
// lib/describeGenerate/template.ts) and are never listed or read from here. A stored row that names a built-in (`builtin`
// in its values: an edit of one of the former built-ins, or the marker of one deleted) is not listed; its row is kept.

/** one input of a template as the tool holds it: its number, its label, the picture (null = not there yet) */
export type TemplateInput = { n: number; label: string; optional: boolean; url: string | null; kind: HelperPicKind | "any"; from: "bust" | "body" | null };
/** a template's inputs in order (CSW6): one `from` her = her bust / body picture (Character swap's herThree rule), the
 *  others the ticked pictures in order; `missing` = why Write is off (the first required one not there), else null.
 *  A template that declares nothing reads the ticked pictures as they are (no list, nothing missing). Pure. */
export function templateInputs(
  t: Pick<HelperTemplate, "needs"> | null,
  pics: readonly { url: string; kind: HelperPicKind; off?: boolean }[],
  her: { name: string | null; bust: string | null; body: string | null },
): { list: TemplateInput[]; missing: string | null } {
  const needs = t?.needs ?? [];
  const ticked = pics.filter((p) => !p.off);
  let next = 0;
  const list = needs.map((x, i): TemplateInput => {
    const url = x.from ? her[x.from] : (ticked[next++]?.url ?? null);
    return { n: i + 1, label: x.label, optional: x.optional, url, kind: x.kind, from: x.from ?? null };
  });
  const gone = list.find((x) => !x.optional && !x.url);
  const missing = !gone ? null
    : !gone.from ? `Add ${gone.label.charAt(0).toLowerCase()}${gone.label.slice(1)}`
    : !her.name ? "Pick her: her pictures come from the character"
    : `${her.name} has no ${gone.from} picture yet (Characters)`;
  return { list, missing };
}

/** the dialog's list: the account's own templates (a row naming a former built-in left out — TM1) */
export const listedTemplates = (saved: readonly HelperTemplate[]): HelperTemplate[] => saved.filter((t) => !t.hidden && t.text.trim());

// ── reading stored values (the route, a stamp) ──────────────────────────────────────────────────────────────────────
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown, max = 100_000) => (typeof v === "string" ? v.slice(0, max) : "");
const kindOf = (v: unknown): HelperPicKind => (v === "video" ? "video" : "image");
const isUrl = (v: unknown): v is string => typeof v === "string" && /^https?:\/\//.test(v);

export function readNeeds(v: unknown): HelperNeed[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter(isObj)
    .slice(0, HELPER_LIMITS.pictures)
    .map((n) => ({ label: str(n.label, 80).trim() || "A picture", optional: n.optional === true, kind: n.kind === "video" || n.kind === "image" ? n.kind : "any", ...(n.from === "bust" || n.from === "body" ? { from: n.from } : {}) }));
}
export function readExamples(v: unknown): HelperExample[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter(isObj)
    .slice(0, HELPER_LIMITS.examples)
    .map((e) => ({
      name: str(e.name, 80).trim() || "Example",
      pictures: (Array.isArray(e.pictures) ? e.pictures : []).filter(isObj).filter((p) => isUrl(p.url)).slice(0, HELPER_LIMITS.pictures + 1).map((p) => ({ url: p.url as string, kind: kindOf(p.kind) })),
      note: str(e.note, HELPER_LIMITS.note),
      answer: str(e.answer, 20_000),
      model: str(e.model, 200),
    }));
}
/** a stored template (a workflow_presets row's name + values) */
export function readHelperTemplate(id: string, name: string, values: unknown, updatedAt: string | null): HelperTemplate {
  const o = isObj(values) ? values : {};
  // TM1: a row naming a built-in (an edit of a former built-in, or the marker of one deleted) is not listed
  const hidden = typeof o.builtin === "string" ? { hidden: true as const } : {};
  return { id, name, line: str(o.line, HELPER_LIMITS.line), writes: str(o.writes, 80), needs: readNeeds(o.needs), text: str(o.text, HELPER_LIMITS.text), examples: readExamples(o.examples), updatedAt, ...hidden };
}
/** why a template cannot be saved (null = it can) */
export function helperTemplateRefusal(t: { name: unknown; text: unknown }): string | null {
  if (typeof t.name !== "string" || !t.name.trim()) return "Give it a name.";
  if (t.name.trim().length > HELPER_LIMITS.name) return `A name is at most ${HELPER_LIMITS.name} characters.`;
  if (typeof t.text !== "string" || !t.text.trim()) return "Write the template's text.";
  if (t.text.length > HELPER_LIMITS.text) return `A template is at most ${HELPER_LIMITS.text} characters.`;
  return null;
}

/** the helper's draft from storage or a stamp; anything else → null */
export function readHelperDraft(v: unknown): HelperDraft | null {
  if (!isObj(v) || v.v !== 1 || !str(v.model)) return null;
  const pictures = (Array.isArray(v.pictures) ? v.pictures : [])
    .filter(isObj)
    .filter((p) => isUrl(p.url))
    .slice(0, 24)
    .map((p): StudioPic => ({ url: p.url as string, kind: kindOf(p.kind), label: str(p.label, 120), from: str(p.from, 120), ...(p.off === true ? { off: true as const } : {}) }));
  return { v: 1, model: str(v.model, 200), templateId: str(v.templateId, 80) || null, text: str(v.text, HELPER_LIMITS.text), note: str(v.note, HELPER_LIMITS.note), look: str(v.look, 2000) || DEFAULT_LOOK, pictures };
}
/** a kept Prompt-tool draft on a former built-in (TM1: none left) → no template, no text; one on Gemini 4 Neon, the
 *  default before PR1 → the picture reader. Pure. */
export function migrateHelperDraft(d: HelperDraft): HelperDraft {
  const m = d.model === PICTURE_READER_BEFORE ? { ...d, model: HELPER_DEFAULT_MODEL } : d;
  return m.templateId?.startsWith("builtin:") ? { ...m, templateId: null, text: "" } : m;
}
export function readHelperStamp(v: unknown): HelperStamp | null {
  const d = readHelperDraft(v);
  if (!d || !isObj(v)) return null;
  return { ...d, templateName: str(v.templateName, 120) || null, answer: typeof v.answer === "string" ? v.answer.slice(0, 20_000) : null, runId: str(v.runId, 64) || null };
}
