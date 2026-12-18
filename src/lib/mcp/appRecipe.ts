// AO3 (2026-12-18 — the owner: "i think we should not have custom engines in the mcp we should have the custom engine
// RECEPE visible so we can reproduce it but in the end we should know mostly the final generational model prompt and
// inputs, the model that is being used and ofc the original video"). The connector does not RUN the Studio's custom
// engines (Motion control, Pose control, …); it shows each one's RECIPE so Claude can make the same thing with plain
// models (run) or outside the app (add_generation):
//   recipeOf   the engine's steps in order, each with who does it: "run" (a catalog model — the connector's run makes it),
//              "you" (an LLM step: Claude writes or reads it itself; the app's own words are in a run's steps), "app" (the
//              app's own code or worker: free, not a connector tool — reuse its output file from an earlier run),
//              "characters" (her pictures)
//   madeOf     what the FINAL model call of a run was given: the model, the prompt and the settings as sent
//              (generations.params.run.sent — the request as it went to the provider), the files by field from the run's
//              own inputs (params.run.inputs: our storage's copies, in the same order — sent holds the provider's)
//   lastRunOf  the account's latest finished run of the engine: its original (runFromOf — the reel or the picture it
//              was made from) and its final calls
//   stepsOf    get_run's detail: every step's exact inputs and outputs as the run kept them (workflow_steps — the LLM
//              steps' system / user prompts and answers, the media steps' files), long texts cut
// Pure but lastRunOf (one read of workflow_runs + one of generations, scoped to the account). SERVER ONLY.

import { getCatalogEntry } from "@/lib/models/catalog";
import { readRunParams } from "@/lib/models/types";
import { runFromOf } from "@/lib/feedRunRows";
import type { StepView, WorkflowDefinition } from "@/lib/workflows/types";
import type { McpCtx } from "@/lib/mcp/types";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const isUrl = (v: unknown): v is string => typeof v === "string" && /^https:\/\//.test(v) && v.length <= 2048;

// ── the recipe ───────────────────────────────────────────────────────────────────────────────────────────────────
export type RecipeStep = {
  step: string;
  title: string;
  kind: string;
  by: "run" | "you" | "app" | "characters";
  model?: string;
  /** the model is picked per run: the input that names it, and its choices */
  model_from?: { input: string; options?: string[] };
  when?: string;
  for_each?: string;
  does: string;
};

const APP_ONLY: Readonly<Record<string, string>> = {
  media: "the app's own media step on its worker (cut, fit, draw marks, frames): free, not a connector tool. Reuse its output file from a run (get_run detail).",
  script: "the app's own code: builds the prompt and the file lists from the steps before. Free. Its output (the prompt, the files) is in get_run detail.",
  depth: "Depth Anything V3 video depth on the app's worker: not a connector tool. Reuse the depth map from a run (get_run detail), or send the reel itself.",
  gpu: "a self-hosted GPU worker (RunPod): only the app runs it.",
  voice: "the dub (ElevenLabs): only the app runs it.",
  lipsync: "the lip-sync: only the app runs it.",
};
const refText = (v: unknown): string | undefined => (typeof v === "string" ? v : typeof v === "boolean" ? String(v) : undefined);

/** the engine's steps in order, each with who does it when Claude makes the same thing */
export function recipeOf(def: WorkflowDefinition): RecipeStep[] {
  return def.steps.map((s) => {
    const w = isObj(s.with) ? s.with : {};
    const base = {
      step: s.key,
      title: s.title ?? s.key,
      kind: s.kind,
      ...(s.when !== undefined ? { when: refText(s.when) } : {}),
      ...(s.map ? { for_each: s.map } : {}),
    };
    const model = typeof w.model === "string" ? w.model : null;
    if (s.kind === "model" && model) {
      const ref = /^\$inputs\.([\w-]{1,40})$/.exec(model);
      if (ref) {
        const input = def.inputs.find((i) => i.key === ref[1]) as Obj | undefined;
        const options = Array.isArray(input?.options) ? (input.options as unknown[]).map((o) => (isObj(o) ? String(o.value ?? "") : String(o))).filter(Boolean) : undefined;
        return { ...base, by: "run", model_from: { input: ref[1], ...(options?.length ? { options } : {}) }, does: "a catalog model, picked per run: the connector's run makes it (the last run shows which and what it was sent)." };
      }
      const inCatalog = !!getCatalogEntry(model);
      return { ...base, by: inCatalog ? "run" : "app", model, does: inCatalog ? "a catalog model: the connector's run makes it with this id." : "a model only the app calls." };
    }
    if (s.kind === "llm") return { ...base, by: "you", ...(model ? { model } : {}), does: "an LLM step (the app calls it on OpenRouter): write or read it yourself. The app's exact system and user prompt and its answer are in get_run detail." };
    if (s.kind === "character") return { ...base, by: "characters", does: "her pictures: the characters tool gives every one with its slot." };
    return { ...base, by: "app", does: APP_ONLY[s.kind] ?? "the app's own step: not a connector tool." };
  });
}

// ── what a final model call was given ────────────────────────────────────────────────────────────────────────────
export type Made = {
  generation_id?: string;
  model: string;
  name: string;
  prompt: string | null;
  /** the files the model got, by the request's field (reference_images, reference_videos, image, …) */
  files: Record<string, string[]>;
  settings: Record<string, string | number | boolean>;
  outputs?: string[];
};
const PROMPT_MAX = 20_000;
/** the files of a request value: a URL, a list of URLs, or a list of { url | image | video } objects */
function urlsOf(v: unknown): string[] | null {
  if (isUrl(v)) return [v];
  if (!Array.isArray(v) || !v.length) return null;
  const out = v.flatMap((x) => (isUrl(x) ? [x] : isObj(x) ? Object.values(x).filter(isUrl) : []));
  return out.length ? out.slice(0, 20) : null;
}
/** a generations row's params → what its model was sent (the request as it went), or null (not a model call) */
export function madeOf(params: unknown, extra?: { id?: string; outputs?: unknown }): Made | null {
  const r = readRunParams(params);
  if (!r) return null;
  // the request as it went (sent) holds the provider's own copies of the files (atlas-img…, which run does not take):
  // the files come from the run's inputs (ours, in the same order), the prompt and the settings from what was sent
  const sent: Obj = r.sent ?? r.inputs;
  const filesOf = (o: Obj): Record<string, string[]> => {
    const out: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(o).slice(0, 80)) {
      const urls = k === "prompt" ? null : urlsOf(v);
      if (urls) out[k] = urls;
    }
    return out;
  };
  const own = filesOf(r.inputs);
  const files = Object.keys(own).length ? own : filesOf(sent);
  const settings: Record<string, string | number | boolean> = {};
  const words = typeof sent.prompt === "string" ? sent.prompt : typeof r.inputs.prompt === "string" ? r.inputs.prompt : null;
  const prompt = words === null ? null : words.length > PROMPT_MAX ? `${words.slice(0, PROMPT_MAX)}… (+${words.length - PROMPT_MAX} chars)` : words;
  for (const [k, v] of Object.entries(sent).slice(0, 80)) {
    if (k === "model" || k === "prompt" || urlsOf(v)) continue;
    if (typeof v === "string" ? !/^data:/.test(v) && v.length <= 400 : typeof v === "number" || typeof v === "boolean") settings[k] = v as string | number | boolean;
  }
  const outputs = Array.isArray(extra?.outputs) ? (extra.outputs as unknown[]).filter(isUrl) : [];
  return {
    ...(extra?.id ? { generation_id: extra.id } : {}),
    model: r.model,
    name: r.name,
    prompt,
    files,
    settings,
    ...(outputs.length ? { outputs } : {}),
  };
}

// ── the engine's last run on the account ─────────────────────────────────────────────────────────────────────────
export type LastRun = { run_id: string; at: string; original: string | null; made: Made[] };
const MADE_MAX = 4;
/** a run's slug as workflow_runs keeps it: the definition's slug, a built-in's "builtin:<slug>" */
const slugsOf = (def: WorkflowDefinition): string[] => (def.slug ? [def.slug, `builtin:${def.slug}`] : []);

/** a run's final model calls (FG1: params.workflow.final; a run without the mark → every model row) */
export async function finalsOf(ctx: McpCtx, runIds: readonly string[]): Promise<Made[]> {
  const { data, error } = await ctx.admin
    .from("generations")
    .select("id, image_urls, created_at, run:params->run, final:params->workflow->final")
    .eq("user_id", ctx.userId)
    .in("run_id", [...runIds])
    .order("created_at", { ascending: true })
    .limit(200);
  if (error) return [];
  const rows = (data ?? []) as { id: string; image_urls: unknown; run: unknown; final?: unknown }[];
  const finals = rows.some((r) => r.final === true) ? rows.filter((r) => r.final === true) : rows;
  // a split N > 1 run (SP1) keeps one request on every picture's row: one entry for the request, every picture under it
  const seen = new Map<string, Made>();
  for (const r of finals) {
    const m = madeOf({ run: r.run }, { id: r.id, outputs: r.image_urls });
    if (!m) continue;
    const key = JSON.stringify([m.model, m.prompt, m.files, m.settings]);
    const had = seen.get(key);
    if (had) had.outputs = [...(had.outputs ?? []), ...(m.outputs ?? [])];
    else seen.set(key, m);
  }
  return [...seen.values()].slice(0, MADE_MAX);
}

export async function lastRunOf(ctx: McpCtx, def: WorkflowDefinition): Promise<LastRun | null> {
  const slugs = slugsOf(def);
  if (!slugs.length) return null;
  const { data, error } = await ctx.admin
    .from("workflow_runs")
    .select("id, created_at, inputs")
    .eq("user_id", ctx.userId)
    .in("workflow_slug", slugs)
    .is("parent_run_id", null)
    .eq("status", "done")
    .order("created_at", { ascending: false })
    .limit(1);
  const run = !error ? ((data ?? [])[0] as { id: string; created_at: string; inputs: unknown } | undefined) : undefined;
  if (!run) return null;
  return { run_id: run.id, at: run.created_at, original: runFromOf(isObj(run.inputs) ? run.inputs : {}), made: await finalsOf(ctx, [run.id]) };
}

// ── get_run's detail: every step as the run kept it ──────────────────────────────────────────────────────────────
const TEXT_MAX = 12_000;
const DETAIL_MAX = 90_000;
/** a step value for the agent: long texts cut, data: URIs left out (a picture sent inline), depth kept small */
function slim(v: unknown, depth = 0): unknown {
  if (typeof v === "string") {
    if (/^data:/.test(v)) return `(an inline file, ${v.length} chars, left out)`;
    return v.length > TEXT_MAX ? `${v.slice(0, TEXT_MAX)}… (+${v.length - TEXT_MAX} chars)` : v;
  }
  if (Array.isArray(v)) return depth > 6 ? `(${v.length} items)` : v.slice(0, 40).map((x) => slim(x, depth + 1));
  if (isObj(v)) return depth > 6 ? "(…)" : Object.fromEntries(Object.entries(v).slice(0, 60).map(([k, x]) => [k, slim(x, depth + 1)]));
  return v;
}
/** the run's steps with what went in and what came out (only those named, when `only` is given); skipped steps
 *  are left out, and the whole stays under DETAIL_MAX characters (the rest is named, not shown) */
export function stepsOf(steps: readonly StepView[], only?: readonly string[]): { steps: Obj[]; left_out?: string[] } {
  const out: Obj[] = [];
  const left: string[] = [];
  let size = 0;
  for (const s of steps) {
    if (only?.length ? !only.includes(s.key) : s.status === "skipped" || s.status === "pending") continue;
    const one = {
      step: s.key,
      title: s.title,
      kind: s.kind,
      status: s.status,
      ...(s.mapIndex !== null ? { item: s.mapIndex } : {}),
      ...(s.usd ? { usd: s.usd } : {}),
      ...(s.error ? { error: s.error } : {}),
      inputs: slim(s.inputs ?? null),
      outputs: slim(s.outputs ?? null),
    };
    const n = JSON.stringify(one).length;
    if (size + n > DETAIL_MAX) {
      left.push(s.mapIndex !== null ? `${s.key}[${s.mapIndex}]` : s.key);
      continue;
    }
    size += n;
    out.push(one);
  }
  return { steps: out, ...(left.length ? { left_out: left } : {}) };
}
