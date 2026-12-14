// EP3 Enhance prompt (2026-12-13, docs/changes/2026-12-13-enhance-prompt-ep3.md — the owner: "in the regular standalone
// models, there should be an enhanced prompt option, where you can also select the actual model … it's also gonna take
// in the references … some models cannot take videos … it should show what kind of references are going to get
// inputted … basically what the Claude connector does"): under a plain model's prompt, an OpenRouter LLM the owner picks
// reads what the bar holds — the model and its settings, her (name + description), every tagged reference it can read,
// the prompt as typed (or none) — and writes a better prompt into the box. One press = one call on the owner's own
// OpenRouter key, a one-step run (History shows the request and the answer word for word), stamped params.studio
// { page: "enhance" } so it is never a try. The custom engines (Character swap, Carousel, Motion control, Seedance
// creative, Voice, Describe & generate, Krea 2) write their own prompts and never show it.
// EN1 (2026-12-14, the owner: "enhance should have like a button where you type in the note and the note can even go
// without any prompt there or it could already have a prompt and we want it to enhance it … this way the prompt box stays
// true to it, but the enhance note is hidden unless clicked on"): a note to the model beside the prompt. The box is always
// the prompt itself; the note is what to do with it (or what to write from nothing). The note wins where they differ.
// TB1 (2026-12-14, the owner: "'Enhance the prompt' showed up in the queue, but when I click on it, it doesn't show the
// inputs again with the enhanced prompt … it should take me to the exact inputs I had"): an Enhance keeps the bar it was
// pressed from in its stamp (`bar`: the model, every picture as it was — the left-out ones too —, the settings, her, the
// template, the prompt as typed). Its row in the running-jobs tray opens that bar with the enhanced prompt in the box; an
// answer that lands once the bar has moved on (another model, her, other pictures) is not written over it.
// PURE: no React, no network — useEnhance.ts and scripts/enhance-golden.mts read it.

import { MODELS } from "@/lib/llm-models";
import { NEON_VIDEO_OFF, REEL_NEON } from "@/lib/reels/definition";
import { openedDraft, readStudioStamp, type StudioDraft, type StudioStamp } from "@/lib/studio/play";
import { normalizeTags } from "@/lib/studio/tags";
import type { WorkflowDefinition } from "@/lib/workflows/types";

export type EnhanceKind = "image" | "video" | "audio";
/** a reference of the bar as the prompt's tags name it (TagPrompt's TagRef) */
export type EnhanceRef = { tag: string; url: string; kind: EnhanceKind; label?: string; from?: string; poster?: string };
/** what the picked LLM takes (the catalog's entry) */
export type EnhanceReader = { modelId: string; name: string; vision: boolean; video: boolean; audio: boolean };
/** a reference as the row shows it: sent to the LLM, or left out and why */
export type EnhanceRefView = EnhanceRef & { sent: boolean; why: string | null };

/** the reader's default per Studio: Gemini 3.8 Flash in both (DG12, 2026-12-14 — the owner: "make the gemini 3.8 the
 *  default describer … also in the prompt enhance"; the Image Studio's was DeepSeek V4.1 Flash, PR1's cost rule). A model
 *  he picked stays his (kept per Studio, useEnhance) */
export const ENHANCE_DEFAULT: Record<"image" | "video", string> = { image: MODELS.describer, video: MODELS.describer };
/** the model menu's short list (the rest behind "All models"), in order */
export const ENHANCE_MODELS: readonly string[] = [MODELS.pictureReader, "google/gemini-3.8-flash", "x-ai/grok-4.7", "anthropic/claude-sonnet-5.5"];
/** what one call takes (the llm node: ≤ 10 pictures, ≤ 1 clip up to 120 s, ≤ 1 sound) */
export const ENHANCE_LIMITS = { pictures: 10, videos: 1, sounds: 1, clipSeconds: 120, prompt: 8000, note: 2000 } as const;
/** a clip's seconds the price is read for (its real length is measured on the worker) */
export const ENHANCE_CLIP_EST_SECONDS = 20;

const KIND_WORD: Record<EnhanceKind, [string, string]> = { image: ["picture", "pictures"], video: ["video", "videos"], audio: ["sound", "sounds"] };

/** which references go to the reader, in the bar's order: a kind it can't read, or past the call's limit, stays out with
 *  the reason (the row greys it). No reader yet (still loading) = all of them, as sent. Pure. */
export function enhanceRefsOf(refs: readonly EnhanceRef[], m: EnhanceReader | null): EnhanceRefView[] {
  const count: Record<EnhanceKind, number> = { image: 0, video: 0, audio: 0 };
  const cap: Record<EnhanceKind, number> = { image: ENHANCE_LIMITS.pictures, video: ENHANCE_LIMITS.videos, audio: ENHANCE_LIMITS.sounds };
  return refs.map((r) => {
    const reads = !m ? true : r.kind === "image" ? m.vision : r.kind === "video" ? m.video : m.audio;
    // PR1: Neon watching a clip is off for its cost (the llm node refuses it)
    if (m && r.kind === "video" && reads && NEON_VIDEO_OFF && m.modelId === REEL_NEON) return { ...r, sent: false, why: `${m.name} watching videos is off for its cost: left out` };
    if (!reads) return { ...r, sent: false, why: `${m!.name} can't ${r.kind === "image" ? "see pictures" : r.kind === "video" ? "watch videos" : "hear sounds"}: left out` };
    if (count[r.kind] >= cap[r.kind]) {
      const [one, many] = KIND_WORD[r.kind];
      return { ...r, sent: false, why: cap[r.kind] === 1 ? `One ${one} per call: left out` : `At most ${cap[r.kind]} ${many} per call: left out` };
    }
    count[r.kind]++;
    return { ...r, sent: true, why: null };
  });
}

/** the instructions (the system message). The owner's tags stay as typed (@img1); the app writes each the model's way
 *  when Generate sends (lib/studio/tags.ts). Pure. */
export function enhanceInstructions(studio: "image" | "video"): string {
  const made = studio === "video" ? "video" : "picture";
  return [
    `You write prompts for an AI ${made} model in Ascensus Lab's Studio, an agency app that makes Instagram-style pictures and videos of AI characters.`,
    "",
    "You get the model and its settings, the character (her name and description) when one is picked, the references the model gets with their tags (@img1, @img2 … pictures, @vid1 … videos, @aud1 … sounds), the owner's draft prompt and the owner's note to you. Either may be empty. The references you can read are attached, each after its tag.",
    "",
    "The draft is the prompt itself. The note is the owner telling you what to do: it is never prompt text.",
    "- A note and no draft: write the prompt from the note and the references, doing what the note asks.",
    "- A draft and a note: change the draft as the note asks and keep the rest of it. Where the note and the draft differ, the note wins.",
    "- A draft and no note: improve the draft. Keep everything it asks for and its intent; add nothing that goes against it.",
    "- Neither: write the prompt from the references.",
    "- Never copy the note into the prompt as an instruction (\"make it more realistic\", \"change her outfit\"): write what it asks for into the scene itself.",
    "",
    `Write ONE prompt for that ${made} model:`,
    "- Refer to the references only by their tags, written exactly as given (@img1), and say what each one is for (her face and identity, her body, the outfit, the pose, the place) from what you see in it. Never use a tag that is not listed. A reference that is not attached: keep it the way the draft or the note uses it and don't guess what it shows.",
    "- Take her identity from the references that show her: don't describe her face. Her description, when given, is how she is written in.",
    studio === "video"
      ? "- Be concrete and visual: the subject, pose and micro-movements, expression, outfit, setting, light, camera, lens and framing, then the motion in order with its timing and the camera's movement."
      : "- Be concrete and visual: the subject, pose and micro-pose, expression, outfit, setting, light, camera, lens and framing.",
    "- Keep the look the owner asks for; when they say nothing about it, aim for a real, candid Instagram look, not a studio render.",
    "- One paragraph of plain English, as long as the model works best with (usually 60 to 200 words; a longer draft may stay long).",
    "- Answer with the prompt only: no title, no quotes, no notes, no markdown.",
  ].join("\n");
}

export type EnhanceAsk = {
  studio: "image" | "video";
  /** the model Generate runs ("Seedream v5.5 Edit") */
  model: string;
  /** the settings as Generate sends them, in words */
  settings: readonly { label: string; value: string }[];
  /** her name and description (null: nobody picked) */
  her: { name: string; description: string } | null;
  refs: readonly EnhanceRefView[];
  /** the prompt in the box now */
  prompt: string;
  /** EN1: the owner's note to the model ("" = none) */
  note: string;
};

const refLine = (r: EnhanceRefView) => {
  const what = [KIND_WORD[r.kind][0], [r.from, r.label].filter((x) => x && x.trim()).join(" · ")].filter(Boolean).join(", ");
  return `@${r.tag} — ${what} — ${r.sent ? "attached below" : `not attached (${r.why?.replace(/: left out$/, "") ?? "left out"}); the model still gets it`}`;
};

/** the user message's text: the facts, then the draft as typed and the note. Pure. */
export function enhanceText(a: EnhanceAsk): string {
  const lines = [
    `Studio: the ${a.studio === "video" ? "Video" : "Image"} Studio (the model makes a ${a.studio === "video" ? "video" : "picture"}).`,
    `Model: ${a.model}.`,
  ];
  if (a.settings.length) lines.push(`Settings: ${a.settings.map((s) => `${s.label} ${s.value}`).join(" · ")}.`);
  if (a.her) lines.push(`Character: ${a.her.name}.${a.her.description.trim() ? ` Her description: ${a.her.description.trim()}` : ""}`);
  lines.push("", a.refs.length ? "References (the model gets them with these tags):" : "References: none.");
  for (const r of a.refs) lines.push(refLine(r));
  const p = a.prompt.trim().slice(0, ENHANCE_LIMITS.prompt);
  const n = a.note.trim().slice(0, ENHANCE_LIMITS.note);
  lines.push("", p ? `The owner's draft prompt:\n<<<\n${p}\n>>>` : n ? "The owner's draft prompt is empty: write it from the note and the references." : "The owner's draft prompt is empty: write it from the references.");
  lines.push("", n ? `The owner's note to you (do what it asks; it wins over the draft):\n<<<\n${n}\n>>>` : "No note.");
  return lines.join("\n");
}

export type EnhancePart = { text: string } | { file: string; kind: EnhanceKind };
/** the user message as the llm node's ordered parts: the text, then each attached file after its tag. Pure. */
export function enhanceParts(a: EnhanceAsk): EnhancePart[] {
  const files = a.refs.filter((r) => r.sent).flatMap((r): EnhancePart[] => [{ text: `@${r.tag}` }, { file: r.url, kind: r.kind }]);
  return [{ text: enhanceText(a) }, ...files];
}

/** the call as a one-step workflow (reproducible, as every Studio call: History shows its request and answer). Pure. */
export function enhanceDefinition(m: { modelId: string; name: string }, a: EnhanceAsk): WorkflowDefinition {
  const clip = a.refs.some((r) => r.sent && r.kind === "video");
  return {
    name: `Enhance prompt · ${m.name}`.slice(0, 80),
    version: 1,
    inputs: [],
    steps: [
      {
        key: "run",
        kind: "llm",
        title: `LLM · ${m.name}`.slice(0, 80),
        with: { model: m.modelId, system: enhanceInstructions(a.studio), parts: enhanceParts(a), ...(clip ? { maxSeconds: ENHANCE_LIMITS.clipSeconds } : {}) },
        retry: { on: "transient", times: 1 },
        timeoutS: 300,
      },
    ],
    outputs: [{ key: "text", from: "$steps.run.outputs.text" }],
  };
}

/** the answer as the box takes it: a code fence, a "Prompt:" head and wrapping quotes taken off ("" = no prompt). Pure. */
export function enhancedPrompt(answer: unknown): string {
  if (typeof answer !== "string") return "";
  let t = answer.trim();
  const fence = /^```[a-z]*\s*\n([\s\S]*?)\n?```$/i.exec(t);
  if (fence) t = fence[1].trim();
  t = t.replace(/^(?:\*\*)?(?:enhanced |improved |final )?prompt(?:\*\*)?\s*:\s*(?:\*\*)?\s*/i, "").trim();
  if (/^(["“'])[\s\S]*(["”'])$/.test(t) && t.length > 2) t = t.slice(1, -1).trim();
  return t;
}

/** why Enhance can't go (null = it can). Pure. */
export function enhanceBlocked(o: { reader: EnhanceReader | null; loading: boolean; prompt: string; note?: string; refs: readonly EnhanceRefView[] }): string | null {
  if (!o.reader) return o.loading ? "The models are still loading." : "Pick a model.";
  if (!o.prompt.trim() && !o.note?.trim() && !o.refs.some((r) => r.sent)) return "Write a few words or a note, or add a reference first.";
  return null;
}

// ── TB1: the bar it was pressed from ──────────────────────────────────────────────────────────────────────────────
/** the Enhance run's params.studio: the call (`model` = the LLM, `for` = the model's name the prompt is for) and the bar */
export type EnhanceStamp = { v: 1; page: "enhance"; tool: "image" | "video"; model: string; for: string; bar?: StudioStamp };
/** the stamp's room: the run routes take a Studio object of at most 24 000 characters (the session id is added) — a bar
 *  that would not fit is left out (the call still runs; its row then opens the Studio as it is) */
export const ENHANCE_STAMP_MAX = 20_000;

/** The press's stamp. Pure. */
export function enhanceStampOf(o: { studio: "image" | "video"; llm: string; forModel: string; bar: StudioStamp | null }): EnhanceStamp {
  const head: EnhanceStamp = { v: 1, page: "enhance", tool: o.studio, model: o.llm, for: o.forModel };
  if (!o.bar) return head;
  const full: EnhanceStamp = { ...head, bar: o.bar };
  return JSON.stringify(full).length <= ENHANCE_STAMP_MAX ? full : head;
}

/** a run's params.studio is an Enhance's. Pure. */
export const isEnhanceStamp = (v: unknown): boolean => !!v && typeof v === "object" && (v as { page?: unknown }).page === "enhance";

/** the bar an Enhance was pressed from; null = not an Enhance, or one pressed before TB1 kept it. Pure. */
export function enhanceBarOf(v: unknown): StudioStamp | null {
  return isEnhanceStamp(v) ? readStudioStamp((v as { bar?: unknown }).bar) : null;
}

/** Which setup a bar is, to tell whether the box is still the one Enhance was pressed from: the model, her, the pictures
 *  in use in their order (the prompt's @img1, @img2 … are their places). The prompt and the settings are not part of it.
 *  Pure. */
export function enhanceBarKey(b: { model: string; characterId: string | null; pictures: readonly { url: string; off?: true }[] }): string {
  return JSON.stringify([b.model, b.characterId ?? "", b.pictures.filter((p) => !p.off).map((p) => p.url)]);
}

/** The bar an Enhance opens on: the bar as pressed over `base` (her as she was, nobody included), and the enhanced prompt
 *  in the box once it is written ("" = not yet: the prompt as typed; the template goes with an answer, as in the box).
 *  Pure. */
export function enhancedDraftOf(bar: StudioStamp, answer: string, base: StudioDraft): StudioDraft {
  const d = openedDraft({ studio: bar }, base) ?? base;
  return { ...d, characterId: bar.characterId, ...(answer ? { prompt: normalizeTags(answer), template: null } : {}) };
}
