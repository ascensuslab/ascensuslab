// OC1 (2026-12-07, Adam) · Clean outfit's rules, pure (no I/O): the readers' answers read, the retry decided, the
// verdict, the template pair found by name, and a run's progress read back from its step rows (/active's badge).
//   readPick(json)          CHOOSE's answer → the view, the template, the bottom, micro. No valid answer = Front + back,
//                           micro false (the safe template; no length check).
//   readCheck(json)         CHECK v2's answer → ok | issues | error (no valid answer: the check itself failed).
//   readLength(json)        LENGTH's answer → longer | same | shorter | error.
//   retryEngineOf(…)        the `plan` step: micro + "longer" → GPT Image; else clear issues (or no picture) → Seedream;
//                           else no retry.
//   verdictOf(…)            the `verdict` step: the passing picture and its trace, or why both tries failed. A check
//                           that could not answer accepts the picture with checked: false.
//   pickOutfitPair(list)    « Outfit · Front » / « Outfit · Front + back » among the account's templates (normalised names).
//   cleanTraceOf(rows)      a run's step rows → { view, engine, attempt, checked } so far.
import { OUTFIT_ENGINES, OUTFIT_ENGINE_KEYS, OUTFIT_TEMPLATES, OUTFIT_TEMPLATE_KEYS, type OutfitEngine, type OutfitPrompts, type OutfitTemplate } from "./definition";
import { BOTTOMS, ISSUES, LENGTH_VERDICTS, MICRO_BOTTOMS, VIEWS, type LengthVerdict, type OutfitBottom, type OutfitIssue, type OutfitView } from "./words";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const oneOf = <T extends string>(list: readonly T[], v: unknown): T | null => (typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : null);
/** a reader's words as kept: no link (a run's outputs must carry ONE picture url — outputUrlsOf), at most 300 characters */
const words = (v: unknown): string => (typeof v === "string" ? v.replace(/\bhttps?:\/\/\S+/gi, "").replace(/\s+/g, " ").trim().slice(0, 300) : "");

// ── the readers' answers ─────────────────────────────────────────────────────────────────────────────────────────
export type OutfitPick = { read: boolean; view: OutfitView; template: OutfitTemplate; bottom: OutfitBottom | null; micro: boolean; why: string };
export const isMicro = (bottom: unknown): boolean => oneOf(MICRO_BOTTOMS, bottom) !== null;
export const templateOfView = (view: OutfitView): OutfitTemplate => (view === "front" ? "front" : "frontBack");

/** CHOOSE's answer (the llm step's `json`). No valid view = the reader failed: Front + back, micro false. Pure. */
export function readPick(json: unknown): OutfitPick {
  const view = isObj(json) ? oneOf(VIEWS, json.view) : null;
  if (!view || !isObj(json)) return { read: false, view: "back", template: "frontBack", bottom: null, micro: false, why: "" };
  const bottom = oneOf(BOTTOMS, json.bottom);
  return { read: true, view, template: templateOfView(view), bottom, micro: isMicro(bottom), why: words(json.why) };
}

export type OutfitCheck = { state: "ok" | "issues" | "error"; issues: OutfitIssue[]; reason: string };
/** CHECK v2's answer. Not ok = a known issue listed, or ok: false; no `ok` / no `issues` list = the check failed. Pure. */
export function readCheck(json: unknown): OutfitCheck {
  if (!isObj(json) || typeof json.ok !== "boolean" || !Array.isArray(json.issues)) return { state: "error", issues: [], reason: "" };
  const issues = [...new Set(json.issues.map((x) => oneOf(ISSUES, x)).filter((x): x is OutfitIssue => x !== null))];
  return { state: issues.length || json.ok === false ? "issues" : "ok", issues, reason: words(json.reason) };
}

export type OutfitLength = { state: LengthVerdict | "error"; reason: string };
/** LENGTH's answer. No valid verdict = the check failed. Pure. */
export function readLength(json: unknown): OutfitLength {
  const verdict = isObj(json) ? oneOf(LENGTH_VERDICTS, json.verdict) : null;
  return verdict && isObj(json) ? { state: verdict, reason: words(json.reason) } : { state: "error", reason: "" };
}

// ── the plan ─────────────────────────────────────────────────────────────────────────────────────────────────────
export type OutfitPlan = { retry: boolean; engine: OutfitEngine | null; why: string };
/** The `plan` step: one retry at most. micro + the length "longer" → GPT Image; else clear issues (or the first try made
 *  no picture) → Seedream again; else none. A check that failed is no reason to retry. Pure. */
export function retryEngineOf(i: { micro: boolean; made: boolean; check: OutfitCheck; length: OutfitLength | null }): OutfitPlan {
  if (!i.made) return { retry: true, engine: "seedream", why: "The first try made no picture." };
  if (i.micro && i.length?.state === "longer") return { retry: true, engine: "gpt", why: "The micro bottom came out longer than in the photo." };
  if (i.check.state === "issues") return { retry: true, engine: "seedream", why: issueWords(i.check) };
  return { retry: false, engine: null, why: "" };
}

const ISSUE_WORDS: Record<OutfitIssue, string> = {
  body_or_mannequin: "body or mannequin visible",
  garment_changed: "garment changed",
  shoes_changed: "shoes changed",
  invented_item: "invented item",
  accessory_kept: "accessory kept",
};
const issueWords = (c: OutfitCheck): string => {
  const list = c.issues.map((x) => ISSUE_WORDS[x]).join(", ");
  return [list && `${list[0].toUpperCase()}${list.slice(1)}.`, c.reason].filter(Boolean).join(" ") || "The check found a problem.";
};

// ── the verdict ──────────────────────────────────────────────────────────────────────────────────────────────────
/** one try as the verdict reads it: its picture (null = none came back), the engine, the readers' answers (null = not
 *  called: the length when the bottom is not micro) */
export type OutfitAttempt = { url: string | null; engine: OutfitEngine; check: OutfitCheck | null; length: OutfitLength | null };
export type OutfitClean = {
  view: OutfitView; template: OutfitTemplate; bottom: OutfitBottom | null; micro: boolean;
  engine: OutfitEngine; model: string; attempts: 1 | 2; checked: boolean; reason: string;
};
export type OutfitVerdict = { ok: true; image: string; clean: OutfitClean } | { ok: false; reason: string };

/** why a try fails (null = it passes). A check that could not answer does not fail it. Pure. */
export function attemptFailure(a: OutfitAttempt, micro: boolean): string | null {
  if (!a.url) return "the generation failed";
  if (micro && a.length?.state === "longer") return `the bottom came out longer than in the photo${a.length.reason ? ` (${a.length.reason})` : ""}`;
  if (a.check?.state === "issues") return issueWords(a.check);
  return null;
}
/** whether every check of a passing try answered (the length only for a micro bottom) */
const checkedOf = (a: OutfitAttempt, micro: boolean) => a.check?.state !== "error" && a.check !== null && (!micro || (a.length !== null && a.length.state !== "error"));

/** The `verdict` step: no retry → the first try; a retry → the retry. A passing try → its picture (the run's ONE output
 *  picture) and its trace; else why it failed (the step throws it: the run fails with these words). Pure. */
export function verdictOf(i: { pick: OutfitPick; first: OutfitAttempt; plan: OutfitPlan; second: OutfitAttempt | null }): OutfitVerdict {
  const { pick } = i;
  const last = i.plan.retry ? i.second : i.first;
  if (!last) return { ok: false, reason: "The retry did not run." };
  const failed = attemptFailure(last, pick.micro);
  if (failed || !last.url) {
    const why = failed ?? "the generation failed";
    if (!i.plan.retry) return { ok: false, reason: `Not clean: ${why}` };
    const first = attemptFailure(i.first, pick.micro);
    return { ok: false, reason: `Not clean after a retry with ${OUTFIT_ENGINES[last.engine].short}: ${why}${first ? ` (first try: ${first})` : ""}`.slice(0, 600) };
  }
  return {
    ok: true,
    image: last.url,
    clean: {
      view: pick.view, template: pick.template, bottom: pick.bottom, micro: pick.micro,
      engine: last.engine, model: OUTFIT_ENGINES[last.engine].id, attempts: i.plan.retry ? 2 : 1,
      checked: checkedOf(last, pick.micro), reason: last.check?.reason ?? "",
    },
  };
}

// ── the prompts ──────────────────────────────────────────────────────────────────────────────────────────────────
/** The run's `prompts` input read: every template × engine a string; a missing one takes the same template's other
 *  engine, then the other template's. Pure. */
export function promptsOf(v: unknown): OutfitPrompts {
  const at = (t: OutfitTemplate, e: OutfitEngine): string => {
    const row = isObj(v) ? v[t] : null;
    const s = isObj(row) ? row[e] : null;
    return typeof s === "string" ? s.trim() : "";
  };
  const other = (t: OutfitTemplate): OutfitTemplate => (t === "front" ? "frontBack" : "front");
  const one = (t: OutfitTemplate, e: OutfitEngine) =>
    at(t, e) || OUTFIT_ENGINE_KEYS.map((x) => at(t, x)).find(Boolean) || at(other(t), e) || OUTFIT_ENGINE_KEYS.map((x) => at(other(t), x)).find(Boolean) || "";
  return Object.fromEntries(OUTFIT_TEMPLATE_KEYS.map((t) => [t, Object.fromEntries(OUTFIT_ENGINE_KEYS.map((e) => [e, one(t, e)]))])) as OutfitPrompts;
}

// ── the template pair ────────────────────────────────────────────────────────────────────────────────────────────
/** a template name as compared: lower case, accents off, "&" / "and" → "+", every other mark a space. Pure. */
export const outfitNameKey = (name: string): string =>
  name.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/&|\band\b/g, "+").replace(/[^a-z0-9+]+/g, " ").replace(/\s*\+\s*/g, "+").trim();
const KEYS = Object.fromEntries(OUTFIT_TEMPLATE_KEYS.map((t) => [t, outfitNameKey(OUTFIT_TEMPLATES[t])])) as Record<OutfitTemplate, string>;
/** « Outfit · Front » and « Outfit · Front + back » among the templates (the first of each name, in the list's order);
 *  null = that one is missing. Pure. */
export function pickOutfitPair<T extends { name: string }>(templates: readonly T[]): { front: T | null; frontBack: T | null } {
  const find = (t: OutfitTemplate) => templates.find((x) => typeof x.name === "string" && outfitNameKey(x.name) === KEYS[t]) ?? null;
  return { front: find("front"), frontBack: find("frontBack") };
}

// ── a run read back ──────────────────────────────────────────────────────────────────────────────────────────────
export type OutfitStepRow = { key: string; status: string; outputs?: unknown; map_index?: number | null };
export type OutfitTrace = { view?: OutfitView; engine?: OutfitEngine; attempt?: 1 | 2; checked?: boolean };
const STARTED = new Set(["running", "done", "failed", "skipped"]);
/** A run's progress from its step rows: the view once read (a failed read = back), the try under way (1 = the first
 *  with Seedream once it started, 2 = the retry with the plan's engine once planned), and once the verdict is in, its engine, tries and checked. Pure. */
export function cleanTraceOf(rows: readonly OutfitStepRow[]): OutfitTrace {
  const row = (key: string) => rows.find((r) => r.key === key && (r.map_index ?? null) === null);
  const out: OutfitTrace = {};
  const read = row("read");
  if (read?.status === "done") out.view = readPick(isObj(read.outputs) ? read.outputs.json : null).view;
  else if (read?.status === "skipped" || read?.status === "failed") out.view = "back";
  const verdict = row("verdict");
  const clean = verdict?.status === "done" && isObj(verdict.outputs) && isObj(verdict.outputs.clean) ? verdict.outputs.clean : null;
  if (clean) {
    const engine = oneOf(OUTFIT_ENGINE_KEYS, clean.engine);
    if (engine) out.engine = engine;
    out.attempt = clean.attempts === 2 ? 2 : 1;
    if (typeof clean.checked === "boolean") out.checked = clean.checked;
    return out;
  }
  const plan = row("plan");
  const planned = plan?.status === "done" && isObj(plan.outputs) && plan.outputs.retry === true ? oneOf(OUTFIT_ENGINE_KEYS, plan.outputs.engine) : null;
  if (planned) return { ...out, engine: planned, attempt: 2 };
  const first = row("first");
  if (first && STARTED.has(first.status)) return { ...out, engine: "seedream", attempt: 1 };
  return out;
}
