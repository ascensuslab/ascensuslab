// Wan 3.0 — SERVER ONLY: the Gemini step, analyze.py ported function for function (handoff §5).
// Two google/gemini-3.8-flash calls through OpenRouter, at the same time:
//   who's who   ANALYZE_PROMPT + the clip, the user's notes, faces, outfits, the background, the
//               labelled references (props, 2026-09-25d — the repo's addition: one text part +
//               the picture each, after the background; their tokens are allowed in the answer) →
//               who replaces whom, who stays, clip notes, the requested changes, a description;
//   body sizes  ANALYZE_BODY_PROMPT + each woman's body picture → one size per scale of
//               body_words.json (the schema's enums), never words: the words stay fixed (rule 4).
// The message TEXT is analyze.py's items() / body_items() byte for byte (plus the reference parts,
// which analyze.py never had), and the system prompts are templates.ts's (scripts/wan-analysis-
// dryrun.mts diffs both against a real run, with the one reviewed 2026-09-25d sentence applied).
// Rule 2: that model only — a refusal or a failure drops that output and says so; no other
// model is ever called. Nothing here writes prompt wording: the answer only fills slots
// (compose.ts's mergeAnalysis). Body pictures and expression sheets never reach the who's-who call.

import { chatJson, type ChatErr, type ChatMessage, type ContentPart, type JsonOk } from "@/lib/openrouter";
import { MODELS } from "@/lib/llm-models";
import { MAX_CHANGES, pyRepr, uploadKey, uploads, wanLabel, wanSizes } from "./compose";
import { prepClipForLlm, prepImageForLlm } from "./media";
import { ANALYZE_BODY_PROMPT, ANALYZE_PROMPT } from "./templates";
import {
  WAN_SCALES, hasPic, picUrl,
  type WanAnalysis, type WanAnalyzeResult, type WanBody, type WanJob, type WanUpload,
} from "./types";

const CALL_TIMEOUT_MS = 240_000; // one Gemini call; a 14 s clip with reasoning answers in well under that
const MAX_NOTES = 6; // analyze.check(): "the prompt keeps the first 6"

/** The who's-who call failed (the route's status: 502 upstream, 422 refusal, 500 config). */
export class WanAnalysisError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

// ── Python semantics ────────────────────────────────────────────────────────
// str.isspace() / re's \s for str patterns: Zs, plus bidi B / S / WS (\x1c–\x1f, \x85 …); JS's
// trim() and \s differ (they take ﻿, miss \x1c–\x1f and \x85).
const PY_WS = "[\\t\\n\\v\\f\\r\\x1c-\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]";
const PY_STRIP = new RegExp(`^${PY_WS}+|${PY_WS}+$`, "g");
const SENTENCE_BREAK = new RegExp(`(?<=[.!?])${PY_WS}+`);
/** analyze._TOKEN — Python's \d is any Unicode decimal digit. */
const TOKEN = /@(?:Image|Video)\p{Nd}+/gu;

const pyStrip = (s: string) => s.replace(PY_STRIP, "");

/** Python's "%.1f": an exact binary tie (x.25, x.75) rounds to the even digit, where toFixed
 *  rounds it up (the same rule as settings.ts, whose helper is private). */
function fixed1(x: number): string {
  const q = x * 4;
  return Number.isInteger(q) && Math.abs(q % 4) === 1 ? (Math.trunc(x * 10) / 10).toFixed(1) : x.toFixed(1);
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
/** dict.get(): a missing key and a JSON null are both None. */
const get = (o: Obj, k: string): unknown => o[k] ?? null;
/** str() of what %s formats (a string stays as it is; None, lists … as Python prints them). */
const pyStr = (v: unknown): string => (typeof v === "string" ? v : pyRepr(v));
/** Python's `x or []` then len() — for what Gemini can send (lists, and strings at a push). */
const pyLen = (v: unknown): number => (Array.isArray(v) || typeof v === "string" ? v.length : 0);

// ── the message items (analyze.py's items() / body_items()) ──────────────────
type WanMediaItem = { kind: "video" | "image"; src: string; what: string };
type WanItem = { kind: "text"; text: string } | WanMediaItem;

/** The who's-who user message, in the order Gemini gets it: the notes, the clip, each face (and
 *  outfit), the background, each labelled reference. Body pictures and expression sheets are
 *  NEVER sent here. */
export function whoMessageParts(job: WanJob, seconds: number): WanItem[] {
  const order = uploads(job);
  const tokens = new Map(order.map((u) => [uploadKey(u.char, u.role, u.index), u.token]));
  const goal = pyStrip(job.goal || "") || "none; work out who is who from the clip";
  const out: WanItem[] = [
    { kind: "text", text: `The user's notes: ${goal}` },
    { kind: "text", text: `@Video1, the clip${seconds ? ` (${fixed1(seconds)} s)` : ""}:` },
    { kind: "video", src: picUrl(job.clip), what: "The clip" },
  ];
  job.characters.forEach((c, i) => {
    const label = wanLabel(i);
    out.push(
      { kind: "text", text: `${label}: "${c.name || `Character ${i + 1}`}", a ${c.gender}. Face picture:` },
      { kind: "image", src: picUrl(c.face), what: `${label}'s face picture` },
    );
    if (hasPic(c.outfit)) {
      out.push(
        { kind: "text", text: `${label}'s outfit, ${tokens.get(`${i}:outfit`)} in the prompt:` },
        { kind: "image", src: picUrl(c.outfit), what: `${label}'s outfit picture` },
      );
    }
  });
  if (hasPic(job.background)) {
    out.push(
      { kind: "text", text: `The new background, ${tokens.get("null:background")} in the prompt:` },
      { kind: "image", src: picUrl(job.background), what: "The background picture" },
    );
  }
  // the labelled references (2026-09-25d), after the background, each with its label and token
  for (const u of order.filter((x) => x.role === "prop")) {
    out.push(
      { kind: "text", text: `The user's reference "${(u.label ?? "").trim()}", ${u.token} in the prompt:` },
      { kind: "image", src: u.url, what: `The reference picture "${(u.label ?? "").trim()}"` },
    );
  }
  out.push({ kind: "text", text: "Reply with the JSON object." });
  return out;
}

/** The body-size user message: `Subject N:` + the body picture for every WOMAN WITH A BODY
 *  PICTURE (men never get size words); empty → no call. */
export function bodyMessageParts(job: WanJob): WanItem[] {
  const out: WanItem[] = [];
  job.characters.forEach((c, i) => {
    const url = picUrl(c.body);
    if (c.gender === "woman" && url) {
      out.push({ kind: "text", text: `${wanLabel(i)}:` }, { kind: "image", src: url, what: `${wanLabel(i)}'s body picture` });
    }
  });
  return out.length ? [...out, { kind: "text", text: "Reply with the JSON object." }] : [];
}

/** The lines analyze.py prints for a message: the text parts, and one "  [kind: file]" line per
 *  file (the run records say "  [kind sent as …]" there instead). */
function messageLines(items: WanItem[]): string[] {
  return items.map((it) => (it.kind === "text" ? it.text : `  [${it.kind}: ${it.src.split(/[\\/]/).pop()}]`));
}

/** analyze._message(): the whole message as the run records keep it (who-message.txt …). */
export function messageText(system: string, items: WanItem[]): string {
  return `==== system ====\n\n${system}\n==== user ====\n\n${messageLines(items).join("\n")}\n`;
}

/** The @ tokens keep / notes / changes / description may use: @Video1, the outfits, the
 *  background, the labelled references. */
function allowedTokens(job: WanJob): Set<string> {
  const ok = (r: WanUpload["role"]) => r === "outfit" || r === "background" || r === "prop";
  return new Set(["@Video1", ...uploads(job).filter((u) => ok(u.role)).map((u) => u.token)]);
}

// ── schemas (strict; analyze.py's SCHEMA and body_schema()) ──────────────────
const TEXTS = { type: "array", items: { type: "string" } };
export const SCHEMA: Record<string, unknown> = {
  type: "object", additionalProperties: false,
  required: ["people", "assignments", "keep", "notes", "changes", "description", "problems"],
  properties: {
    people: { type: "array", items: {
      type: "object", additionalProperties: false, required: ["id", "description", "on_screen"],
      properties: { id: { type: "string" }, description: { type: "string" }, on_screen: { type: "string" } } } },
    assignments: { type: "array", items: {
      type: "object", additionalProperties: false, required: ["label", "person", "target"],
      properties: { label: { type: "string" }, person: { type: "string" }, target: { type: "string" } } } },
    keep: TEXTS,
    notes: TEXTS,
    changes: TEXTS,
    description: { type: "string" },
    problems: TEXTS,
  },
};

/** The body call's system prompt: ANALYZE_BODY_PROMPT with {scales} = one line per scale. */
export function bodySystem(): string {
  return ANALYZE_BODY_PROMPT.split("{scales}").join(WAN_SCALES.map((s) => `${s}: ${wanSizes(s).join(", ")}`).join("\n"));
}

/** Each size is an enum from body_words.json, so a size added there is a choice Gemini can pick. */
export function bodySchema(): Record<string, unknown> {
  const item = {
    type: "object", additionalProperties: false, required: ["label", ...WAN_SCALES],
    properties: { label: { type: "string" }, ...Object.fromEntries(WAN_SCALES.map((s) => [s, { type: "string", enum: wanSizes(s) }])) },
  };
  return { type: "object", additionalProperties: false, required: ["bodies"], properties: { bodies: { type: "array", items: item } } };
}

// ── the answer checks (analyze.check(), word for word) ────────────────────────
/** → the problems with Gemini's who's-who answer; empty means the prompt can use it. Never throws. */
function check(data: Obj, job: WanJob): string[] {
  const found: string[] = [];
  const labels = job.characters.map((_, i) => wanLabel(i));
  const assignments = (Array.isArray(data.assignments) ? data.assignments : []).map((a) => (isObj(a) ? a : {}));
  const got = assignments.map((a) => get(a, "label"));
  if (got.length !== labels.length || got.some((g, i) => g !== labels[i])) {
    found.push(`Gemini assigned ${pyRepr(got)}, but the characters are ${pyRepr(labels)}.`);
  }
  const ids = new Set((Array.isArray(data.people) ? data.people : []).map((p) => (isObj(p) ? get(p, "id") : null)));
  for (const a of assignments) {
    if (!ids.has(get(a, "person"))) {
      found.push(`${pyStr(get(a, "label"))} points at ${pyRepr(get(a, "person"))}, who is not in Gemini's list of people.`);
    }
    const target = get(a, "target");
    if (!(typeof target === "string" ? target : "").includes("@Video1")) {
      found.push(`${pyStr(get(a, "label"))}'s description does not name @Video1: ${pyRepr(target)}.`);
    }
  }
  const texts = (field: string): unknown[] => {
    const v = get(data, field);
    if (typeof v === "string") return v ? [v] : [];
    return Array.isArray(v) ? v : [];
  };
  const ok = allowedTokens(job);
  for (const field of ["keep", "notes", "changes", "description"]) {
    for (const text of texts(field)) {
      const bad = (typeof text === "string" ? text.match(TOKEN) ?? [] : []).filter((t) => !ok.has(t));
      if (bad.length) found.push(`The ${field} uses ${bad.join(", ")}, which this job has no picture for: ${pyRepr(text)}.`);
    }
  }
  if (pyLen(get(data, "notes")) > MAX_NOTES) {
    found.push(`Gemini wrote ${pyLen(data.notes)} notes; the prompt keeps the first ${MAX_NOTES}.`);
  }
  const description = get(data, "description");
  if (pyStrip(typeof description === "string" ? description : "").split(SENTENCE_BREAK).length > 3) {
    found.push("Gemini's description runs past 3 sentences; the prompt keeps the first 3.");
  }
  for (const field of ["keep", "notes", "description"]) {
    for (const text of texts(field)) {
      if (typeof text === "string" && text.includes("{")) {
        found.push(`The ${field} quotes spoken words, which the prompt leaves out: ${pyRepr(text)}.`);
      }
    }
  }
  if (pyLen(get(data, "changes")) > MAX_CHANGES) {
    found.push(`Gemini wrote ${pyLen(data.changes)} changes; the prompt keeps the first ${MAX_CHANGES}.`);
  }
  return found;
}

/** Realstagram's guard AFTER analyze.py's checks: a blank target (empty, whitespace or only
 *  punctuation) would reach compose() as an empty [[target]] slot — a template error, a 500.
 *  Trims every target; drops an assignment without one and says so. */
function dropBlankTargets(analysis: WanAnalysis): string[] {
  const found: string[] = [];
  analysis.assignments = analysis.assignments.filter((a) => {
    a.target = a.target.trim();
    if (/[\p{L}\p{N}]/u.test(a.target)) return true;
    found.push(`Gemini gave no target for ${a.label || "a subject"} — add a note saying who they replace and analyze again.`);
    return false;
  });
  return found;
}

/** The parsed who's-who answer as a WanAnalysis (the identity for a schema-valid answer). */
function toAnalysis(d: Obj): WanAnalysis {
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  const objs = (v: unknown) => (Array.isArray(v) ? v.filter(isObj) : []);
  return {
    people: objs(d.people).map((p) => ({ id: str(p.id), description: str(p.description), on_screen: str(p.on_screen) })),
    assignments: objs(d.assignments).map((a) => ({ label: str(a.label), person: str(a.person), target: str(a.target) })),
    keep: strs(d.keep),
    notes: strs(d.notes),
    changes: strs(d.changes),
    description: str(d.description),
    problems: strs(d.problems),
  };
}

// ── the calls ───────────────────────────────────────────────────────────────
/** A clip or picture → the data: URL Gemini gets. The default takes own-storage URLs (the SSRF
 *  guard is inside media.ts); the routes and the dry-run script pass their own. */
export type WanMediaLoader = (item: WanMediaItem) => Promise<string>;
const ownStorageMedia: WanMediaLoader = (it) =>
  it.kind === "video" ? prepClipForLlm(it.src) : prepImageForLlm(it.src, it.what);

/** Every settled before the first error is thrown: a failed picture must not leave the clip's
 *  re-encode running in a temp folder the route is about to remove. */
async function settledAll<T>(work: Promise<T>[]): Promise<T[]> {
  const done = await Promise.allSettled(work);
  const failed = done.find((d): d is PromiseRejectedResult => d.status === "rejected");
  if (failed) throw failed.reason;
  return done.map((d) => (d as PromiseFulfilledResult<T>).value);
}

async function toParts(items: WanItem[], media: WanMediaLoader): Promise<ContentPart[]> {
  return settledAll(items.map(async (it): Promise<ContentPart> => {
    if (it.kind === "text") return { type: "text", text: it.text };
    const url = await media(it);
    return it.kind === "video" ? { type: "video_url", video_url: { url } } : { type: "image_url", image_url: { url } };
  }));
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One strict-JSON Gemini call with reasoning on (what the proven runs sent: sdwriter's
 *  call_llm defaults to reasoning {enabled: true}), bounded by the caller's deadline. One retry
 *  on a quick transient failure (429 / 5xx / network) when time allows — same model; never on a
 *  refusal. */
async function callGemini<T>(
  args: { model: string; messages: ChatMessage[]; temperature: number; format: { name: string; schema: Record<string, unknown> } },
  deadline: number,
  key: string,
): Promise<JsonOk<T> | ChatErr> {
  const started = Date.now();
  const once = () => chatJson<T>({
    key,
    model: args.model,
    messages: args.messages,
    temperature: args.temperature,
    reasoning: true,
    responseFormat: args.format,
    timeoutMs: Math.max(5_000, Math.min(CALL_TIMEOUT_MS, deadline - Date.now())),
  });
  let r = await once();
  if (!r.ok && r.transient && !r.refused && Date.now() - started < 60_000 && deadline - Date.now() > 60_000) {
    await pause(2000);
    r = await once();
  }
  return r;
}

/** analyze.py's `record`: what was sent (the message text) and what came back (the parsed reply,
 *  or the error text), per call — who-message / who-reply / body-message / body-reply. */
export type WanRecorder = (name: "who-message" | "who-reply" | "body-message" | "body-reply", value: unknown) => void;

async function runWho(
  job: WanJob,
  seconds: number,
  media: WanMediaLoader,
  deadline: number,
  key: string,
  record?: WanRecorder,
): Promise<{ data: Obj; usd: number }> {
  const items = whoMessageParts(job, seconds);
  const parts = await toParts(items, media);
  record?.("who-message", messageText(ANALYZE_PROMPT, items));
  const r = await callGemini<unknown>({
    model: MODELS.wanAnalyze,
    messages: [{ role: "system", content: ANALYZE_PROMPT }, { role: "user", content: parts }],
    temperature: 0.2,
    format: { name: "wan_replace_analysis", schema: SCHEMA },
  }, deadline, key);
  record?.("who-reply", r.ok ? r.data : `no answer: ${r.error}`);
  if (!r.ok) {
    if (r.refused) {
      throw new WanAnalysisError("Gemini declined to look at this clip or these pictures, so there is no analysis. "
        + "No other model is tried.", 422);
    }
    throw new WanAnalysisError(`Gemini's analysis failed: ${r.error}`, r.status === 500 ? 500 : 502);
  }
  if (!isObj(r.data)) throw new WanAnalysisError("Gemini's analysis came back in the wrong shape.", 502);
  return { data: r.data, usd: r.usage.usd };
}

/** analyze.run_bodies(): a refusal or an error costs only the body words, never the analysis. */
async function runBodies(
  job: WanJob,
  media: WanMediaLoader,
  deadline: number,
  key: string,
  record?: WanRecorder,
): Promise<{ bodies: WanBody[]; usd: number; problem: string | null }> {
  const items = bodyMessageParts(job);
  if (!items.length) return { bodies: [], usd: 0, problem: null };
  const want = items.flatMap((it) => (it.kind === "text" && it.text.startsWith("Subject") ? [it.text.slice(0, -1)] : []));
  let data: unknown;
  let usd = 0;
  try {
    const system = bodySystem();
    const parts = await toParts(items, media);
    record?.("body-message", messageText(system, items));
    const r = await callGemini<unknown>({
      model: MODELS.wanBody,
      messages: [{ role: "system", content: system }, { role: "user", content: parts }],
      temperature: 0.1,
      format: { name: "wan_body_sizes", schema: bodySchema() },
    }, deadline, key);
    if (!r.ok) throw new Error(r.refused ? "Gemini declined the body picture" : r.error);
    data = r.data;
    usd = r.usage.usd;
    record?.("body-reply", data);
  } catch (e) {
    const why = (e instanceof Error ? e.message : String(e)).slice(0, 160);
    record?.("body-reply", `no answer: ${why}`);
    return { bodies: [], usd: 0, problem: `Gemini gave no body sizes (${why}), so the prompt keeps the picture-only body wording.` };
  }
  const list = isObj(data) && Array.isArray(data.bodies) ? data.bodies : [];
  const bodies: WanBody[] = list
    .filter((b): b is Obj => isObj(b) && want.includes(b.label as string)
      && WAN_SCALES.every((s) => wanSizes(s).includes(b[s] as string)))
    .map((b) => ({ label: b.label as string, bust: b.bust as string, waist: b.waist as string, hips: b.hips as string, butt: b.butt as string }));
  const problem = bodies.length === want.length ? null
    : `Gemini sized ${bodies.length} of ${want.length} body pictures; the others keep the picture-only wording.`;
  return { bodies, usd, problem };
}

/** analyze.run(): both calls at the same time → {model, usd, analysis, bodies, checks}. A failed
 *  body call only drops the size words (+ a check); a failed who's-who call throws
 *  WanAnalysisError (a WanMediaError when one of the files cannot be read). `seconds` is the
 *  clip's measured length (0 = unknown: the message then gives none). `opts.key` = the acting user's own OpenRouter
 *  key (PK1, 2026-10-30 — the caller resolves it; the calls carry it as their Authorization header only). */
export async function runAnalysis(
  job: WanJob,
  seconds: number,
  opts: { media?: WanMediaLoader; deadline?: number; record?: WanRecorder; key: string },
): Promise<WanAnalyzeResult> {
  const media = opts.media ?? ownStorageMedia;
  const deadline = opts.deadline ?? Date.now() + CALL_TIMEOUT_MS;
  // like analyze.run()'s thread pool: both calls finish before a who's-who failure surfaces
  const [whoDone, bodyDone] = await Promise.allSettled([
    runWho(job, seconds, media, deadline, opts.key, opts.record),
    runBodies(job, media, deadline, opts.key, opts.record),
  ]);
  if (whoDone.status === "rejected") throw whoDone.reason;
  if (bodyDone.status === "rejected") throw bodyDone.reason; // runBodies catches everything; belt and braces
  const who = whoDone.value;
  const body = bodyDone.value;
  const checks = [...check(who.data, job), ...(body.problem ? [body.problem] : [])];
  const analysis = toAnalysis(who.data);
  checks.push(...dropBlankTargets(analysis));
  return {
    model: MODELS.wanAnalyze,
    usd: Math.round((who.usd + body.usd) * 1e5) / 1e5,
    analysis,
    bodies: body.bodies,
    checks,
  };
}
