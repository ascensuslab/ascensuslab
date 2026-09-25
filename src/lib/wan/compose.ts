// Wan 3.0 character replacement — THE composer: fill.py ported function for function (handoff §4;
// camelCase names, same behaviour). One job in → the upload order + the English prompt out.
// Pure and isomorphic: the Studio's live preview and /api/video's real submit run this same code,
// so the prompt the user skims IS the prompt that ships (rule 15) — unless the user edits it by
// hand (wanStart.ts's promptOverride, 2026-09-25d). `npm run wan:golden` proves it still
// reproduces the six golden prompts of the Python byte for byte, plus the repo's own cases (07-props).
// Labelled references (props, 2026-09-25d) are the repo's addition: uploaded after the background,
// one PROP line each in the References, one sentence in the Constraints.
// No LLM here: Gemini (analyze.ts) only fills slots — targets, body sizes, keep, notes, changes,
// description — through mergeAnalysis(); every word of the prompt comes from the templates.

import { BODY_WORDS, type WanBodyWord } from "./bodyWords";
import { SECTIONS, render, sections, tidy, type WanSection } from "./render";
import { CHARACTER, JOB, PROP } from "./templates";
import {
  WAN_SCALES, WanJobError, hasPic, picUrl,
  type ComposeResult, type WanAnalysis, type WanBody, type WanCharacter, type WanFigure,
  type WanGender, type WanJob, type WanPictureRole, type WanScale, type WanUpload,
} from "./types";

export const MAX_IMAGES = 10;           // Wan 3.0 takes at most 10 reference pictures (rule 13: refuse, never drop)
export const MAX_CHANGES = 8;           // changes from the user's notes that reach the prompt
export const MAX_NOTES = 6;             // Gemini's clip facts that reach the prompt
export const MAX_DESCRIPTION = 3;       // sentences of Gemini's clip description that reach the prompt
export const MAX_PROMPT_CHARS = 20000;  // Wan 3.0 prompt cap
export const CLIP_MAX_SECONDS = 15;     // reference video cap
export const TOTAL_MAX_SECONDS = 30;    // clip + output together
export const MAX_PEOPLE = 3;            // people one job replaces (the UI's cap; checkJob, like fill.py, does not check it)
export const MAX_PROPS = 6;             // labelled references (props) one job takes; the 10-picture cap still rules
export const MAX_PROP_LABEL = 120;      // a reference's label, in characters (one line, no @)
/** checkJob's refusal for a reference whose label is missing, too long, multi-line or holds an @. */
export const PROP_LABEL_ERROR = "Give the reference a short label, e.g. 'the red Porsche'.";

/** A prop label compose() can use: 1–120 characters after trimming, one line, no @ (so it can
 *  never read as a token). */
export function propLabelOk(label: unknown): label is string {
  return typeof label === "string" && label.trim().length > 0 && label.trim().length <= MAX_PROP_LABEL
    && !/[@\n\r\v\f\x85\p{Zl}\p{Zp}]/u.test(label);
}

/** The key of an upload in compose()'s and analyze.ts's token maps: `char:role` — plus `:index`
 *  for a prop, so every reference has its own entry and the old keys never change. */
export const uploadKey = (char: number | null, role: WanUpload["role"], index?: number): string =>
  index === undefined ? `${char}:${role}` : `${char}:${role}:${index}`;

/** What a character is built from (the task's "built from …"); only the face is required. */
const BUILT_FROM = ["face", "body", "expressions"] as const;
/** A character's pictures, in upload order. */
export const PICS: readonly WanPictureRole[] = [...BUILT_FROM, "outfit"];
const GENDER: Record<WanGender, Record<"sub" | "Sub" | "pos" | "Pos" | "person", string>> = {
  woman: { sub: "she", Sub: "She", pos: "her", Pos: "Her", person: "woman" },
  man: { sub: "he", Sub: "He", pos: "his", Pos: "His", person: "man" },
};
const DEFAULT_TARGET: Record<WanGender, string> = { woman: "the woman in @Video1", man: "the man in @Video1" };
// the task's "except where … at the end" clause, by (changes, extra instruction)
const EXCEPT: Record<string, string> = {
  "1,0": ", except where the changes at the end say otherwise",
  "0,1": ", except where the extra instruction at the end says otherwise",
  "1,1": ", except where the changes and the extra instruction at the end say otherwise",
};

/** "Subject N" for the character at index i — the label Gemini's assignments and bodies carry. */
export const wanLabel = (i: number): string => `Subject ${i + 1}`;

/** The sizes on one scale, in body_words.json order (the body-size schema's enum). */
export const wanSizes = (scale: WanScale): string[] => Object.keys(BODY_WORDS[scale]);

// ── Python semantics ─────────────────────────────────────────────────────
/** Python's bool() of a dict: {} is false (in JS every object is true). */
const filled = <T extends object>(o: T | null | undefined): o is T => !!o && Object.keys(o).length > 0;
/** Python's `key in dict` — own keys only, so "constructor" is never a size. */
const hasKey = (o: object, key: unknown): key is string =>
  typeof key === "string" && Object.prototype.hasOwnProperty.call(o, key);
/** str.split() — runs of whitespace, no empty pieces. */
const words = (s: string): string[] => s.split(/\s+/).filter(Boolean);

// Python's str.isprintable() is false for these, besides the ASCII controls: other, format,
// surrogate, private-use and unassigned code points, and every separator but the plain space.
const NOT_PRINTABLE = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]/u;
const hex = (n: number, width: number) => n.toString(16).padStart(width, "0");

/** Python's repr() of a JSON value — the %r in fill.py's (and analyze.py's) messages. */
export function pyRepr(v: unknown): string {
  if (v === null || v === undefined) return "None";
  if (typeof v === "boolean") return v ? "True" : "False";
  if (typeof v === "string") {
    const q = v.includes("'") && !v.includes('"') ? '"' : "'";
    let out = q;
    for (const ch of v) {
      const cp = ch.codePointAt(0)!;
      if (ch === q || ch === "\\") out += "\\" + ch;
      else if (ch === "\t") out += "\\t";
      else if (ch === "\n") out += "\\n";
      else if (ch === "\r") out += "\\r";
      else if (cp < 0x20 || cp === 0x7f) out += "\\x" + hex(cp, 2);
      else if (cp < 0x7f || !NOT_PRINTABLE.test(ch)) out += ch;
      else out += cp <= 0xff ? "\\x" + hex(cp, 2) : cp <= 0xffff ? "\\u" + hex(cp, 4) : "\\U" + hex(cp, 8);
    }
    return out + q;
  }
  if (Array.isArray(v)) return `[${v.map(pyRepr).join(", ")}]`;
  if (typeof v === "object") return `{${Object.entries(v).map(([k, x]) => `${pyRepr(k)}: ${pyRepr(x)}`).join(", ")}}`;
  return String(v);
}

// ── text helpers (fill.py's "templates" section) ───────────────────────────
/** "@Image1, @Image2 and @Image3". */
function join(items: string[]): string {
  return items.length < 2 ? items[0] : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** One line (whitespace collapsed), ending in a full stop unless it ends in . ! or ?. */
function sentence(s: string | null | undefined): string {
  const t = words(s || "").join(" ");
  return !t || /[.!?]$/.test(t) ? t : t + ".";
}

function sentences(items: readonly (string | null | undefined)[]): string {
  return items.map(sentence).filter(Boolean).join(" ");
}

/** Takes out { spoken words }: in a replacement the words come from the clip's audio. Only the
 *  changes may carry them, and only when the user's notes gave the exact words (rule 7). */
function noSpeech(text: string | null | undefined): string {
  return (text || "").replace(/\s*\{[^{}]*\}/g, "");
}

/** The first n sentences. */
function first(text: string, n: number): string {
  return words(text).join(" ").split(/(?<=[.!?])\s+/).slice(0, n).join(" ");
}

function bodyWord(scale: WanScale, size: string): WanBodyWord {
  if (!hasKey(BODY_WORDS[scale], size)) throw new Error(`no body words for ${scale} ${pyRepr(size)}`); // Python: KeyError
  return BODY_WORDS[scale][size];
}

/** A woman's sizes {bust, waist, hips, butt} → the four body-word slots (handoff §4.5); all
 *  empty without sizes, which gives the plain "exactly the body in @ImageN" wording. */
export function figureText(figure: WanFigure | null | undefined): Record<"figure" | "figure_list" | "bust_motion" | "bust_fixed", string> {
  if (!filled(figure)) return { figure: "", figure_list: "", bust_motion: "", bust_fixed: "" };
  const parts = WAN_SCALES.map((s) => bodyWord(s, figure[s]));
  const [bust, waist, hips, butt] = parts;
  return {
    figure: `${bust.text}, ${waist.text}, ${hips.text} and ${butt.text}`,
    figure_list: parts.map((p) => p.list).join(", "),
    bust_motion: bust.motion ?? "",
    bust_fixed: bust.fixed ?? "",
  };
}

// ── the job ──────────────────────────────────────────────────────────────
/** The extra instruction: one line, ending in a full stop (rule 10: otherwise verbatim). */
export function normalizeUser(user: string | null | undefined): string {
  return sentence(user);
}

/** → [{token, role, char, url}] in upload order: the clip, then each character's pictures (face,
 *  body, expression sheet, outfit), then the background, then the labelled references (props,
 *  each with its label and its index in job.props) — last, so no earlier token ever shifts.
 *  Wan numbers pictures by upload order.
 *  The face ALWAYS counts, even before it is uploaded, because the prompt always cites it
 *  (handoff §4.4 — fill.py counts it only when present, but its page always sends face: true).
 *  A reference counts only once it has a picture (a row still uploading takes no token). */
export function uploads(job: WanJob): WanUpload[] {
  const out: WanUpload[] = [{ token: "@Video1", role: "video", char: null, url: picUrl(job.clip) }];
  let n = 0;
  (job.characters || []).forEach((c, i) => {
    for (const role of PICS) {
      if (role === "face" || hasPic(c[role])) out.push({ token: `@Image${++n}`, role, char: i, url: picUrl(c[role]) });
    }
  });
  if (hasPic(job.background)) out.push({ token: `@Image${++n}`, role: "background", char: null, url: picUrl(job.background) });
  (job.props || []).forEach((p, index) => {
    if (p && hasPic(p.url)) out.push({ token: `@Image${++n}`, role: "prop", char: null, url: p.url, label: p.label, index });
  });
  return out;
}

/** Throws WanJobError when Wan cannot take the job as it stands; the message says what to change. */
export function checkJob(job: WanJob): void {
  const chars = job.characters || [];
  if (!chars.length) throw new WanJobError("The job has no characters.");
  for (const [i, c] of chars.entries()) {
    if (!hasPic(c.face)) throw new WanJobError(`Subject ${i + 1} has no face picture; every character needs one.`);
    if (c.gender !== "woman" && c.gender !== "man") {
      throw new WanJobError(`Subject ${i + 1}: gender must be woman or man, not ${pyRepr(c.gender)}.`);
    }
    for (const s of filled(c.figure) ? WAN_SCALES : []) {
      if (!hasKey(BODY_WORDS[s], c.figure![s])) {
        throw new WanJobError(`Subject ${i + 1}: ${s} must be one of ${wanSizes(s).join(", ")}, not ${pyRepr(c.figure![s])}.`);
      }
    }
  }
  const pics = uploads(job).filter((u) => u.role !== "video");
  const refs = pics.filter((u) => u.role === "prop");
  if (refs.some((u) => !propLabelOk(u.label))) throw new WanJobError(PROP_LABEL_ERROR);
  if (refs.length > MAX_PROPS) {
    throw new WanJobError(`A job takes at most ${MAX_PROPS} references; remove ${refs.length - MAX_PROPS}.`);
  }
  if (pics.length > MAX_IMAGES) {
    const per = chars.map((_, i) => `Subject ${i + 1}: ${pics.filter((u) => u.char === i).length}`);
    if (hasPic(job.background)) per.push("background: 1");
    if (refs.length) per.push(`references: ${refs.length}`);
    throw new WanJobError(`This job needs ${pics.length} pictures; Wan 3.0 takes at most ${MAX_IMAGES}. Remove ${pics.length - MAX_IMAGES}, `
      + `such as an expression sheet or an outfit. (${per.join(", ")})`);
  }
  if (chars.length > 1 && !chars.every((c) => c.target)) {
    throw new WanJobError("With several characters the prompt must say who in the clip each one replaces: run with "
      + "--analyze (Gemini works it out) or give each character a target.");
  }
}

/** → [target, orig]: who in the clip the character replaces, said once in the task, and how the
 *  rest of the prompt refers to that person. A plain default ("the woman in @Video1") is short
 *  enough to repeat; a longer description is said once, then "the woman Subject 1 replaces in
 *  @Video1". */
function targetOf(c: WanCharacter, label: string): [string, string] {
  const target = (c.target || DEFAULT_TARGET[c.gender]).replace(/\s*,\s*/g, " ").trim().replace(/\.+$/, "");
  if (target === DEFAULT_TARGET.woman || target === DEFAULT_TARGET.man) return [target, target];
  const m = /^the ([\p{L}\p{N}_]+) in @Video1/u.exec(target); // Python's \w is Unicode-aware
  return [target, `the ${m ? m[1] : "person"} ${label} replaces in @Video1`];
}

/** → {uploads, prompt} for a job whose targets are known (or that has one character). The prompt
 *  ends with "\n", like the golden files. Throws WanJobError (checkJob) for a job to fix. */
export function compose(job: WanJob): ComposeResult {
  checkJob(job);
  const order = uploads(job);
  const tok = new Map(order.map((u) => [uploadKey(u.char, u.role, u.index), u.token]));
  const token = (char: number | null, role: WanUpload["role"]) => tok.get(uploadKey(char, role)) ?? "";
  const refs = order.filter((u) => u.role === "prop");
  const chars = job.characters;
  const templates = sections(CHARACTER);
  const pieces = Object.fromEntries(SECTIONS.map((s) => [s, [] as string[]])) as Record<WanSection, string[]>;
  for (const [i, c] of chars.entries()) {
    const label = wanLabel(i);
    const [target, orig] = targetOf(c, label);
    const sized = c.gender === "woman" && hasPic(c.body) && filled(c.figure);
    const v: Record<string, string> = {
      ...GENDER[c.gender], video: "@Video1", label, target, orig,
      woman: c.gender === "woman" ? "1" : "",
      refs: join(BUILT_FROM.filter((r) => tok.has(`${i}:${r}`)).map((r) => token(i, r))),
      ...figureText(sized ? c.figure : null),
      ...Object.fromEntries(PICS.map((r) => [r, token(i, r)])),
    };
    for (const s of SECTIONS) pieces[s].push(tidy(render(templates[s], v)));
  }
  const user = normalizeUser(job.user); // fill.py's callers normalize before compose(); here it is built in
  const changes = sentences((job.changes || []).slice(0, MAX_CHANGES)); // keeps { exact new words }
  const values: Record<string, string> = {
    video: "@Video1", background: token(null, "background"),
    user, changes, except: EXCEPT[`${changes ? 1 : 0},${user ? 1 : 0}`] ?? "",
    description: job.describe ? sentence(first(noSpeech(job.description), MAX_DESCRIPTION)) : "",
    many: chars.length > 1 ? "1" : "",
    keep: sentences((job.keep || []).map(noSpeech)),
    notes: sentences((job.notes || []).slice(0, MAX_NOTES).map(noSpeech)),
    task_people: pieces.task.join(" "), char_refs: pieces.refs.join("\n"),
    char_subjects: pieces.subject.join("\n"), char_constraints: pieces.constraints.join(" "),
    // the labelled references: one PROP line each ("" when none, so [[if props]] drops them)
    props: refs.map((u) => tidy(render(PROP, { token: u.token, label: (u.label ?? "").trim() }))).join("\n"),
    props_tokens: refs.map((u) => u.token).join(", "),
  };
  return { uploads: order, prompt: tidy(render(JOB, values)) + "\n" };
}

// ── a hand-edited prompt (2026-09-25d) ──────────────────────────────────────
/** Every @ImageN / @VideoN a prompt names (analyze.ts's token shape: \d is any Unicode digit). */
const PROMPT_TOKEN = /@(?:Image|Video)\p{Nd}+/gu;
const PICTURE_WORD: Record<WanUpload["role"], string> = {
  video: "clip", face: "face picture", body: "body picture", expressions: "expression sheet",
  outfit: "outfit picture", background: "background picture", prop: "reference picture",
};
/** "Subject 1's face picture" / "the background picture" / 'the reference "the red Porsche"'. */
const pictureWhat = (u: WanUpload): string =>
  u.role === "prop" && u.label ? `the reference "${u.label.trim()}"`
    : u.char === null ? `the ${PICTURE_WORD[u.role]}` : `Subject ${u.char + 1}'s ${PICTURE_WORD[u.role]}`;

export type PromptOverrideCheck = { ok: true; prompt: string } | { ok: false; error: string };

/** A hand-edited prompt against the job's uploads (compose().uploads) → the text that ships
 *  (trimmed), or what to fix. Not empty; ≤ MAX_PROMPT_CHARS; every @ImageN / @Video1 it names is
 *  one of the uploads; every uploaded picture is named at least once. The edit may reword
 *  anything else — this keeps the uploads and the prompt consistent, nothing more. Pure: the
 *  Studio runs it live, startWanJob runs it before anything is written (its errors are 400s). */
export function checkPromptOverride(text: string, order: readonly WanUpload[]): PromptOverrideCheck {
  const prompt = typeof text === "string" ? text.trim() : "";
  if (!prompt) return { ok: false, error: "The edited prompt is empty." };
  if (prompt.length > MAX_PROMPT_CHARS) {
    return { ok: false, error: `The prompt is ${prompt.length.toLocaleString("en-US")} characters; Wan 3.0 takes at most 20,000 characters.` };
  }
  const cited = new Set(prompt.match(PROMPT_TOKEN) ?? []);
  const known = new Set(order.map((u) => u.token));
  const unknown = [...cited].find((t) => !known.has(t));
  if (unknown) return { ok: false, error: `The prompt mentions ${unknown}, which is not one of the uploaded pictures.` };
  const uncited = order.find((u) => u.role !== "video" && !cited.has(u.token));
  if (uncited) {
    return { ok: false, error: `The prompt never mentions ${uncited.token} (${pictureWhat(uncited)}); remove that picture or mention it.` };
  }
  return { ok: true, prompt };
}

/** What mergeAnalysis() reads: a WanAnalyzeResult, or any part of one (a saved draft, a
 *  partial answer) — every field is optional, as with fill.py's .get(). */
export type WanAnalysisInput = {
  analysis?: Partial<WanAnalysis> | null;
  bodies?: readonly Partial<WanBody>[] | null;
  checks?: readonly string[] | null;
};

/** Copy Gemini's targets, body sizes, keep, notes, changes and description into the job. A target
 *  or figure the job already has wins; keep/notes/changes/description are overwritten. → the
 *  problems to show the user (Gemini's own, then the answer checks).
 *  Mutates `job` like fill.py, but never a character object: job.characters becomes a new array
 *  of copies, so merging into a shallow copy of React state leaves that state untouched. */
export function mergeAnalysis(job: WanJob, result: WanAnalysisInput): string[] {
  const data = result.analysis || {};
  const byLabel = new Map((data.assignments || []).map((a) => [a.label, a]));
  const sizes = new Map((result.bodies || []).map((b) => [b.label, b]));
  job.characters = job.characters.map((c, i) => {
    const a = byLabel.get(wanLabel(i));
    const b = sizes.get(wanLabel(i));
    const out = { ...c };
    if (filled(a) && !c.target) out.target = a.target || "";
    if (filled(b) && !filled(c.figure)) out.figure = Object.fromEntries(WAN_SCALES.map((s) => [s, b[s]])) as WanFigure;
    return out;
  });
  job.keep = data.keep || [];
  job.notes = data.notes || [];
  job.changes = data.changes || [];
  job.description = data.description || "";
  return [...(data.problems || []), ...(result.checks || [])];
}
