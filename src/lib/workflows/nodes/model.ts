// Workflows node `model` (docs/WORKFLOWS.md §4 NN, 2026-10-07 — Daniel: "nodes must be very adaptable … every single
// model") — PAID, on the user's own key: any model of the catalog, zero code per model, through the run core every
// other surface uses (startModelRun, src/lib/models/run.ts, unchanged): `with.model` (the catalog's id — the agent's
// "realstagram/…" spelling too) + the model's OWN fields by their schema names, as the Models page's form sends them
// (validated there by validateInputs: every error at once, in its words) — or the same fields under `with.inputs`;
// the step's own `note` and `characterId` (absent = the run's character) ride along as params.run's. The row is the
// step's deterministic id (`ctx.generationId()`), its params carry `ctx.extraParams` (the workflow stamp + the MCP's
// `via`) under the core's own keys. A null field is left out (an optional input the run did not get).
// onSettle: the row completed → urls (params.run.outputs — every output mirrored — else image_urls), url (the first),
// usd (params.atlasUsd), the first / every output under the run's kind, and a video's `poster` (posterUrlOf, AD);
// failed → its words.
// The `with` keys beyond model / note / characterId / characterIds / analysisUsd / budget / inputs are the model's: the
// node is OPEN (its "*" field — validate.ts ANY_FIELD), and so are its outputs ("*": besides urls / url / usd, the first
// output under the model's kind — video · image · audio — and the list under videos · images · audios).
// RB2 (2026-10-07 night — Daniel: "in the end I want the workflows to be raw"): the node the Video and Carousel
// built-ins end in. What the row carries beside the model's inputs (RB1's run core): `characterId` (the character_id
// column), `characterIds` (every person's — "Videos with X"), `analysisUsd` (the app-paid LLM step that wrote the
// prompt — wired from an llm step with usdOnRow, whose usd output is otherwise 0 — counted once: on the FIRST row the
// step makes; a declined row sent again on a second attempt does not carry it twice), `note` (params.run.note).
// `budget` = stand-ins for the ESTIMATE only, for values unknown before the run: a field that comes from an earlier
// step (the Video built-in: { resolution: $inputs.resolution, duration: 14 } — "auto" priced at the clip's longest,
// core.wan's rule) or `inputSeconds`, the input clip's length a model priced by it is estimated on (the Upscale
// built-in: 60 — the longest it takes); never sent.
// `declined`: a failure whose words are the provider's content filter's (carousel/types.ts isDeclinedReason — a slide
// the filter blocked) answers `{ ok: false, declined: true }`, at the submit or at the settle, so a step with
// `retry: { on: "declined" }` is sent again once, as today's carousel sends such a slide (the runner, RB2).
// ADAPTIVE (slice AD, 2026-10-08 — Daniel: the node's ports are a function of the model it holds, like ComfyUI):
// `shape(with)` = modelShapeFor: `model` + the chosen model's OWN fields (getModel's schema, each FieldSpec as is, the
// hidden ones left out) + the step's own note / characterId / characterIds / analysisUsd / budget (and `inputs`,
// hidden: the same fields as one object); the outputs by the model's kind — video: video, videos, poster, …; image:
// image, images, …; audio: audio, audios, … (+ urls, url, usd, generationId every time). The static base keeps "*"
// open (a definition checked without a schema read); a schema that cannot be read right now → that base, with a note.

import { isDeclinedReason } from "@/lib/carousel/types";
import { getCatalogEntry, getModel, listCatalog } from "@/lib/models/catalog";
import { RUN_WORDS, startModelRun } from "@/lib/models/run";
import { readRunParams, type CatalogModel, type ModelEstimate } from "@/lib/models/types";
import { estimateUsd } from "@/lib/models/validate";
import { MODEL_RUN_TIMEOUT_MS } from "@/lib/wanSettle";
import { agentModelId, catalogModelId, noProvider } from "@/lib/mcp/tools/read";
import { generationIdFor } from "@/lib/workflows/ids";
import { isOwnStorageUrl } from "@/lib/media";
import { posterUrlOf } from "@/lib/poster";
import { ownerSetOf } from "@/lib/storageOwners";
import {
  isLiteralWrapper,
  type NodeDef, type NodeEstimate, type NodeInput, type NodeOutput, type NodeSettleResult, type NodeShape, type NodeStartResult, type SettledRow,
} from "@/lib/workflows/types";
import { ANY_FIELD } from "@/lib/workflows/validate";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const F = (name: string, kind: NodeInput["kind"], label: string, description: string, more: Partial<NodeInput> = {}): NodeInput =>
  ({ name, label, description, kind, required: false, ...more });

/** the step's own fields — every other `with` key is the model's */
export const MODEL_OWN_KEYS: ReadonlySet<string> = new Set(["model", "note", "characterId", "characterIds", "analysisUsd", "budget", "inputs", ANY_FIELD]);

/** the model's inputs from the step's fields: `inputs` first, then every non-own key over it; nulls left out. Pure. */
export function modelInputsOf(w: Obj): Obj {
  const out: Obj = {};
  if (isObj(w.inputs)) for (const [k, v] of Object.entries(w.inputs)) if (v !== undefined && v !== null) out[k] = v;
  for (const [k, v] of Object.entries(w)) if (!MODEL_OWN_KEYS.has(k) && v !== undefined && v !== null) out[k] = v;
  return out;
}

const isRefText = (v: unknown) => typeof v === "string" && v.startsWith("$");

/** The estimate from the fields as written: the catalog entry's price tiers on the literal inputs (no schema read —
 *  the field defaults are not known here, so a tier the defaults would pick is "estimated"); a field that comes from an
 *  earlier step (a reference) takes its `budget` stand-in when one is given. Pure. */
/** The estimate's parts from the fields as written (QP1, 2026-10-21: the dry run's quote pass asks the provider on the
 *  same body — src/lib/workflows/quote.ts): the model (a pseudo CatalogModel: the entry's price, no schema read), the
 *  body (the literal inputs + the `budget` stand-ins for the keys still unknown), `unresolved` (the model's keys whose
 *  value comes from an earlier step), inputSeconds, and the price list's estimate. Null = no model (a reference, or
 *  an id the catalog lacks). Pure. */
export function modelEstimateParts(w: Obj): { model: CatalogModel; body: Obj; unresolved: string[]; inputSeconds?: number; estimate: ModelEstimate } | null {
  const id = typeof w.model === "string" && !isRefText(w.model) ? catalogModelId(w.model) : "";
  const entry = id ? getCatalogEntry(id) : null;
  if (!entry) return null;
  const all = modelInputsOf(w);
  const body = Object.fromEntries(Object.entries(all).filter(([, v]) => !isRefText(v)));
  const unresolved = Object.keys(all).filter((k) => isRefText(all[k]));
  let inputSeconds: number | undefined;
  if (isObj(w.budget)) {
    for (const [k, v] of Object.entries(w.budget)) {
      if (v === undefined || v === null || isRefText(v)) continue;
      if (k === "inputSeconds") inputSeconds = typeof v === "number" && v > 0 ? v : undefined;
      else if (!(k in body)) body[k] = v;
    }
  }
  const model = { ...entry, endpoint: "generateVideo", resultPath: "prediction", fields: [], exampleInputs: null } as CatalogModel;
  const estimate = estimateUsd(model, body, inputSeconds === undefined ? undefined : { inputSeconds });
  return { model, body, unresolved, ...(inputSeconds !== undefined ? { inputSeconds } : {}), estimate };
}

function estimateModel(w: Obj): NodeEstimate {
  const id = typeof w.model === "string" && !isRefText(w.model) ? catalogModelId(w.model) : "";
  const parts = modelEstimateParts(w);
  if (!parts) return { usd: 0, estimated: true, text: id ? `No model \`${agentModelId(id)}\` — priced when it runs` : "priced when it runs", paidBy: "key" };
  const e = parts.estimate;
  // PV1 (2026-10-30): the key it runs on, named (the engine's routes clean the words for the agent — "· your key")
  return { usd: e.usd, estimated: true, text: `${noProvider(e.text)} · your Atlas Cloud key`, paidBy: "key" };
}

function settle(rows: SettledRow[]): NodeSettleResult {
  const row = rows[0];
  if (!row) return { pending: true };
  if (row.status === "failed") {
    const error = row.error ?? "The run failed.";
    // the provider's content filter (a declined slide): `retry: { on: "declined" }` sends it again
    return isDeclinedReason(row.error) ? { ok: false, error, declined: true } : { ok: false, error };
  }
  if (row.status !== "completed") return { pending: true };
  const run = readRunParams(row.params);
  const mirrored = (run?.outputs ?? []).map((o) => o.url).filter(Boolean);
  const urls = mirrored.length ? mirrored : (row.image_urls ?? []).filter((u): u is string => typeof u === "string" && !!u);
  const usd = isObj(row.params) && typeof row.params.atlasUsd === "number" ? row.params.atlasUsd : run?.estimate.usd ?? 0;
  const byKind = run ? { [run.kind]: urls[0] ?? null, [`${run.kind}s`]: urls } : {};
  // a video's still sits beside it on our storage (docs/INSTANT.md: `<video>.poster.jpg`) — slice AD's `poster` port
  const poster = run?.kind === "video" ? { poster: posterUrlOf(urls[0]) } : {};
  return { ok: true, outputs: { urls, url: urls[0] ?? null, usd, generationId: row.id, ...byKind, ...poster } };
}

/** the kind's BASE (types.ts NodeDef.inputs): the selector, the step's own fields, "*" open for the model's */
const MODEL_INPUTS: NodeInput[] = [
  F("model", "text", "Model", "The model's id (list_models / the Models page).", { required: true, widget: "model-pick" }),
  F("inputs", "json", "Inputs", "The model's inputs by their names (or give them as fields of the step).", { nullable: true, widget: "json", dependsOn: ["model"] }),
  F("note", "textarea", "Note", "Why it was made (kept with the run).", { nullable: true, maxLength: 1000, widget: "textarea", advanced: true }),
  F("characterId", "text", "Character", "One of your characters the run is about; empty = the run's character.", { nullable: true, widget: "character", advanced: true }),
  F("characterIds", "json", "Characters", "Every person's character, in order (Subject 1 first) — \"Videos with X\" finds the run by any of them.", { nullable: true, maxItems: 3, advanced: true }),
  F("analysisUsd", "number", "Prompt cost", "What the LLM step that wrote the prompt cost the app (its usd — non-zero only with usdOnRow) — kept on the step's first row, counted once.", { nullable: true, min: 0, advanced: true }),
  F("budget", "json", "Estimate stand-ins", "For the estimate only: values unknown before the run — a model field that comes from an earlier step (e.g. { duration: 14 }), or inputSeconds (the input clip's length). Never sent.", { nullable: true, advanced: true }),
  // the open field (validate.ts ANY_FIELD): every other key is one of the model's own inputs
  F(ANY_FIELD, "json", "Any other field", "One of the model's own inputs, by its name (model_info / the Models page).", { hidden: true }),
];
const MODEL_OUTPUTS: NodeOutput[] = [
  { key: "urls", type: "files", description: "every output, on your storage" },
  { key: "url", type: "file", description: "the first output" },
  { key: "usd", type: "number", description: "the estimate on your key" },
  { key: "generationId", type: "text", description: "the run's row" },
  { key: ANY_FIELD, type: "any", description: "by the model's kind: video / image / audio (the first output), videos / images / audios (all), poster (a video's still) — pass model=<id> to the node listing for its exact ports" },
];

// ── the shape (slice AD) ──────────────────────────────────────────────────────────────────────────────────────
export const MODEL_SELECTORS = ["model"] as const;
/** the step's own ports beside the model's (never sent to the model — MODEL_OWN_KEYS) */
const OWN_PORTS = ["note", "characterId", "characterIds", "analysisUsd", "budget"] as const;
const baseField = (name: string, more: Partial<NodeInput> = {}): NodeInput => {
  const f = MODEL_INPUTS.find((x) => x.name === name);
  if (!f) throw new Error(`model: no field ${name}`);
  const { dependsOn: _d, ...rest } = f;
  void _d;
  return { ...rest, ...more };
};
const plain = (v: unknown): unknown => (isLiteralWrapper(v) ? v.$literal : v);
/** the selector with the curated models as its options (the canvas's picker; any catalog id is taken) — the values in
 *  the agent's spelling (the provider's own models as "realstagram/…"; the run takes both) */
const selector = (): NodeInput => baseField("model", { options: listCatalog().map((e) => ({ value: agentModelId(e.id), label: e.name })) });
const COMMON_OUT: NodeOutput[] = [
  { key: "urls", type: "files", description: "every output, on your storage" },
  { key: "url", type: "file", description: "the first output" },
  { key: "usd", type: "number", description: "the estimate on your key" },
  { key: "generationId", type: "text", description: "the run's row" },
];
/** the outputs a model of this kind gives (the settle's keys) */
export function modelOutputsFor(kind: CatalogModel["kind"]): NodeOutput[] {
  switch (kind) {
    case "video":
      return [
        { key: "video", type: "video", description: "the first video" },
        { key: "videos", type: "videos", description: "every video" },
        { key: "poster", type: "image", description: "the first video's still (beside it on your storage)" },
        ...COMMON_OUT,
      ];
    case "image":
      return [{ key: "image", type: "image", description: "the first picture" }, { key: "images", type: "images", description: "every picture" }, ...COMMON_OUT];
    default:
      return [{ key: "audio", type: "audio", description: "the first sound" }, { key: "audios", type: "files", description: "every sound" }, ...COMMON_OUT];
  }
}

/** The model node's exact ports for the step's fields (types.ts NodeShape): `model` + the model's own fields from its
 *  schema (`load` = getModel — a lazy fetch, cached in-process; the goldens pass a stub), the hidden ones left out
 *  (the id, the provider's sync / base64 switches) and a required field given inside `inputs` (or `inputs` a
 *  reference) no longer required; + the step's own ports; the outputs by the model's kind. No model / an unknown one /
 *  one we cannot run → the selector only + the problem; a schema that cannot be read right now → the base (open)
 *  with a note — not the definition's fault. */
export async function modelShapeFor(
  w: Record<string, unknown>,
  load: (id: string) => Promise<CatalogModel | null> = getModel,
): Promise<NodeShape> {
  const raw = plain(w.model);
  const given = typeof raw === "string" && raw.trim() ? raw.trim() : null;
  if (!given) {
    return { inputs: [selector()], outputs: [], model: null, problemAt: "model", problems: ["Pick a model: `model` is a catalog id (list_models / the Models page)."] };
  }
  const id = catalogModelId(given);
  const entry = getCatalogEntry(id);
  if (!entry) {
    return { inputs: [selector()], outputs: [], model: null, problemAt: "model", problems: [`No model \`${agentModelId(id)}\` in the catalog — list_models lists them.`] };
  }
  const ref = { id, name: entry.name, ...(entry.vendor ? { vendor: entry.vendor } : {}), provider: entry.provider };
  let m: CatalogModel | null = null;
  try {
    m = await load(id);
  } catch {
    m = null;
  }
  if (!m) {
    return {
      inputs: MODEL_INPUTS,
      outputs: [...modelOutputsFor(entry.kind), MODEL_OUTPUTS[MODEL_OUTPUTS.length - 1]],
      model: ref,
      note: `The inputs of \`${agentModelId(id)}\` could not be read right now — checked against the node's base (any field taken); the run checks the model's own.`,
    };
  }
  if (m.unsupported) {
    return { inputs: [selector()], outputs: [], model: ref, problemAt: "model", problems: [`\`${agentModelId(id)}\` cannot be run here: ${noProvider(m.unsupported)}.`] };
  }
  const bag = plain(w.inputs);
  const bagRef = typeof bag === "string" && bag.startsWith("$");
  const inBag = (name: string) => bagRef || (!!bag && typeof bag === "object" && !Array.isArray(bag) && Object.prototype.hasOwnProperty.call(bag, name));
  const own = new Set<string>(MODEL_OWN_KEYS);
  const fields: NodeInput[] = m.fields
    .filter((f) => !f.hidden && !own.has(f.name))
    .map((f) => (f.required && inBag(f.name) ? { ...f, required: false } : { ...f }));
  const inputs: NodeInput[] = [selector(), ...fields, ...OWN_PORTS.map((n) => baseField(n)), baseField("inputs", { hidden: true })];
  const names = new Set(inputs.map((f) => f.name));
  const refused: Record<string, string> = {};
  for (const k of Object.keys(w)) {
    if (names.has(k)) continue;
    refused[k] = `\`${agentModelId(id)}\` has no field \`${k}\` — its fields: ${fields.map((f) => f.name).join(", ") || "none"} (model_info has them).`;
  }
  return { inputs, outputs: modelOutputsFor(m.kind), model: ref, ...(Object.keys(refused).length ? { refused } : {}) };
}

/** The time this step needs to START (NodeDef.minStartLeftMs — Fable, 2026-10-07, after Daniel's agent saw "Ran out of
 *  time sending the files" twice): the run core wants 40 s of budget before EACH file it sends to the provider and a 30 s
 *  margin on the last one (src/lib/models/run.ts), so the engine's 45 s floor for a paid node is enough for a step with
 *  no file, not for a Wan step with the clip and ten pictures — 45 s + 10 s per file, capped at 110 s (the tick's head
 *  share is 120 s, the run route 120 s: those start it; the MCP's 48 s wait and the webhooks' remainders do not, and the
 *  tick takes it within a minute). The files = the own-storage URLs among the resolved fields, a list spread — and (E1,
 *  2026-10-12) an object in a list too: the Wan step's `refers` is [{ url, type }], whose URLs the first count never
 *  reached, so the system Video's step kept the bare 45 s floor whatever it sent (the "Ran out of time" the floor was
 *  for, ~1 in 7 of the agent's Wan runs). A string counts at any depth ≤ 3 (a field, a list's entry, an entry's field,
 *  `inputs`' nested ones); budget / note never. */
export const MODEL_START_FLOOR = { baseMs: 45_000, perFileMs: 10_000, capMs: 110_000 } as const;
export function modelFileCount(inputs: Record<string, unknown>): number {
  let n = 0;
  const count = (v: unknown, depth: number): void => {
    if (typeof v === "string") {
      if (isOwnStorageUrl(v)) n++;
    } else if (depth < 3 && Array.isArray(v)) {
      for (const x of v) count(x, depth + 1);
    } else if (depth < 3 && v && typeof v === "object") {
      for (const x of Object.values(v as Record<string, unknown>)) count(x, depth + 1);
    }
  };
  for (const [k, v] of Object.entries(inputs)) {
    if (k === "budget" || k === "note") continue;
    count(v, 0);
  }
  return n;
}
export const modelStartMinLeftMs = (inputs: Record<string, unknown>): number =>
  Math.min(MODEL_START_FLOOR.capMs, MODEL_START_FLOOR.baseMs + MODEL_START_FLOOR.perFileMs * modelFileCount(inputs));

export const modelNode: NodeDef = {
  kind: "model",
  title: "Model",
  description: "Runs any model of the catalog on your key with its own inputs (as the Models page sends them). The outputs "
    + "are mirrored to your storage.",
  paid: true,
  // the settle's own limit for a model run (90 min, wanSettle's MODEL_RUN_TIMEOUT_MS)
  timeoutS: MODEL_RUN_TIMEOUT_MS / 1000,
  maxTimeoutS: MODEL_RUN_TIMEOUT_MS / 1000 + 600, // + 10 min: the row's own settle fails it first, in the row's words
  retryable: true,
  minStartLeftMs: modelStartMinLeftMs,
  inputs: MODEL_INPUTS,
  outputs: MODEL_OUTPUTS,
  shape: (w) => modelShapeFor(w),
  shapeBy: [...MODEL_SELECTORS],
  estimate: estimateModel,
  start: async (ctx, w): Promise<NodeStartResult> => {
    try {
      let spent = typeof w.analysisUsd === "number" && Number.isFinite(w.analysisUsd) && w.analysisUsd > 0 ? w.analysisUsd : null;
      // the LLM's cost rides on the FIRST row this step makes: a later attempt (a declined row sent again) whose earlier
      // attempt already made one does not carry it again (the cap and Costs count it once)
      if (spent !== null && ctx.attempt > 1) {
        const earlier = Array.from({ length: ctx.attempt - 1 }, (_, a) => generationIdFor(ctx.stepId, a + 1, 0));
        const { data } = await ctx.admin.from("generations").select("id").eq("user_id", ctx.userId).in("id", earlier);
        if (Array.isArray(data) && data.length) spent = null;
      }
      const r = await startModelRun(ctx.admin, ctx.userId, {
        // OF1: the run's account's owner-id set (storageOwners) — the core's file checks
        ownerIds: ownerSetOf(ctx),
        model: typeof w.model === "string" ? catalogModelId(w.model) : "",
        inputs: modelInputsOf(w),
        note: typeof w.note === "string" ? w.note : null,
        characterId: typeof w.characterId === "string" && w.characterId ? w.characterId : (ctx.characterId ?? null), // null = not given
        ...(Array.isArray(w.characterIds) ? { characterIds: w.characterIds.slice(0, 3).map((x) => (typeof x === "string" && x ? x : null)) } : {}),
        ...(spent !== null ? { analysisUsd: spent } : {}),
        id: ctx.generationId(),
        deadlineMs: ctx.deadlineMs,
        extraParams: ctx.extraParams,
      });
      if (r.ok) return { ok: true, generationId: r.generationId };
      const error = noProvider(r.error);
      // phase-aw (Hairline E3): the token has no job slot free — nothing written; the step waits for one (deferred)
      if (r.status === 429 && !r.generationId) return { ok: false, status: r.status, error, deferred: true };
      // the provider's content filter refused the submit (its words after the row was made): `retry: { on: "declined" }`
      if (r.generationId && r.status === 502 && isDeclinedReason(r.error)) return { ok: false, status: r.status, error, declined: true };
      // E1 (2026-10-12): the run core ran out of time BEFORE the provider got anything (its row failed, never submitted —
      // RUN_WORDS.late / lateSubmit): transient, so a step with `retry: { on: "transient" }` sends it again under its next
      // attempt (the runner checks the row really is unsent: attemptUnsent); nothing was billed
      if (r.generationId && (r.error === RUN_WORDS.late || r.error === RUN_WORDS.lateSubmit)) return { ok: false, status: r.status, error, transient: true };
      // a row already made (and failed, or running unrecorded) is never tried again; a read that failed may be
      return { ok: false, status: r.status, error, ...(r.status >= 500 && !r.generationId ? { transient: true } : {}) };
    } catch (e) {
      return { ok: false, status: 500, error: e instanceof Error ? e.message : String(e) };
    }
  },
  onSettle: (rows) => settle(rows),
};
