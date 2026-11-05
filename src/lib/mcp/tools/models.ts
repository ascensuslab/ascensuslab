// MCP tools · models (2026-10-06, docs/MODELS.md slice C; opus5-changes/2026-10-07-models/c-mcp) — Daniel: "my agent,
// through the MCP, gets full access to every model that matters … very agentic friendly." Any model of the catalog,
// zero code per model: a model is a catalog record + its input schema (slice A), one run core (slice B).
//   list_models   the curated set for the vertical (default influencer), or every model; kind / query narrow it
//   model_info    one model: its inputs (FieldSpec, hidden ones left out), a working example, the readme, the price
//                 tiers, how the estimate is made, how to send files
//   run_model     validate → estimate → (dry_run answers here: the exact body, the files, the estimate, the key's
//                 name — nothing sent, nothing written) → the active key → the duplicate claim → the guard →
//                 startModelRun (the row is the first write; params.via = the guard's stamp)
// THE ORDER (act.ts's rule, every paid tool): reads only (the model, the inputs, the character, the key, the claim) →
// ctx.guard.assertSlot() + assertCanSpend(estimate.usd, "model run") → only then the core. The cap sums the row's
// params.atlasUsd (guard.ts rowSpendUsd's fallback branch reads it for mode "model"). Results come back through
// get_job / wait_for_job / list_jobs {mode: "model"}: output_urls holds every output, `run` says what ran.
// THE PROVIDER IS NEVER NAMED (Daniel, 2026-10-06: "we are Realstagram; it just enables us"): every catalog text
// (names, profiles, families, tags, field descriptions, the readme, the example, refusals from the cores) passes
// through read.ts noProvider; the provider's own models are shown as "realstagram/…" (agentModelId) and either
// spelling runs (catalogModelId); the readme loses its API samples and links; example files become placeholders.
// The agent's own inputs are echoed as given (data: URIs shortened — never megabytes back).
// PV1 (2026-10-30 — docs/MODELS.md "Providers (PV1)"; still 92 tools): the providers are NAMED AS DATA — every entry
// carries `provider` (the one place a name appears; the prose stays clean). list_models takes `provider` (default the
// media models, as before; "openrouter" = the language models an llm step calls — the curated seven, all: true every
// one; "runpod" = the GPU workers; "any" = all of them). model_info on a language model ("llm:<id>") answers its view, its
// inputs (the llm node's ports for it) and `run_with` — the one-step workflow (oneStep.ts llmDefinition) run_workflow
// runs; run_model refuses a language model (its answer is a step's output, not a job) and a GPU worker (generate_image).

import { createHash, randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getActiveAtlasKey, getAtlasKeyState } from "@/lib/atlasKeyStore";
import { noKeyWords as keyWordsFor } from "@/lib/mcp/keyWords";
import type { ProviderId } from "@/lib/providers";
import { ownsCharacter } from "@/lib/charactersServer";
import { claimDecision, claimIds } from "@/lib/mcp/tools/act";
import { agentJobRef, agentModelId, answer, catalogModelId, isProviderUrl, noProvider, wordsOf } from "@/lib/mcp/tools/read";
import { releasing } from "@/lib/mcp/guard";
import { McpRefusal, type McpCtx } from "@/lib/mcp/types";
import { noteParams } from "@/lib/jobNotes";
import {
  parseDataUri, runUploads, startModelRun, type RunUpload, type StartModelRunInput, type StartModelRunResult,
} from "@/lib/models/run";
import type { CatalogEntry, CatalogModel, FieldSpec, GpuEntry, LlmEntry, ModelEstimate, ModelKind, ModelPrice } from "@/lib/models/types";
import { llmDefinition } from "@/lib/workflows/oneStep";
import { MAX_CLIP_BYTES, downloadOwnMedia, dropTempDir, makeTempDir, probeClip } from "@/lib/wan/media";
import { actorOf } from "@/lib/team";
import { ownerSetOf } from "@/lib/storageOwners";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

export const MODEL_TOOL_NAMES = ["list_models", "model_info", "run_model"] as const;

// ── the cores, injectable (the golden runs fakes; the server passes nothing) ─────────────────────────────────
export type ListCatalogOpts = { all?: boolean; vertical?: string; kind?: string; query?: string };
/** validate.ts's answer: every error at once (a string or an { field?, message }), or the body to send */
export type ValidateResult = { ok: true; body: Obj } | { ok: false; errors: readonly unknown[] };
export type KeyName = { name: string; last4: string };
export type ModelsDeps = {
  /** the curated set (in curated order) or, with all, every model of the snapshot; kind video | image | audio |
   *  "tools" (the task), query = every word in the id / name / family / tags */
  listCatalog: (opts: ListCatalogOpts) => CatalogEntry[] | Promise<CatalogEntry[]>;
  /** entry + schema normalised + example; null = no such model */
  getModel: (id: string) => Promise<CatalogModel | null>;
  getModelReadme: (id: string) => Promise<string | null>;
  /** OF1: `ownerIds` = the account's owner-id set the file values are checked against (storageOwners) */
  validateInputs: (model: CatalogModel, inputs: Obj, opts: { userId: string; ownerIds?: readonly string[] }) => ValidateResult | Promise<ValidateResult>;
  estimateUsd: (model: CatalogModel, body: Obj, opts?: { inputSeconds?: number }) => ModelEstimate | Promise<ModelEstimate>;
  /** a model billed by its INPUT clip's length: that clip measured (run.ts's rule — the first video file), else undefined */
  measureInputSeconds: (model: CatalogModel, body: Obj) => Promise<number | undefined>;
  /** run.ts's core (its own refusals before any write; the row is its first write) */
  startModelRun: (admin: SupabaseClient, userId: string, input: StartModelRunInput) => Promise<StartModelRunResult>;
  /** the snapshot's syncedAt — "prices as of" */
  snapshotSyncedAt: () => string | Promise<string>;
  /** the ACTIVE key, decrypted (the real run's check, as act.ts) — only its name and last4 leave here */
  activeKey: (admin: SupabaseClient, userId: string) => Promise<(KeyName & { id: string }) | null>;
  /** the active key's name and last4 WITHOUT reading the key itself (dry_run) */
  keyOnFile: (admin: SupabaseClient, userId: string) => Promise<KeyName | null>;
  /** QP1 (2026-10-21): the provider's quote on the owner's ACTIVE key for this body (models/quote.ts — free; never
   *  throws; no key / no answer → `base` with quoted: false) */
  quote: (admin: SupabaseClient, userId: string, i: { model: CatalogModel; body: Obj; base: ModelEstimate; inputSeconds?: number }) => Promise<ModelEstimate>;
  /** PV1: the other providers' rows (unified.ts listUnified without the media models): the language models (curated, or
   *  every one with `all`), the GPU workers; `query` = every word in the id / name / vendor / tags */
  listOthers: (opts: { providers: readonly ProviderId[]; all: boolean; query?: string }) => (LlmEntry | GpuEntry)[] | Promise<(LlmEntry | GpuEntry)[]>;
  /** PV1: a row of another provider by its key ("llm:<id>" · "worker:<id>"; a bare listable LLM id too) — null = none */
  otherEntry: (key: string) => LlmEntry | GpuEntry | null | Promise<LlmEntry | GpuEntry | null>;
  /** PV1: a language model's inputs — the llm node's ports for it, as the Playground's LLM page shows them */
  llmFields: (modelId: string) => FieldSpec[] | Promise<FieldSpec[]>;
  now: () => number;
  freshId: () => string;
};

// slice A's catalog (catalog.ts, validate.ts), loaded on the first call that needs it (run.ts's way: the snapshot is
// ≈ 0.6 MB of JSON — every other tool of the server runs without it; the golden brings fakes)
const catalog = () => import("@/lib/models/catalog");
const validate = () => import("@/lib/models/validate");
const CATALOG_DEPS: Pick<ModelsDeps, "listCatalog" | "getModel" | "getModelReadme" | "validateInputs" | "estimateUsd" | "snapshotSyncedAt"> = {
  listCatalog: async (opts) => {
    const c = await catalog();
    await c.refreshPrices(); // QP1: the daily task's newer prices over the snapshot's
    return c.listCatalog(opts);
  },
  getModel: async (id) => (await catalog()).getModel(id),
  getModelReadme: async (id) => (await catalog()).getModelReadme(id),
  validateInputs: async (m, inputs, opts) => (await validate()).validateInputs(m, inputs, opts),
  estimateUsd: async (m, body, opts) => (await validate()).estimateUsd(m, body, opts),
  snapshotSyncedAt: async () => (await catalog()).snapshotSyncedAt(),
};

const isClip = (u: RunUpload): boolean =>
  u.accept === "video" || (u.accept === "any" && !u.value.startsWith("data:") && /\.(mp4|mov|webm|m4v)$/i.test(u.value.split("?")[0]));
/** run.ts's measurement before its estimate, done here too so the guard is asked for what the row will carry: the
 *  first video file of an input_media_duration model, downloaded (own storage only — validate.ts checked) or
 *  written from its data: URI to a temp dir (always removed), and probed. Reads only, free. */
async function measureInputSeconds(model: CatalogModel, body: Obj): Promise<number | undefined> {
  if (model.price?.category !== "input_media_duration") return undefined;
  const u = runUploads(model, body).find(isClip);
  if (!u) return undefined;
  let tmp: string | null = null;
  try {
    tmp = await makeTempDir();
    const path = join(tmp, "input");
    if (u.value.startsWith("data:")) {
      const d = parseDataUri(u.value);
      if (!d) return undefined;
      await writeFile(path, d.bytes);
    } else {
      await downloadOwnMedia(u.value, path, MAX_CLIP_BYTES, `The file in "${u.field}"`);
    }
    return Math.round((await probeClip(path)).seconds * 100) / 100;
  } finally {
    await dropTempDir(tmp);
  }
}

const unified = () => import("@/lib/models/unified");
const OTHER_DEPS: Pick<ModelsDeps, "listOthers" | "otherEntry" | "llmFields"> = {
  listOthers: async (o) => {
    const providers = o.providers.filter((p) => p !== "atlas");
    if (!providers.length) return [];
    return (await unified()).listUnified({ providers, all: o.all, query: o.query }) as (LlmEntry | GpuEntry)[];
  },
  otherEntry: async (key) => {
    const u = await unified();
    const k = key.trim();
    const hit = k.startsWith("llm:") || k.startsWith("worker:") ? u.getUnifiedEntry(k) : u.getUnifiedEntry(`llm:${k}`);
    return hit && (hit.kind === "llm" || hit.kind === "gpu") ? hit : null;
  },
  llmFields: async (modelId) => {
    const [{ llmShapeFor }, { llmPageFields }] = await Promise.all([import("@/lib/workflows/nodes/llm"), import("@/components/playground/llmPageView")]);
    return llmPageFields(llmShapeFor({ model: modelId }).inputs.filter((f) => !f.hidden) as unknown as Obj[]);
  },
};

const DEFAULTS: ModelsDeps = {
  ...CATALOG_DEPS,
  ...OTHER_DEPS,
  measureInputSeconds,
  startModelRun: (admin, userId, input) => startModelRun(admin, userId, input),
  activeKey: async (admin, userId) => {
    const k = await getActiveAtlasKey(admin, userId);
    return k ? { id: k.id, name: k.name, last4: k.last4 } : null;
  },
  keyOnFile: async (admin, userId) => {
    const a = (await getAtlasKeyState(admin, userId)).active;
    return a ? { name: a.name, last4: a.last4 } : null;
  },
  quote: async (admin, userId, i) => {
    try {
      const k = await getActiveAtlasKey(admin, userId);
      if (!k) return { ...i.base, quoted: false };
      return await (await import("@/lib/models/quote")).quoteEstimate({ key: k.key, keyId: k.id, ...i });
    } catch {
      return { ...i.base, quoted: false };
    }
  },
  now: () => Date.now(),
  freshId: () => randomUUID(),
};
/** ctx.deadlineMs absent: the route's own budget (maxDuration 300 less a margin) */
const DEFAULT_BUDGET_MS = 280_000;

// ── words ────────────────────────────────────────────────────────────────────────────────────────────────────
/** PV1 (2026-10-30): the no-key refusal per provider — the one sentence src/lib/mcp/keyWords.ts holds for each (the media
 *  key's starts `no_key`, unnamed — the agent's prose stays clean; an LLM's `no_openrouter_key`, a GPU worker's
 *  `no_runpod_key`). A core's 428 passes its own `error` (no_atlas_key …) through the same function. */
export const noKeyWords = (provider: ProviderId | string = "atlas"): string => keyWordsFor(provider);
/** the media key's (every model this tool runs is Atlas Cloud's) — what run_model says without one */
export const NO_KEY_WORDS = noKeyWords("atlas");
export const HOW_TO_SEND_FILES =
  "Any of YOUR files on our storage: upload with presign_upload (pictures, videos and audio), then pass the public_url (an output_url " +
  "of an earlier job or a copy_trending_media url works as is); or a data: URI ≤ 3 MB (in all).";
const RUN_NEXT = "reconcile, then get_job(id) or wait_for_job(id); output_urls holds every output";
/** list_models: a list longer than this shows no profile / tags / family (model_info has them) */
export const LONG_LIST = 80;

// ── views (pure; exported for the golden) ──────────────────────────────────────────────────────────────────────
const r6 = (n: number) => Math.round(n * 1e6) / 1e6;
/** one of validate.ts's errors as words (a string, or an { field?, message } object — run.ts's errorText) */
export function errorWords(e: unknown): string {
  if (typeof e === "string") return noProvider(e);
  if (isObj(e) && typeof e.message === "string") return noProvider(typeof e.field === "string" && e.field ? `${e.field}: ${e.message}` : e.message);
  return noProvider(JSON.stringify(e));
}
const DATA_URI_RE = /^data:([^;,]*)((?:;[^;,]*)*),/i;

/** A data: URI as a short line ("data:image/png, 412 KB — stored on our storage when it runs"); anything else as is. */
export function shortData(v: string): string {
  const m = DATA_URI_RE.exec(v);
  if (!m) return v;
  const payload = v.length - m[0].length;
  const bytes = /;base64/i.test(m[2] ?? "") ? Math.floor((payload * 3) / 4) : payload;
  const size = bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `data:${m[1] || "application/octet-stream"}, ${size} — stored on our storage when it runs`;
}
/** The agent's inputs echoed back: as given, data: URIs shortened, the model id as the agent knows it. */
export function echoInputs(v: unknown, top = true): unknown {
  if (typeof v === "string") return shortData(v);
  if (Array.isArray(v)) return v.map((x) => echoInputs(x, false));
  if (!isObj(v)) return v;
  const out: Obj = {};
  for (const [k, x] of Object.entries(v)) out[k] = top && k === "model" && typeof x === "string" ? agentModelId(x) : echoInputs(x, false);
  return out;
}

/** price: the cheapest tier first (from_usd / unit / text), then every tier with the inputs that select it. */
export function priceView(p: ModelPrice, withTiers = true): Obj {
  const rows = Array.isArray(p?.rows) ? p.rows : [];
  const lowest = rows.reduce<(typeof rows)[number] | null>((m, r) => (m === null || r.usd < m.usd ? r : m), null);
  return {
    from_usd: lowest ? r6(lowest.usd) : null,
    unit: lowest?.unit ?? null,
    text: noProvider(p?.lowestText ?? ""),
    billed: noProvider(p?.label ?? ""),
    ...(withTiers
      ? {
          tiers: rows.map((r) => ({
            label: noProvider(r.label),
            unit: r.unit,
            usd: r6(r.usd),
            estimated: r.estimated,
            inputs: r.quoteDefaults ?? {},
          })),
        }
      : {}),
  };
}

export type KindFilter = ModelKind | "tools" | "any";

/** One list_models entry. The price is the cheapest tier unless `tiers` (Fable, 2026-10-07: the curated list without
 *  them is ≈ 35 KB instead of ≈ 69 KB — model_info always has them); `long` = a long list (all 400+ models): no
 *  profile / tags / family either — model_info has everything. */
export function entryView(e: CatalogEntry, o: { tiers?: boolean; long?: boolean } = {}): Obj {
  const long = o.long === true;
  return {
    id: agentModelId(e.id),
    // PV1: who serves it, as data (the media models: "atlas")
    provider: e.provider ?? "atlas",
    name: noProvider(e.name) || agentModelId(e.id),
    kind: e.kind,
    task: e.task,
    price: priceView(e.price, o.tiers === true),
    ...(long
      ? {}
      : {
          profile: noProvider(e.profile ?? ""),
          tags: [...new Set((e.tags ?? []).map(noProvider).filter(Boolean))],
          family: noProvider(e.family ?? ""),
        }),
    developer: e.developer === true,
    ...(e.curated?.note ? { curated_note: noProvider(e.curated.note) } : {}),
  };
}

/** PV1: a language model as list_models / model_info show it: its key (model_info takes it), who serves it, what it reads,
 *  JSON answers, the price per 1M tokens in / out, free. */
export function llmEntryView(e: LlmEntry): Obj {
  return {
    id: e.id,
    provider: e.provider,
    kind: "llm",
    name: e.name,
    vendor: e.vendor,
    context: e.context,
    reads: ["text", ...(e.vision ? ["image"] : []), ...(e.video ? ["video"] : []), ...(e.audio ? ["audio"] : [])],
    json: e.structuredOutputs,
    price: { in_per_m: r6(e.pricing.prompt), out_per_m: r6(e.pricing.completion), ...(e.pricing.request ? { per_call: r6(e.pricing.request) } : {}) },
    free: e.free,
    ...(e.curated?.note ? { curated_note: e.curated.note } : {}),
  };
}
/** PV1: a GPU worker as list_models / model_info show it — it runs through generate_image (or a workflow's gpu step) */
export function gpuEntryView(e: GpuEntry): Obj {
  return { id: e.id, provider: e.provider, kind: "gpu", name: e.name, makes: e.out, price: { per_image_usd: r6(e.usdPerImage) }, run_with: "generate_image" };
}
/** PV1: run_model's refusal for a language model / a GPU worker (their results are a step's output / a swap job) */
export const runModelElsewhere = (e: LlmEntry | GpuEntry): string =>
  e.kind === "llm"
    ? `Not sent: ${e.id} is a language model — its answer is a workflow step's output, not a job. model_info("${e.id}") gives run_with { tool: "run_workflow", definition }: run_workflow { definition, inputs } runs it as a one-step workflow (one call, on the owner's own key); get_run shows the answer.`
    : `Not sent: ${e.id} is a GPU worker — generate_image runs it (or a workflow's gpu step).`;

/** One input as model_info shows it (hidden ones never reach here). */
export function fieldView(f: FieldSpec): Obj {
  const d = f.default;
  return {
    name: f.name,
    kind: f.kind,
    required: f.required,
    ...(d !== undefined && !(typeof d === "string" && isProviderUrl(d)) ? { default: typeof d === "string" ? noProvider(d) : d } : {}),
    ...(f.nullable ? { nullable: true } : {}),
    ...(f.forced !== undefined ? { forced: f.forced } : {}),
    ...(f.options?.length ? { options: f.options.map((o) => ({ value: o.value, label: noProvider(String(o.label ?? o.value)) })) } : {}),
    ...(f.min !== undefined ? { min: f.min } : {}),
    ...(f.max !== undefined ? { max: f.max } : {}),
    ...(f.step !== undefined ? { step: f.step } : {}),
    ...(f.accept ? { accept: f.accept } : {}),
    ...(f.minItems !== undefined ? { minItems: f.minItems } : {}),
    ...(f.maxItems !== undefined ? { maxItems: f.maxItems } : {}),
    ...(f.itemObject ? { itemObject: f.itemObject } : {}),
    description: noProvider(f.description || f.label || f.name),
  };
}

const FILE_PLACEHOLDER: Record<NonNullable<FieldSpec["accept"]>, string> = {
  image: "<your image: presign_upload → public_url, or a data: URI>",
  video: "<your video: presign_upload → public_url>",
  audio: "<your audio: presign_upload → public_url, or a data: URI>",
  any: "<your file: presign_upload → public_url, or a data: URI>",
};
/** The provider's example inputs as a start for run_model: only the inputs the agent may send (hidden / unknown ones
 *  are refused by run_model), every file a placeholder for the agent's own (the example's files are the provider's
 *  samples, which run_model refuses anyway), texts without the provider's name. */
export function exampleView(m: CatalogModel): Obj | null {
  const ex = m.exampleInputs;
  if (!isObj(ex)) return null;
  const fields = new Map(m.fields.map((f) => [f.name, f]));
  const out: Obj = {};
  for (const [k, v] of Object.entries(ex)) {
    const f = fields.get(k);
    if (!f || f.hidden || f.forced !== undefined) continue;
    const file = f.kind === "upload" || f.kind === "uploads";
    const ph = FILE_PLACEHOLDER[f.accept ?? "any"];
    const clean = (x: unknown): unknown =>
      typeof x === "string"
        ? /^(https?:|data:)/i.test(x.trim())
          ? file || isProviderUrl(x) ? ph : x
          : noProvider(x)
        : Array.isArray(x)
          ? x.map(clean)
          : isObj(x)
            ? Object.fromEntries(Object.entries(x).map(([a, b]) => [a, clean(b)]))
            : x;
    out[k] = clean(v);
  }
  return Object.keys(out).length ? out : null;
}

/** The readme for an agent: no API samples (code blocks — run_model is the way in), no pictures, no links to the
 *  provider, its name taken out. */
export function readmeView(md: string | null | undefined): string | null {
  if (!md) return null;
  const t = noProvider(md.replace(/```[\s\S]*?(?:```|$)/g, "").replace(/!\[[^\]]*\]\([^)]*\)/g, ""))
    .replace(/\[([^\]]*)\]\(\s*\)/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return t || null;
}

/** model_info's `quote` (QP1): the list's tiers are the public figures; the exact one is a free quote on the owner's key */
export const QUOTE_INFO = { how: "run_model dry_run quotes on your key" } as const;

/** How the estimate is made for this model's billing (docs/MODELS.md §3 A estimateUsd). */
export function estimateRule(p: ModelPrice): string {
  const tail = " run_model with dry_run: true prices your exact inputs (free).";
  const rule: Record<string, string> = {
    output_duration: "Per second of the OUTPUT video: the tier your inputs select (resolution, sound …) × duration (else the model's default length).",
    video_token_postpaid: "Per second of output, an ESTIMATE (the real charge comes from the run): the tier your inputs select × duration.",
    input_media_duration: "Per second of the INPUT clip or audio you send: the tier × its measured length.",
    image_count: "Per image: the tier your inputs select × num_images (or n; default 1).",
    composite: "The tier your inputs select (resolution, switches …) × the images or seconds made.",
    fixed_request: "One price per run.",
    pixel: "Per megapixel of the output image.",
    character: "Per 1,000 characters of the text (rounded up).",
    image_token: "Billed by tokens: the estimate takes the cheapest tier (≈); the real charge comes from the run.",
    text_token: "Billed by tokens: the estimate takes the cheapest tier (≈); the real charge comes from the run.",
  };
  return (rule[p?.category] ?? "One price per run, estimated (≈).") + tail;
}

/** QP1: `quoted` always said (true = the provider's quote on the owner's key; false = the price list's tier), with the
 *  account's `discount` and `partial` when the quote has them — facts only */
const estimateView = (e: ModelEstimate): Obj => ({ ...e, usd: r6(e.usd), row: noProvider(String(e.row ?? "")), text: noProvider(String(e.text ?? "")), quoted: e.quoted === true });

// ── shared reads ─────────────────────────────────────────────────────────────────────────────────────────────
/** PV1: the model an id names — "llm:<id>" / "worker:<id>" another provider's row; any other id the media model (read
 *  first — a media id always wins), and only when there is none, a bare language-model id */
async function readAnyModel(d: ModelsDeps, raw: string): Promise<{ media: CatalogModel } | { other: LlmEntry | GpuEntry }> {
  const t = raw.trim();
  if (t.startsWith("llm:") || t.startsWith("worker:")) {
    const other = await d.otherEntry(t);
    if (!other) throw new McpRefusal(`No model "${t}". list_models { provider: "openrouter" } lists the language models, { provider: "runpod" } the GPU workers.`);
    return { other };
  }
  try {
    return { media: await readModel(d, t) };
  } catch (e) {
    const other = e instanceof McpRefusal && /^No model /.test(e.message) ? await d.otherEntry(t) : null;
    if (other) return { other };
    throw e;
  }
}

async function readModel(d: ModelsDeps, raw: string): Promise<CatalogModel> {
  const id = catalogModelId(raw);
  let m: CatalogModel | null;
  try {
    m = await d.getModel(id);
  } catch (e) {
    throw new McpRefusal(`Could not read the inputs of ${agentModelId(id)} right now (${noProvider(wordsOf(e))}). Try again in a minute.`);
  }
  if (!m) throw new McpRefusal(`No model "${agentModelId(id)}". list_models has the ids (all: true lists every model).`);
  return m;
}

type ClaimRow = { id: string; status: string; created_at: string };
async function readClaim(ctx: McpCtx, ids: { current: string; previous: string }): Promise<ClaimRow[]> {
  const { data, error } = await ctx.admin
    .from("generations")
    .select("id, status, created_at")
    .eq("user_id", ctx.userId)
    .in("id", [ids.current, ids.previous]);
  if (error) throw new Error(`generations read (duplicate check): ${error.message}`);
  return (data ?? []) as ClaimRow[];
}

async function requireCharacter(ctx: McpCtx, id: string): Promise<string> {
  const cid = id.toLowerCase();
  if (!(await ownsCharacter(ctx.admin, ctx.userId, cid))) {
    throw new McpRefusal("Not sent: no character with that id in your account (list_characters has the ids).");
  }
  return cid;
}

const skipped = (row: { id: string; status?: string }, name: string): Obj => ({
  skipped: true,
  id: row.id,
  generation_id: row.id,
  ...(row.status ? { status: row.status } : {}),
  reason:
    `The same ${name} run (same inputs) was sent moments ago (generation ${row.id}${row.status ? `, ${row.status}` : ""}); nothing new was sent. ` +
    "Follow that one with get_job; pass allow_repeat: true for a deliberate second take.",
});

const coreRefusal = (r: { status: number; error: string; errors?: readonly unknown[]; generationId?: string }): McpRefusal => {
  if (r.status === 428) return new McpRefusal(noKeyWords(r.error));
  if (r.errors?.length) return new McpRefusal(`Not sent — fix these:\n- ${r.errors.map(errorWords).join("\n- ")}`);
  const words = noProvider(r.error).replace(/^Not sent[:—-]?\s*/i, "");
  return new McpRefusal(`Not sent: ${words}${r.generationId ? ` (generation ${r.generationId} — see get_job)` : ""}`);
};

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

// ── the input schemas ──────────────────────────────────────────────────────────────────────────────────────────
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const modelId = z
  .string()
  .min(1)
  .max(200)
  .describe('The model\'s id from list_models, e.g. "alibaba/wan-3.0/image-to-video".');

export const MODEL_SHAPES = {
  list_models: {
    vertical: z
      .enum(["influencer", "ecommerce", "any"])
      .default("influencer")
      .describe('Which curated set: "influencer" (default — AI-influencer content: videos, pictures, lipsync, voices, upscalers), "ecommerce" (later; empty for now), "any" = every curated model.'),
    kind: z
      .enum(["video", "image", "audio", "tools", "any"])
      .default("any")
      .describe('Only models that make this: "video", "image", "audio" (voices, sound), "tools" (upscalers, photo clean-up, relight), "any" (default).'),
    all: z
      .boolean()
      .default(false)
      .describe("true = every model there is (400+), not only the curated set. Combine with kind / query; a list over 80 models leaves out profile / tags / family (model_info has them)."),
    tiers: z
      .boolean()
      .default(false)
      .describe("true = each price also lists every tier [{label, unit, usd, estimated, inputs = the input values that select it}] — to compare prices across models. Default false: the cheapest tier only (model_info always has every tier)."),
    query: z
      .string()
      .max(100)
      .optional()
      .describe('Words that must all appear in the name, id, family or tags (any case), e.g. "kling", "lipsync", "seedance 2.5".'),
    provider: z
      .enum(["atlas", "openrouter", "runpod", "any"])
      .default("atlas")
      .describe("Whose models: the media models (default — video, image, audio, tools: run_model runs them), the language models an LLM step calls (the curated few; all: true lists every one), the GPU workers, or any. Each entry says its provider."),
  },
  model_info: {
    model: modelId,
  },
  run_model: {
    model: modelId,
    inputs: z
      .record(z.unknown())
      .describe(
        "The model's inputs by name, exactly as model_info lists them (its example_inputs is a working start; leave out what you do not set — the defaults apply). " +
          "Files: your own files on our storage (presign_upload → public_url, an output_url of an earlier job) or a data: URI ≤ 3 MB in all. Unknown names are refused.",
      ),
    note: z
      .string()
      .max(2000)
      .optional()
      .describe('Why this run, in a few words (kept on the job, shown in History), e.g. "teaser for Elena\'s beach post".'),
    character_id: z
      .string()
      .regex(UUID_RE, "character_id must be a UUID")
      .optional()
      .describe("The character this run is for (an id from list_characters) — recorded on the job; it does not change the inputs."),
    dry_run: z
      .boolean()
      .optional()
      .describe("true = check and price only (free): the exact body that would be sent, the files, the estimate and which key would pay — nothing sent, nothing written."),
    allow_repeat: z
      .boolean()
      .optional()
      .describe("true = run even if the same model + inputs went out in the last ~2 minutes (a deliberate second take). Default false: a repeat is answered { skipped: true } with the first one's id."),
  },
} as const;

// ── the tools ────────────────────────────────────────────────────────────────────────────────────────────────
/** E3: model_info's `refused_billed` — curated.json's `refusedBilled` when it is known for this model (observed on the
 *  ledger or stated by the provider), else this sentence. */
export const REFUSED_BILLED_UNKNOWN = "unknown — check the ledger";
export function refusedBilled(m: Pick<CatalogModel, "curated">): string {
  const known = m.curated?.refusedBilled;
  return typeof known === "string" && known.trim() ? noProvider(known.trim()) : REFUSED_BILLED_UNKNOWN;
}

export function registerModels(server: McpServer, ctx: McpCtx, deps: Partial<ModelsDeps> = {}): void {
  /** answer() + the guard's claims closed when the call ends (phase-aw, Hairline E3 — guard.ts releasing) */
  const paid = releasing(ctx.guard, answer);
  const d: ModelsDeps = { ...DEFAULTS, ...deps };

  server.registerTool(
    "list_models",
    {
      title: "List models",
      description:
        "The AI models you can run for the owner — video, image, audio and tools — each billed to the owner's own key at the price shown. " +
        "Default: the curated set for AI-influencer content, best first (Wan 3.0 Prime, Seedance, Kling, Veo, Nano Banana, Seedream, lipsync, voices, upscalers …); " +
        "all: true lists every model (400+); kind and query narrow either list. Each: id (what model_info and run_model take), name, kind, task " +
        "(e.g. image-to-video), price {from_usd, unit, text, billed} = the cheapest tier (tiers: true adds every tier [{label, unit, usd, " +
        "estimated, inputs = the input values that select it}]; model_info always has them), profile, tags, family, developer (true = a cheaper " +
        "developer edition of a model), curated_note, provider (who serves it). provider: the language models an LLM step calls (each: id, name, " +
        "vendor, context, reads, json, price per 1M tokens in / out, free — run one with run_workflow, model_info gives the definition) and the GPU " +
        "workers are listed on request. prices_as_of = when the prices were read. Free, reads only. Next: model_info(id) for its inputs and every " +
        "price tier, then run_model.",
      inputSchema: MODEL_SHAPES.list_models,
      annotations: { readOnlyHint: true },
    },
    async (args) =>
      answer("list_models", async () => {
        const all = args.all === true;
        const tiers = args.tiers === true;
        const vertical = args.vertical ?? "influencer";
        const kind = (args.kind ?? "any") as KindFilter;
        const query = args.query?.trim() || undefined;
        // PV1: whose models — the media models (the default, as before), the language models, the GPU workers, or any
        const provider = (args.provider ?? "atlas") as ProviderId | "any";
        const media = provider === "atlas" || provider === "any";
        const models = media
          ? await d.listCatalog({
              all,
              ...(all || vertical === "any" ? {} : { vertical }),
              ...(kind !== "any" ? { kind } : {}),
              ...(query ? { query } : {}),
            })
          : [];
        // a media kind narrows the media models only; the other providers' rows have none of those kinds
        const others =
          provider === "atlas" || kind !== "any"
            ? []
            : await d.listOthers({ providers: provider === "any" ? ["openrouter", "runpod"] : [provider], all, ...(query ? { query } : {}) });
        if (!media) {
          const what = provider === "openrouter" ? (all ? "Every language model" : "The curated language models") : "The GPU workers";
          const views = others.map((e) => (e.kind === "llm" ? llmEntryView(e) : gpuEntryView(e)));
          const notes = [
            `${what}${query ? `, matching "${query}"` : ""}: ${views.length}.`,
            kind !== "any" ? `kind ${kind} is a media model's — none here.` : null,
            provider === "openrouter" && !all ? "all: true lists every language model." : null,
            provider === "openrouter"
              ? "Prices per 1M tokens in / out on the owner's own key. model_info(id) has a model's inputs and run_with — the one-step workflow run_workflow runs (one call; get_run shows the answer)."
              : "generate_image runs the face swap on the owner's own GPU.",
          ].filter(Boolean);
          return { models: views, count: views.length, curated: !all, prices_as_of: await d.snapshotSyncedAt(), note: notes.join(" ") };
        }
        const long = models.length > LONG_LIST;
        const what = all ? "Every model" : `The curated ${vertical === "any" ? "" : `${vertical} `}set`;
        const notes = [
          `${what}${kind !== "any" ? `, kind ${kind}` : ""}${query ? `, matching "${query}"` : ""}: ${models.length} model${models.length === 1 ? "" : "s"}.`,
          models.length === 0
            ? all || query
              ? "Nothing matches: try fewer words, or another kind."
              : "Nothing curated here yet: all: true lists every model."
            : null,
          !all && models.length > 0 ? "all: true lists every model." : null,
          long ? "A list this long leaves out profile / tags / family: model_info(id) has them; kind / query narrow the list." : null,
          `Prices = what the owner's key is billed (from_usd = the cheapest tier${tiers ? "; tiers = every tier and the inputs that select it" : "; tiers: true or model_info lists every tier"}). ` +
            "model_info(id) has the inputs; run_model runs one (dry_run: true prices your exact inputs, free).",
        ].filter(Boolean);
        if (others.length) notes.push(`+ ${others.length} of the other providers' (provider "any"): the language models and the GPU workers, after the media models.`);
        return {
          models: [...models.map((e) => entryView(e, { tiers, long })), ...others.map((e) => (e.kind === "llm" ? llmEntryView(e) : gpuEntryView(e)))],
          count: models.length + others.length,
          curated: !all,
          prices_as_of: await d.snapshotSyncedAt(),
          note: notes.join(" "),
        };
      }),
  );

  server.registerTool(
    "model_info",
    {
      title: "Model info",
      description:
        "Everything needed to run one model: inputs (each {name, kind, required, default, options, min / max / step, accept = the kind of file an " +
        "upload slot takes, minItems / maxItems, itemObject, description} — send them by name in run_model's inputs), example_inputs (a working set " +
        "to start from; file slots show where YOUR file goes), the readme, the price with EVERY tier (always) and the input values that select it, " +
        "estimate_rule (how the cost is worked out), billing_note (the pricing page's own words on what is billed, when it has them), " +
        `refused_billed (whether a run the content filter refused is billed — "${REFUSED_BILLED_UNKNOWN}" when nobody knows yet) and ` +
        "how_to_send_files. Free, reads only. Then run_model — dry_run: true first prices your exact inputs, free.",
      inputSchema: MODEL_SHAPES.model_info,
      annotations: { readOnlyHint: true },
    },
    async (args) =>
      answer("model_info", async () => {
        // PV1: a language model ("llm:<id>", or its bare id when no media model has it) or a GPU worker ("worker:<id>")
        const got = await readAnyModel(d, args.model);
        const other = "other" in got ? got.other : null;
        if (other?.kind === "llm") {
          const fields = await d.llmFields(other.modelId);
          return {
            ...llmEntryView(other),
            inputs: fields.map(fieldView),
            run_with: { tool: "run_workflow", definition: llmDefinition(other, fields) },
            how:
              'run_workflow { definition: run_with.definition, inputs: { user: "…", images: [your files] … } } — one call on the owner\'s own key; ' +
              "get_run shows the answer (outputs.text, and outputs.json with a response_format). Only the inputs listed here; user is required.",
            how_to_send_files: HOW_TO_SEND_FILES,
          };
        }
        if (other?.kind === "gpu") return { ...gpuEntryView(other), how: "generate_image runs it (the face swap on the owner's own GPU), or a workflow's gpu step." };
        if (!("media" in got)) throw new McpRefusal(`No model "${args.model}".`);
        const m = got.media;
        let readme: string | null = null;
        try {
          readme = readmeView(await d.getModelReadme(m.id));
        } catch {
          readme = null; // the readme is a convenience: the inputs still answer
        }
        return {
          id: agentModelId(m.id),
          name: noProvider(m.name) || agentModelId(m.id),
          kind: m.kind,
          task: m.task,
          endpoint: m.endpoint,
          price: priceView(m.price),
          inputs: m.fields.filter((f) => !f.hidden).map(fieldView),
          example_inputs: exampleView(m),
          readme,
          estimate_rule: estimateRule(m.price),
          // QP1 (2026-10-21): where the exact figure comes from
          quote: QUOTE_INFO,
          // E3 (docs/HAIRLINE_2026-10.md §5.5 (12)): what is billed, in the pricing page's words, and whether a run the
          // content filter refused is billed — only what is known, else the plain "unknown — check the ledger"
          ...(m.price.explanation?.length ? { billing_note: noProvider(m.price.explanation.join(" ")) } : {}),
          refused_billed: refusedBilled(m),
          how_to_send_files: HOW_TO_SEND_FILES,
          ...(m.unsupported ? { unsupported: `${noProvider(m.unsupported)} — listed, but run_model cannot run it.` } : {}),
        };
      }),
  );

  server.registerTool(
    "run_model",
    {
      title: "Run a model",
      description:
        "Run one model from list_models — video, image, audio or a tool — on the owner's own key. Paid: what its price tiers say for your inputs " +
        "(model_info shows them; dry_run: true answers the exact estimate, free). The server checks every input first (every problem is listed, " +
        "nothing sent), then the duplicate check, the daily budget and the jobs-in-flight limit; then it stores any data: files on our storage and " +
        "submits. Files: your own files on our storage (presign_upload → public_url, an output_url of an earlier job, a copy_trending_media url) or " +
        "a data: URI ≤ 3 MB in all. Answers at once with the job's id; the model works for seconds to minutes: reconcile + get_job(id), or " +
        "wait_for_job(id). When done, output_urls holds every output (videos, pictures, audio) on our storage; list_jobs {mode: \"model\"} lists the runs.",
      inputSchema: MODEL_SHAPES.run_model,
      annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async (args) =>
      paid("run_model", async () => {
        const started = d.now();
        // ── 1. reads only ──
        // PV1: a language model / a GPU worker is not run here — words pointing at run_workflow / generate_image
        const got = await readAnyModel(d, args.model);
        if ("other" in got) throw new McpRefusal(runModelElsewhere(got.other));
        const m = got.media;
        const name = noProvider(m.name) || agentModelId(m.id);
        if (m.unsupported) {
          throw new McpRefusal(`Not sent: ${name} cannot be run here (${noProvider(m.unsupported)}). list_models has others.`);
        }
        const checked = await d.validateInputs(m, args.inputs as Obj, { userId: ctx.userId, ownerIds: ownerSetOf(ctx) });
        if (!checked.ok) {
          throw new McpRefusal(`Not sent — fix these:\n- ${checked.errors.map(errorWords).join("\n- ")}\n(model_info lists ${name}'s inputs.)`);
        }
        const characterId = args.character_id ? await requireCharacter(ctx, args.character_id) : null;
        const inputSeconds = await d.measureInputSeconds(m, checked.body);
        const listed = await d.estimateUsd(m, checked.body, inputSeconds === undefined ? undefined : { inputSeconds });
        // QP1: the quote on the owner's key (the dry run's answer, the cap check below); the list's tier when none
        const estimate = await d.quote(ctx.admin, ctx.userId, { model: m, body: checked.body, base: listed, ...(inputSeconds !== undefined ? { inputSeconds } : {}) });
        if (args.dry_run) {
          const key = await d.keyOnFile(ctx.admin, ctx.userId);
          return {
            dry_run: true,
            model: agentModelId(m.id),
            name,
            body: echoInputs(checked.body),
            would_upload: runUploads(m, checked.body).map((u) => shortData(u.value)),
            ...(inputSeconds !== undefined ? { input_seconds: inputSeconds } : {}),
            estimate: estimateView(estimate),
            key,
            ready: key !== null,
            note: key ? "Nothing was sent." : `Nothing was sent. ${NO_KEY_WORDS}`,
          };
        }
        const key = await d.activeKey(ctx.admin, ctx.userId);
        if (!key) throw new McpRefusal(NO_KEY_WORDS);
        let id = d.freshId();
        if (!args.allow_repeat) {
          const ids = claimIds(["model", ctx.userId, m.id, sha256(JSON.stringify(checked.body))], started);
          const decided = claimDecision(await readClaim(ctx, ids), ids, d.freshId);
          if ("skip" in decided) return skipped(decided.skip, name);
          id = decided.id;
        }

        // ── 2. the guard ──
        await ctx.guard.assertSlot();
        await ctx.guard.assertCanSpend(estimate.usd, "model run");

        // ── 3. the core: the row is the first write ──
        const run = await d.startModelRun(ctx.admin, ctx.userId, {
          model: m.id,
          inputs: args.inputs as Obj,
          ownerIds: ownerSetOf(ctx),
          note: args.note ?? null,
          characterId,
          id,
          deadlineMs: ctx.deadlineMs ?? started + DEFAULT_BUDGET_MS,
          // the note also as params.note (2026-10-06, docs/MCP.md "Sent + notes"): the one key every row's Why reads
          extraParams: { ...ctx.guard.stamp(), ...noteParams(args.note) },
          // TM1: the token's person → generations.started_by (team.ts actorOf — null before phase-by: not written)
          ...(actorOf(ctx) ? { startedBy: actorOf(ctx) } : {}),
        });
        if (!run.ok) {
          if (run.status === 409 && !args.allow_repeat) return skipped({ id }, name);
          throw coreRefusal(run);
        }
        const hidden = new Set(m.fields.filter((f) => f.hidden).map((f) => f.name));
        return {
          id: run.generationId,
          generation_id: run.generationId,
          job_ref: agentJobRef(run.jobRef),
          model: agentModelId(m.id),
          name,
          estimate: estimateView(run.estimate ?? estimate),
          inputs: echoInputs(Object.fromEntries(Object.entries(checked.body).filter(([k]) => !hidden.has(k) && k !== "model"))),
          ...(args.note ? { note: args.note } : {}),
          key: { name: key.name, last4: key.last4 },
          next: RUN_NEXT,
        };
      }),
  );
}
