// The Studio's helper box (Create · Studio slice 2, 2026-12-01 — the designer's handoff, sections 4 and 5). Pure: no
// React, no network, no server module — the helper's hooks, the templates route and scripts/studio-play-golden.mts read
// it.
//
// The Prompt tool: an OpenRouter LLM (Gemini 4 Neon by default — the reel recipe's writer) reads the helper's own
// pictures and reels with a TEMPLATE and writes the prompt. A template's text has three kinds of slot:
//   @1, @2…     its numbered inputs (the helper's ticked tiles, in order, pictures and reels counted together); sent as
//               "[1]", and each file goes in labelled "[1]" (one file alone goes in unlabelled, as the recipe sends it)
//   {{look}}    her look — how Neon writes her in ("instead write that she is …"); per character, ARIA_LOOK's words by
//               default (the reel recipe's own default, src/lib/reels/prompts.ts readLook)
//   {{note}}    your note — the one thing people write; empty = the slot goes and the text reads as written
// The answer is never pasted for you: Ready → Copy → paste in the composer's prompt.
//
// A template is the account's (workflow_presets "studio:helper", src/lib/studio/helperTemplates.ts) or one of the five
// built-ins below; a saved row whose `builtin` names one replaces it (an edit or an example saved on a built-in).

import { ARIA_LOOK, NEON_MOTION, neonDescribe } from "@/lib/reels/prompts";
import { REEL_NEON } from "@/lib/reels/definition";
import type { StudioPic } from "@/lib/studio/play";
import type { WorkflowDefinition } from "@/lib/workflows/types";

export type HelperPicKind = "image" | "video";
/** one input a template reads: "The reel to remake", "An outfit" (optional) */
export type HelperNeed = { label: string; optional: boolean; kind: HelperPicKind | "any" };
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

export const HELPER_DEFAULT_MODEL = REEL_NEON;
/** the short list of the model menu (the rest behind "All models"), in order */
export const HELPER_MODELS: readonly string[] = [REEL_NEON, "google/gemini-3.8-flash", "x-ai/grok-4.7"];
/** what one call takes (the llm node: ≤ 10 pictures, ≤ 1 clip) */
export const HELPER_LIMITS = { pictures: 10, reels: 1, reelSeconds: 30, note: 2000, text: 8000, examples: 6, count: 100, name: 80, line: 200 } as const;
export const DEFAULT_LOOK = ARIA_LOOK.describe;

/** a slot in a template's text: @1… · {{look}} · {{note}} */
export const HELPER_TOKEN_RE = /@(\d{1,2})(?![\w])|\{\{(look|note)\}\}/g;

export const newHelperDraft = (): HelperDraft => ({ v: 1, model: HELPER_DEFAULT_MODEL, templateId: BUILTIN_IDS.describe, text: BUILTINS[0].text, note: "", look: DEFAULT_LOOK, pictures: [] });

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

// ── the five built-ins (the handoff's section 5: the reel recipe's own words where it has them) ─────────────────────
const NOTE = "{{note}}";
const lastSentence = (text: string, tail: string) => {
  if (!text.endsWith(tail)) throw new Error(`built-in template: "${tail}" is not its end`);
  return `${text.slice(0, -tail.length)}${NOTE} ${tail}`;
};
const DESCRIBE_TAIL = "Reply with only the paragraph, no headings.";
const MOTION_TAIL = "Reply with only the script, no headings.";
export const BUILTIN_IDS = { describe: "builtin:describe-frame", remake: "builtin:remake-reel", read: "builtin:read-reel", motion: "builtin:motion-script", fromReel: "builtin:prompt-from-reel" } as const;

const b = (key: string, t: Omit<HelperTemplate, "id" | "builtin" | "examples" | "updatedAt">): HelperTemplate => ({ id: `builtin:${key}`, builtin: key, examples: [], updatedAt: null, ...t });
export const BUILTINS: readonly HelperTemplate[] = [
  b("describe-frame", {
    name: "Describe the frame, with her look",
    line: "One paragraph that remakes this picture with her in it. For the swap.",
    writes: "one paragraph",
    needs: [{ label: "The frame", optional: false, kind: "image" }],
    // the reel recipe's swap writer (neonDescribe), her look as the slot
    text: lastSentence(neonDescribe({ ...ARIA_LOOK, describe: "{{look}}" }), DESCRIBE_TAIL),
  }),
  b("remake-reel", {
    name: "Remake a reel, with other pieces",
    line: "The reel's moment with her in it, and the outfit, place or prop you add.",
    writes: "one paragraph",
    needs: [
      { label: "The reel to remake", optional: false, kind: "video" },
      { label: "An outfit", optional: true, kind: "image" },
      { label: "A place", optional: true, kind: "image" },
      { label: "A prop", optional: true, kind: "image" },
    ],
    text: "Watch reel @1. Write ONE paragraph (120 to 180 words) that describes its best moment so an image model can recreate it with a different woman in it: the place, the light, the camera, her pose and expression, and her clothes. Then change only what the other references show: the outfit from @2, the place from @3, the prop from @4; keep everything else from @1. Do NOT describe the original woman; instead write that she is {{look}}. {{note}} Reply with only the paragraph.",
  }),
  b("read-reel", {
    name: "Read the reel",
    line: "Finds the frame to remake, says if the reel is usable, and what must stay.",
    writes: "five short lines",
    needs: [{ label: "The reel", optional: false, kind: "video" }],
    text: "Watch this reel, a phone video of one woman. Reply in five short lines: 1. the time of the best keyframe to remake (her face visible and sharp, nothing in front of her); 2. usable, yes or no, and why in a few words; 3. how many people are in it; 4. what must stay exactly the same (the place, the light, the camera, the outfit); 5. three to five subtle scene changes that keep it the same moment. {{note}} No other text.",
  }),
  b("motion-script", {
    name: "Motion script",
    line: "What she does, second by second, for the video.",
    writes: "a motion script",
    needs: [{ label: "The reel", optional: false, kind: "video" }],
    // the reel recipe's motion writer (NEON_MOTION), word for word
    text: lastSentence(NEON_MOTION, MOTION_TAIL),
  }),
  b("prompt-from-reel", {
    name: "Prompt from a reel",
    line: "A new video of the same moment, made from scratch. For Seedance 2.5.",
    writes: "a video prompt",
    needs: [{ label: "The reel", optional: false, kind: "video" }],
    text: "Watch this reel, a phone video of one woman. Write a prompt for a video model that makes a NEW video of the same moment from scratch, with a different woman in it: the place, the light, the camera and how it moves, what she does second by second, her expression, and her clothes. Do NOT describe the original woman; instead write that she is {{look}}. Keep it under 200 words. {{note}} Reply with only the prompt.",
  }),
];

/** the dialog's list: the built-ins (each replaced by the account's copy of it, when it has one; one the account deleted
 *  left out), then the account's own */
export function mergeTemplates(saved: readonly HelperTemplate[]): HelperTemplate[] {
  const copies = new Map(saved.filter((t) => t.builtin).map((t) => [t.builtin!, t] as const));
  return [
    ...BUILTINS.map((t) => copies.get(t.builtin!) ?? t).filter((t) => !t.hidden),
    ...saved.filter((t) => !t.hidden && (!t.builtin || !BUILTINS.some((x) => x.builtin === t.builtin))),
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
    .map((n) => ({ label: str(n.label, 80).trim() || "A picture", optional: n.optional === true, kind: n.kind === "video" || n.kind === "image" ? n.kind : "any" }));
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
  const hidden = builtin && o.hidden === true ? { hidden: true as const } : {};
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
export function readHelperStamp(v: unknown): HelperStamp | null {
  const d = readHelperDraft(v);
  if (!d || !isObj(v)) return null;
  return { ...d, templateName: str(v.templateName, 120) || null, answer: typeof v.answer === "string" ? v.answer.slice(0, 20_000) : null, runId: str(v.runId, 64) || null };
}
