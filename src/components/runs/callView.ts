// What went in and what came out of ONE step, as the editor's inspector and the run view's item detail print it (slice
// S4a, 2026-10-07 — docs/WORKFLOWS_RAW.md "What a run shows"; Daniel: "the point of this is to be able to see the exact
// prompt that goes into every LLM"; "we have to see every call exactly how it is — exactly which text gets into Gemini").
// PURE (no React, no browser): scripts/editor-ui-golden.mts and scripts/runs-ui-golden.mts import it as is.
//   an `llm` step   its outputs carry the literal call (nodes/llm.ts): `request` = the body as sent, each media data URL
//                   replaced by { type, file, bytes, mime, width?, height?, seconds?, format? }; `response` = { content,
//                   finish_reason, model, usage: { prompt_tokens, completion_tokens, cost } } → `callView`: the facts line
//                   ("Gemini 3.8 Flash · temperature 0.2 · reasoning on · response_format wan_replace_analysis"), the system
//                   text whole, the user message's parts in order (a text part as text, a file as a chip "image · face.png
//                   · 293 B" / "video · clip.mp4 · 17 KB · 2 s"), the raw answer and "finish stop · 1210 → 14 tokens ·
//                   $0.0042"
//   a `script` step its inputs (the row's resolved fields, `code` / `ports` left out — the code is on the board) and its
//                   outputs as pretty JSON; a string over 2 000 characters is folded ("… show all" prints `full`)
// The model is named, never an id (`nameOf`; unknown → "LLM"). PV1 (2026-10-30): the provider is NAMED AS DATA — `provider`
// (an llm call is OpenRouter's — src/lib/providers.ts); the run view writes its name beside the model ("Gemini 3.8 Flash ·
// OpenRouter"), the facts / head lines stay the call's own.

import type { ProviderId } from "@/lib/providers";

export type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

// ── words ────────────────────────────────────────────────────────────────────────────────────────────────────────
/** "293 B" · "17 KB" · "1.4 MB" */
export function bytesWords(n: number | null): string | null {
  if (n === null || n < 0) return null;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
/** "2 s" · "12.9 s" */
export const secondsWords = (s: number) => `${Number(s.toFixed(1))} s`;
/** a call's cost: "$0.0042" under a cent, "$0.012" above, "$0" */
export function callUsd(n: number | null): string {
  if (n === null || n <= 0) return "$0";
  return n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(3)}`;
}
/** a URL's file name, decoded */
export function fileName(url: string): string {
  if (url.startsWith("data:")) return "inline";
  const last = url.split("#")[0].split("?")[0].split("/").pop() || url;
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

// ── an llm call ──────────────────────────────────────────────────────────────────────────────────────────────────
export type CallFile = { kind: "image" | "video" | "audio" | "file"; name: string; url: string; chip: string };
export type CallPart = { t: "text"; text: string } | ({ t: "file" } & CallFile);
export type CallView = {
  /** the model the request named, by its own name */
  model: string;
  /** PV1: who served the call (an llm step's — providers.ts providerOfStepKind("llm")) */
  provider: ProviderId;
  /** "temperature 0.2" · "max_tokens 8192" · "seed 0" · "reasoning on" · "response_format wan_replace_analysis" */
  facts: string[];
  /** the model + the facts, one mono line */
  head: string;
  /** the system message as sent (null = none) */
  system: string | null;
  /** the user message's parts in order */
  user: CallPart[];
  /** the user message's text parts joined (Copy) */
  userText: string;
  /** what came out (null = not yet / the call failed before an answer) */
  response: { content: string; line: string } | null;
};

const KIND_OF: Record<string, CallFile["kind"]> = { image_url: "image", video_url: "video", input_audio: "audio", file: "file" };
function filePart(p: Obj): CallFile {
  const kind = KIND_OF[str(p.type)] ?? "file";
  // the stored view: { type, file, bytes, mime, width?, height?, seconds? }; a part still holding its URL / data is named too
  const inner = isObj(p[str(p.type)]) ? (p[str(p.type)] as Obj) : null;
  const url = str(p.file) || str(inner?.url);
  const name = url ? fileName(url) : "inline";
  const bits = [kind, name, bytesWords(num(p.bytes))];
  if (kind === "video" || kind === "audio") {
    const s = num(p.seconds);
    if (s !== null) bits.push(secondsWords(s));
  }
  return { kind, name, url, chip: bits.filter(Boolean).join(" · ") };
}

/** the user message's parts: a plain string = one text part; a list in order */
export function userParts(content: unknown): CallPart[] {
  if (typeof content === "string") return content ? [{ t: "text", text: content }] : [];
  if (!Array.isArray(content)) return [];
  const out: CallPart[] = [];
  for (const p of content) {
    if (!isObj(p)) continue;
    if (p.type === "text") out.push({ t: "text", text: str(p.text) });
    else out.push({ t: "file", ...filePart(p) });
  }
  return out;
}
/** a message's content as text (a system content written as parts: its text parts joined) */
const contentText = (c: unknown): string =>
  typeof c === "string" ? c : Array.isArray(c) ? c.map((p) => (isObj(p) && p.type === "text" ? str(p.text) : "")).filter(Boolean).join("\n\n") : "";

/** an llm step's literal call from its outputs; null when the step carries no `request` (not run yet, an old run) */
export function callView(step: { outputs?: Obj | null }, nameOf: (id: string) => string | null = () => null): CallView | null {
  const o = step.outputs;
  const req = isObj(o?.request) ? (o!.request as Obj) : null;
  if (!req) return null;
  const id = str(req.model);
  const model = (id && nameOf(id)) || "LLM";
  const facts: string[] = [];
  const t = num(req.temperature);
  if (t !== null) facts.push(`temperature ${t}`);
  const max = num(req.max_tokens);
  if (max !== null) facts.push(`max_tokens ${max}`);
  const seed = num(req.seed);
  if (seed !== null) facts.push(`seed ${seed}`);
  if (isObj(req.reasoning) ? req.reasoning.enabled !== false : req.reasoning === true) facts.push("reasoning on");
  const rf = isObj(req.response_format) ? (req.response_format as Obj) : null;
  if (rf) {
    const js = isObj(rf.json_schema) ? (rf.json_schema as Obj) : null;
    facts.push(`response_format ${str(js?.name) || str(rf.type) || "set"}`);
  }
  const messages = Array.isArray(req.messages) ? req.messages.filter(isObj) : [];
  const sys = messages.find((m) => m.role === "system");
  const usr = messages.filter((m) => m.role === "user");
  const user = usr.flatMap((m) => userParts(m.content));
  const res = isObj(o?.response) ? (o!.response as Obj) : null;
  let response: CallView["response"] = null;
  if (res) {
    const u = isObj(res.usage) ? (res.usage as Obj) : {};
    const pin = num(u.prompt_tokens);
    const pout = num(u.completion_tokens);
    const bits = [
      res.finish_reason ? `finish ${str(res.finish_reason)}` : null,
      pin !== null || pout !== null ? `${pin ?? "—"} → ${pout ?? "—"} tokens` : null,
      num(u.cost) !== null ? callUsd(num(u.cost)) : null,
    ];
    const served = str(res.model);
    if (served && served !== id) {
      const n = nameOf(served);
      if (n) bits.push(`answered by ${n}`);
    }
    response = { content: str(res.content), line: bits.filter(Boolean).join(" · ") };
  }
  return {
    model,
    provider: "openrouter",
    facts,
    head: [model, ...facts].join(" · "),
    system: sys ? contentText(sys.content) : null,
    user,
    userText: user.filter((p): p is { t: "text"; text: string } => p.t === "text").map((p) => p.text).join("\n\n"),
    response,
  };
}

// ── a script's inputs and outputs ────────────────────────────────────────────────────────────────────────────────
/** pretty JSON; every string over `max` characters cut there + "…" (`folded`), `full` the whole */
export type JsonBox = { text: string; full: string; folded: boolean };
export const FOLD_AT = 2000;
export function jsonBox(v: unknown, max = FOLD_AT): JsonBox {
  let folded = false;
  const full = JSON.stringify(v ?? null, null, 2) ?? "null";
  const text =
    JSON.stringify(
      v ?? null,
      (_k, x) => {
        if (typeof x === "string" && x.length > max) {
          folded = true;
          return `${x.slice(0, max)}…`;
        }
        return x;
      },
      2,
    ) ?? "null";
  return { text, full, folded };
}
/** a script step's inputs (its resolved fields minus `code` / `ports`) and outputs; inputs null = not read (yet) */
export function scriptIo(step: { outputs?: Obj | null }, inputs?: Obj | null): { inputs: JsonBox | null; outputs: JsonBox | null } {
  let ins: JsonBox | null = null;
  if (isObj(inputs)) {
    const rest: Obj = {};
    for (const [k, v] of Object.entries(inputs)) if (k !== "code" && k !== "ports") rest[k] = v;
    ins = jsonBox(rest);
  }
  return { inputs: ins, outputs: step.outputs ? jsonBox(step.outputs) : null };
}
