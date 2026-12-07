// OC1 (2026-12-07, Adam) · Clean outfit's rules, pure (no I/O): the readers' answers read, the first engine, the retry
// decided, the verdict, the template pair found by name, and a run's progress read back from its step rows (/active's
// badge). OC2 (2026-12-07, Adam): no length check; the first engine follows the bottom; the retry keeps the engine; two
// pictures that both fail the check → the better one is kept for review.
//   readPick(json)          CHOOSE's answer → the view, the template, the bottom, micro. No valid answer = Front + back,
//                           micro false (the safe template; Seedream).
//   readCheck(json)         CHECK v2's answer → ok | issues | error (no valid answer: the check itself failed).
//   firstEngineOf(pick)     micro bottom → GPT Image 2.6; anything else (swimwear too) → Seedream 5.5 Edit.
//   retryEngineOf(…)        the `plan` step: clear issues, or no picture → ONE retry on the first try's engine; else none.
//   verdictOf(…)            the `verdict` step: a passing try (the retry first); else, of the tries that made a picture,
//                           the one with fewer issues (a tie → the first), kept with review: true and why; no picture at
//                           all → why the run fails. A check that could not answer accepts the picture with checked: false.
//   pickOutfitPair(list)    « Outfit · Front » / « Outfit · Front + back » among the account's templates (normalised names).
//   cleanTraceOf(rows)      a run's step rows → { view, engine, attempt, checked, review } so far.
import { OUTFIT_ENGINES, OUTFIT_ENGINE_KEYS, OUTFIT_TEMPLATES, OUTFIT_TEMPLATE_KEYS, type OutfitEngine, type OutfitPrompts, type OutfitTemplate } from "./definition";
import { BOTTOMS, ISSUES, MICRO_BOTTOMS, VIEWS, type OutfitBottom, type OutfitIssue, type OutfitView } from "./words";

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

// ── the plan ─────────────────────────────────────────────────────────────────────────────────────────────────────
export type OutfitPlan = { retry: boolean; engine: OutfitEngine | null; why: string };
/** The first try's engine (OC2): a micro bottom → GPT Image 2.6 (Seedream lengthened micro bottoms 16 times out of 16);
 *  anything else, swimwear included → Seedream 5.5 Edit. Pure. */
export const firstEngineOf = (pick: Pick<OutfitPick, "micro">): OutfitEngine => (pick.micro ? "gpt" : "seedream");
/** The `plan` step: one retry at most, on the SAME engine as the first try — when it made no picture, or its check
 *  listed a clear problem; else none. A check that failed is no reason to retry. Pure. */
export function retryEngineOf(i: { engine: OutfitEngine; made: boolean; check: OutfitCheck }): OutfitPlan {
  if (!i.made) return { retry: true, engine: i.engine, why: "The first try made no picture." };
  if (i.check.state === "issues") return { retry: true, engine: i.engine, why: issueWords(i.check) };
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
/** one try as the verdict reads it: its picture (null = none came back), the engine, the check's answer (null = not
 *  called: no picture) */
export type OutfitAttempt = { url: string | null; engine: OutfitEngine; check: OutfitCheck | null };
export type OutfitClean = {
  view: OutfitView; template: OutfitTemplate; bottom: OutfitBottom | null; micro: boolean;
  engine: OutfitEngine; model: string; attempts: 1 | 2; checked: boolean; reason: string;
  /** OC2: which try is the picture (1 = the first, 2 = the retry) */
  kept: 1 | 2;
  /** OC2: no try passed the check — this one (the fewer issues) is kept anyway, to look at; review_reason says why */
  review: boolean; review_reason: string;
};
export type OutfitVerdict = { ok: true; image: string; clean: OutfitClean } | { ok: false; reason: string };

/** why a try fails (null = it passes). A check that could not answer does not fail it. Pure. */
export function attemptFailure(a: OutfitAttempt): string | null {
  if (!a.url) return "the generation failed";
  if (a.check?.state === "issues") return issueWords(a.check);
  return null;
}
/** whether the check of a passing try answered */
const checkedOf = (a: OutfitAttempt) => a.check !== null && a.check.state !== "error";
const issueCount = (a: OutfitAttempt) => (a.check?.state === "issues" ? a.check.issues.length : 0);

/** The `verdict` step (OC2). The retry when it ran and passed; else the first try when it passed; else, of the tries
 *  that made a picture, the one with FEWER listed issues (a tie → the first), kept with review: true and why — it is
 *  saved to Clean like a passing one. No picture at all → why (the step throws it: the run fails, the raw stays in Raw).
 *  The run's ONE output picture is the kept one. Pure. */
export function verdictOf(i: { pick: OutfitPick; first: OutfitAttempt; plan: OutfitPlan; second: OutfitAttempt | null }): OutfitVerdict {
  const { pick } = i;
  const second = i.plan.retry ? i.second : null;
  const keep = (a: OutfitAttempt & { url: string }, kept: 1 | 2, review: string): OutfitVerdict => ({
    ok: true,
    image: a.url,
    clean: {
      view: pick.view, template: pick.template, bottom: pick.bottom, micro: pick.micro,
      engine: a.engine, model: OUTFIT_ENGINES[a.engine].id, attempts: second ? 2 : 1, kept,
      checked: checkedOf(a), reason: a.check?.reason ?? "",
      review: !!review, review_reason: review.slice(0, 300),
    },
  });
  const made = (a: OutfitAttempt | null): a is OutfitAttempt & { url: string } => !!a?.url;
  if (made(second) && attemptFailure(second) === null) return keep(second, 2, "");
  if (made(i.first) && attemptFailure(i.first) === null) return keep(i.first, 1, "");
  // no try passed: the better picture is kept for review
  if (made(i.first) && made(second)) {
    const better = issueCount(second) < issueCount(i.first) ? 2 : 1;
    const a = better === 2 ? second : i.first;
    const other = better === 2 ? i.first : second;
    return keep(a, better, `Both tries failed the check; the ${better === 2 ? "retry" : "first try"} is kept (${issueCount(a) === issueCount(other) ? "as many issues" : "fewer issues"}): ${attemptFailure(a)}`);
  }
  if (made(i.first)) return keep(i.first, 1, `The first try failed the check${i.plan.retry ? " and the retry made no picture" : ""}: ${attemptFailure(i.first)}`);
  if (made(second)) return keep(second, 2, `The first try made no picture and the retry failed the check: ${attemptFailure(second)}`);
  if (i.plan.retry && !i.second) return { ok: false, reason: "No picture: the retry did not run." };
  const engine = OUTFIT_ENGINES[(second ?? i.first).engine].short;
  return { ok: false, reason: second ? `No picture: both tries with ${engine} failed to generate.` : `No picture: the try with ${engine} failed to generate.` };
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
/** a step row as the trace reads it; `model` = the model its fields sent (a maker step's `inputs.model`) */
export type OutfitStepRow = { key: string; status: string; outputs?: unknown; map_index?: number | null; model?: string | null };
export type OutfitTrace = { view?: OutfitView; engine?: OutfitEngine; attempt?: 1 | 2; checked?: boolean; review?: boolean; review_reason?: string };
const STARTED = new Set(["running", "done", "failed", "skipped"]);
const engineOfModel = (model: unknown): OutfitEngine | null => OUTFIT_ENGINE_KEYS.find((k) => OUTFIT_ENGINES[k].id === model) ?? null;
/** A run's progress from its step rows: the view once read (a failed read = back), the try under way (1 = the first
 *  once it started — its engine the one its row sent, else the bottom's (micro → GPT Image), 2 = the retry with the
 *  plan's engine once planned), and once the verdict is in, its engine, tries, checked and (OC2) review. A v1 run
 *  reads the same (its rows hold the same keys; its verdict has no review). Pure. */
export function cleanTraceOf(rows: readonly OutfitStepRow[]): OutfitTrace {
  const row = (key: string) => rows.find((r) => r.key === key && (r.map_index ?? null) === null);
  const out: OutfitTrace = {};
  const read = row("read");
  const pick = read?.status === "done" ? readPick(isObj(read.outputs) ? read.outputs.json : null) : null;
  if (pick) out.view = pick.view;
  else if (read?.status === "skipped" || read?.status === "failed") out.view = "back";
  const verdict = row("verdict");
  const clean = verdict?.status === "done" && isObj(verdict.outputs) && isObj(verdict.outputs.clean) ? verdict.outputs.clean : null;
  if (clean) {
    const engine = oneOf(OUTFIT_ENGINE_KEYS, clean.engine);
    if (engine) out.engine = engine;
    out.attempt = clean.attempts === 2 ? 2 : 1;
    if (typeof clean.checked === "boolean") out.checked = clean.checked;
    if (clean.review === true) {
      out.review = true;
      const why = words(clean.review_reason);
      if (why) out.review_reason = why;
    }
    return out;
  }
  const plan = row("plan");
  const planned = plan?.status === "done" && isObj(plan.outputs) && plan.outputs.retry === true ? oneOf(OUTFIT_ENGINE_KEYS, plan.outputs.engine) : null;
  if (planned) return { ...out, engine: planned, attempt: 2 };
  const first = row("first");
  if (first && STARTED.has(first.status)) return { ...out, engine: engineOfModel(first.model) ?? firstEngineOf({ micro: pick?.micro === true }), attempt: 1 };
  return out;
}
