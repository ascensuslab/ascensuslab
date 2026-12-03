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
// A template is the account's (workflow_presets "studio:helper", src/lib/studio/helperTemplates.ts) or the built-in
// below; a saved row whose `builtin` names one replaces it (an edit or an example saved on a built-in).
// CSW6 (2026-12-01, the owner: "remove all those templates on the prompt engine and also add my template that works for
// the swap, and show ofc what it's expected to take"): the five built-ins are gone (an account's copy of one is hidden
// with it; its own templates stay) and the one built-in is "Swap · Body match" — Character swap's Neon call for template
// B, built by the recipe's own builder (src/lib/characterSwap/templates.ts neonFields: the system prompt, the picture,
// her bust, her body, the user message, its max_tokens and temperature), never a second copy of its words. A template
// declares its inputs in order (`needs`); one taken `from` her (bust, body) is filled from the character, the others from
// the tool's ticked pictures; a required one missing keeps Write off with the reason (templateInputs).

import { NEON_MOTION, readLook } from "@/lib/reels/prompts";
import { SYSTEM_POSE, neonFields, neonSystem } from "@/lib/characterSwap/templates";
import { MODELS, PICTURE_READER_BEFORE } from "@/lib/llm-models";
import { DESCRIBE_INSTRUCTIONS, DESCRIBE_REFS_INSTRUCTIONS } from "@/lib/describeGenerate/template";
import type { StudioPic } from "@/lib/studio/play";
import type { WorkflowDefinition } from "@/lib/workflows/types";

export type HelperPicKind = "image" | "video";
/** one input a template reads: "The reel to remake", "An outfit" (optional); `from` her = filled from the character
 *  (her bust / body picture, Character swap's rule), else the next ticked picture */
export type HelperNeed = { label: string; optional: boolean; kind: HelperPicKind | "any"; from?: "bust" | "body" };
/** a run kept as an example of use: its inputs, the note it was given, what the model wrote */
export type HelperExample = { name: string; pictures: { url: string; kind: HelperPicKind }[]; note: string; answer: string; model: string };
export type HelperTemplate = {
  /** a saved one's uuid, or "builtin:<key>" */
  id: string;
  /** the built-in it is (a saved copy of a built-in names it too) — null = the account's own */
  builtin: string | null;
  name: string;
  /** one line under the name */
  line: string;
  /** what it writes ("one paragraph") — the detail's "Reads … · writes …" */
  writes: string;
  needs: HelperNeed[];
  text: string;
  examples: HelperExample[];
  updatedAt: string | null;
  /** a built-in the account deleted (its row keeps the built-in's key; the dialog's "Bring back" undoes it) */
  hidden?: true;
  /** a built-in whose call is a recipe's (CSW6): Character swap's Neon call for Body / Pose match (MP2: the text is its
   *  instructions) */
  recipe?: "swap-body" | "swap-pose";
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

export const newHelperDraft = (): HelperDraft => ({ v: 1, model: HELPER_DEFAULT_MODEL, templateId: BUILTIN_IDS.swapBody, text: BUILTINS[0].text, note: "", look: DEFAULT_LOOK, pictures: [] });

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

// ── the built-in (CSW6: the five of slice 2 removed on the owner's word; one left, the swap's) ──────────────────────
// MP2 (2026-12-02, the owner: "the template should actually be the instruction, the ask is very simple"): a swap
// template is what Neon is TOLD — its instructions (the system prompt) — and the ask stays the recipe's short user
// message. The two built-ins are the match's own instructions (neonSystem), never a second copy of their words. The
// CSW6 built-in "swap-body-match" held the ask; it is retired (an account's copy of it — an edited ask — is hidden with
// it, its row kept).
export const SWAP_BODY_KEY = "swap-body-instructions";
export const SWAP_POSE_KEY = "swap-pose-instructions";
/** MO2: the video swap's motion script (the reel recipe's NEON_MOTION) — "motion-script" was a retired slice-2 key */
export const MOTION_KEY = "motion-script-neon";
export const MOTION_TEMPLATE_NAME = "Motion script";
/** Describe & generate's instructions, the owner's picks (DG3: A the default, C when Neon also sees her references;
 *  lib/describeGenerate/template.ts) */
export const DESCRIBE_KEY = "describe-instructions";
export const DESCRIBE_TEMPLATE_NAME = "Describe · a192 style";
/** DG3: C — Neon also sees her references */
export const DESCRIBE_REFS_KEY = "describe-refs-instructions";
export const DESCRIBE_REFS_TEMPLATE_NAME = "Describe · a192 style, sees her references";
const OLD_SWAP_BODY_KEY = "swap-body-match";
export const BUILTIN_IDS = { swapBody: `builtin:${SWAP_BODY_KEY}`, swapPose: `builtin:${SWAP_POSE_KEY}`, motion: `builtin:${MOTION_KEY}`, describe: `builtin:${DESCRIBE_KEY}`, describeRefs: `builtin:${DESCRIBE_REFS_KEY}` } as const;
/** the built-in template a Character swap try's meta prompt started from, by its match */
export const swapTemplateName = (match: "body" | "pose"): string => (match === "body" ? "Swap · Body match" : "Swap · Pose match");

const b = (key: string, t: Omit<HelperTemplate, "id" | "builtin" | "examples" | "updatedAt">): HelperTemplate => ({ id: `builtin:${key}`, builtin: key, examples: [], updatedAt: null, ...t });
export const BUILTINS: readonly HelperTemplate[] = [
  b(SWAP_BODY_KEY, {
    name: swapTemplateName("body"),
    line: "Character swap's Body match instructions (template B): the picture's scene, written with her own body.",
    writes: "one paragraph",
    needs: [
      { label: "The picture to reproduce", optional: false, kind: "image" },
      { label: "Her bust", optional: false, kind: "image", from: "bust" },
      { label: "Her body", optional: false, kind: "image", from: "body" },
    ],
    // what Neon is told: the match's system prompt (its pictures and its short ask come from neonFields)
    text: neonSystem("body"),
    recipe: "swap-body",
  }),
  b(SWAP_POSE_KEY, {
    name: swapTemplateName("pose"),
    line: "Character swap's Pose match instructions (template A): the picture's scene as it shows it.",
    writes: "one paragraph",
    needs: [{ label: "The picture to reproduce", optional: false, kind: "image" }],
    text: SYSTEM_POSE,
    recipe: "swap-pose",
  }),
  b(MOTION_KEY, {
    name: MOTION_TEMPLATE_NAME,
    line: "The video swap's motion prompt: a second-by-second motion script of the reel, for Wan.",
    writes: "a motion script",
    needs: [{ label: "The reel", optional: false, kind: "video" }],
    text: NEON_MOTION,
  }),
  b(DESCRIBE_KEY, {
    name: DESCRIBE_TEMPLATE_NAME,
    line: "Describe & generate (the default): the original described as a full Seedream prompt in the a192 style: identity, a precise, flattering pose, outfit, background, light, camera.",
    writes: "the whole prompt",
    needs: [{ label: "The original to describe", optional: false, kind: "image" }],
    text: DESCRIBE_INSTRUCTIONS,
  }),
  b(DESCRIBE_REFS_KEY, {
    name: DESCRIBE_REFS_TEMPLATE_NAME,
    line: "Describe & generate: the a192 style, with DeepSeek also seeing her references (after the original) so the words suit her.",
    writes: "the whole prompt",
    needs: [
      { label: "The original to describe", optional: false, kind: "image" },
      { label: "Her references", optional: false, kind: "image" },
    ],
    text: DESCRIBE_REFS_INSTRUCTIONS,
  }),
];
/** the keys of the slice-2 built-ins, removed (CSW6): an account's copy of one is hidden with them */
export const RETIRED_BUILTINS: readonly string[] = ["describe-frame", "remake-reel", "read-reel", "motion-script", "prompt-from-reel", OLD_SWAP_BODY_KEY];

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

/** a recipe template's llm call (CSW6): Character swap's own Neon call (neonFields — the system prompt, the pictures in
 *  order, the user message, max_tokens, temperature) on the tool's model; MP2: `told` (the template's text as edited for
 *  this run) is the system prompt — the instructions; the short ask stays the recipe's. Pure. */
export function recipeCall(t: Pick<HelperTemplate, "recipe">, model: string, inputs: readonly TemplateInput[], told: string): Record<string, unknown> | null {
  if (t.recipe !== "swap-body" && t.recipe !== "swap-pose") return null;
  const match = t.recipe === "swap-body" ? "body" : "pose";
  const [place, bust, body] = inputs.map((x) => x.url);
  if (!place || (match === "body" && (!bust || !body))) return null;
  const call = neonFields(match, place, match === "body" ? [bust!, body!] : []);
  return { ...call, model, system: told.trim() || call.system };
}
/** the recipe call as a one-step workflow (History shows its request and answer), as helperDefinition */
export function recipeDefinition(m: { name: string }, call: Record<string, unknown>): WorkflowDefinition {
  return {
    name: `Prompt · ${m.name}`.slice(0, 80),
    version: 1,
    inputs: [],
    steps: [{ key: "run", kind: "llm", title: `LLM · ${m.name}`.slice(0, 80), with: { ...call }, retry: { on: "transient", times: 1 }, timeoutS: 300 }],
    outputs: [{ key: "text", from: "$steps.run.outputs.text" }],
  };
}

/** the dialog's list: the built-ins (each replaced by the account's copy of it, when it has one; one the account deleted
 *  left out), then the account's own */
export function mergeTemplates(saved: readonly HelperTemplate[]): HelperTemplate[] {
  const copies = new Map(saved.filter((t) => t.builtin).map((t) => [t.builtin!, t] as const));
  return [
    // a copy of a recipe built-in (an edit, an example) keeps the recipe and its inputs: the call is the recipe's
    ...BUILTINS.map((t) => {
      const c = copies.get(t.builtin!);
      return c ? (t.recipe ? { ...c, recipe: t.recipe, needs: t.needs } : c) : t;
    }).filter((t) => !t.hidden),
    ...saved.filter((t) => !t.hidden && t.text.trim() && (!t.builtin || !BUILTINS.some((x) => x.builtin === t.builtin))),
  ];
}
/** the built-ins the account deleted (Bartolic, 2026-12-01: "i cant delete the default templates"), as the built-in */
export function hiddenBuiltins(saved: readonly HelperTemplate[]): HelperTemplate[] {
  const gone = new Set(saved.filter((t) => t.builtin && t.hidden).map((t) => t.builtin!));
  return BUILTINS.filter((t) => gone.has(t.builtin!));
}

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
  const builtin = typeof o.builtin === "string" && BUILTINS.some((x) => x.builtin === o.builtin) ? o.builtin : null;
  // a copy of a removed built-in (CSW6) is hidden with it
  const retired = typeof o.builtin === "string" && RETIRED_BUILTINS.includes(o.builtin);
  const hidden = (builtin && o.hidden === true) || retired ? { hidden: true as const } : {};
  return { id, builtin, name, line: str(o.line, HELPER_LIMITS.line), writes: str(o.writes, 80), needs: readNeeds(o.needs), text: str(o.text, HELPER_LIMITS.text), examples: readExamples(o.examples), updatedAt, ...hidden };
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
/** a kept Prompt-tool draft on the retired ask built-in (MP2) → the Body match instructions built-in and its text; one
 *  on Gemini 4 Neon, the default before PR1 → the picture reader. Pure. */
export function migrateHelperDraft(d: HelperDraft): HelperDraft {
  const m = d.model === PICTURE_READER_BEFORE ? { ...d, model: HELPER_DEFAULT_MODEL } : d;
  return m.templateId === `builtin:${OLD_SWAP_BODY_KEY}` ? { ...m, templateId: BUILTIN_IDS.swapBody, text: BUILTINS[0].text } : m;
}
export function readHelperStamp(v: unknown): HelperStamp | null {
  const d = readHelperDraft(v);
  if (!d || !isObj(v)) return null;
  return { ...d, templateName: str(v.templateName, 120) || null, answer: typeof v.answer === "string" ? v.answer.slice(0, 20_000) : null, runId: str(v.runId, 64) || null };
}
