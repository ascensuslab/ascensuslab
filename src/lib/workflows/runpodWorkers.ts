// Workflows — the RunPod worker catalog, its code half (docs/WORKFLOWS.md §4 NN, 2026-10-07 — Daniel: "Qwen is special,
// it has to be on RunPod … any future model that gets put into RunPod needs to work like that"). runpod.json lists the
// workers: id, title (PK1, 2026-10-30: no `endpointEnv` — the endpoint id is the USER's, kept with their RunPod key in
// provider_keys.extra.endpoints[<worker id>]; docs/PROVIDER_KEYS.md), its inputs as
// the models layer's FieldSpecs (+ the runner's widget hint), its outputs, its limits and its builder's key. This file
// maps a builder key to the code that turns the worker's values into what the worker runs, and reads a settled row
// back into the worker's outputs. A future worker = a JSON entry + a builder here (its endpoint id = one more field on the
// RunPod key, no migration).
//   qwen21-bfs → buildSwapGraph (src/lib/swapGraph.ts): the values are startSwapJob's PROMPT path with the
//     pictures given as URLs (no character read) — the same refusals in the same words (the prompt, the batch, the
//     pictures on our storage, the graph's ranges), the same graph bytes (`npm run workflows:nodes-golden` holds it
//     to swap-golden's a/b), and the row's own params in startSwapJob's `params.swap` shape, so settleSwapGeneration,
//     History, Costs and Reuse read a workflow's swap exactly as the bar's. AR1 (2026-10-24): the face is required, the
//     body / expressions go when given (the numbers close up), ≤ 10 pictures in all. EX1 (2026-10-25): AR1's solo /
//     full inputs are gone (her sheets are extras now: they come in `extras`).
// SERVER ONLY (a random seed from node:crypto); everything else here is pure.

import { randomInt } from "node:crypto";
import { isOwnStorageUrl } from "@/lib/media";
import { estSwapUsd } from "@/lib/pricing";
import { MAX_SWAP_PROMPT_CHARS } from "@/lib/swapStart";
import { SWAP_DEFAULTS, SWAP_LIMITS, SWAP_NO_FACE, SwapGraphError, buildSwapGraph, swapBatchRefusal } from "@/lib/swapGraph";
import { KREA2_DEFAULTS, Krea2GraphError, buildKrea2Graph, estKrea2Usd } from "@/lib/krea2/graph";
import { checkKrea2Loras } from "@/lib/krea2/loras";
import { MAX_SWAP_EXTRAS } from "@/lib/swapSlots";
import type { NodeInput, NodeOutput, SettledRow } from "@/lib/workflows/types";
import { GPU_DEFAULT_WORKER } from "@/lib/workflows/runpodWorkerList";
import workersJson from "./runpod.json";

type Obj = Record<string, unknown>;

/** swapSettle's limit for a swap row in flight (its TIMEOUT_MS, not exported — NOTES §Glue; the golden reads the
 *  source and holds the two equal): a cold worker pulls the 40 GB image (~20 min) + ≤ 900 s of run. The swap steps'
 *  timeoutS (core.swap, and a swap worker's runpod.json entry) is this, so the tick never fails a row that may finish. */
export { TIMEOUT_MS as SWAP_SETTLE_TIMEOUT_MS } from "@/lib/swapSettle";
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

export type RunpodRange = { min: number; max: number };
/** One entry of runpod.json. */
export type RunpodWorker = {
  id: string;
  title: string;
  description?: string;
  /** a key of RUNPOD_BUILDERS */
  builder: string;
  /** generations.model and .mode of the row it makes */
  model: string;
  mode: string;
  /** the row's R2 folder under the character's (characters/{user}/{character}/<folder>/{id}) */
  folder: string;
  /** the worker's settle limit in seconds (the qwen21-bfs entry: SWAP_SETTLE_TIMEOUT_MS / 1000) */
  timeoutS: number;
  /** the ceiling a step may ask for: the settle limit + 600 s, so the row's own settle fails it first (its words) */
  maxTimeoutS: number;
  inputs: NodeInput[];
  outputs: NodeOutput[];
  limits: Record<string, RunpodRange | number>;
};

/** What a builder makes of the worker's values: the input RunPod gets (`workflow`), the seed that runs, the estimate,
 *  and the row's own params (the caller adds its `extraParams` first and `creditCost: 0` last). */
export type RunpodBuilt = {
  workflow: Obj;
  /** the finished prompt (the row's `prompt` column) */
  prompt: string;
  seed: number;
  usd: number;
  /** the row's own params for this run, given what the node knows besides the values */
  params: (meta: RunpodMeta) => Obj;
};
/** What the node knows besides the worker's values (kept on the row for Reuse; never sent to the worker). */
export type RunpodMeta = {
  /** the character's name when the run names one (the chip keeps it if the character is deleted) */
  characterName?: string | null;
  /** the asset id each character slot used (Reuse restores these pictures); EX1: + `extras`, her extras' ids */
  refAssets?: Record<string, string | string[]> | null;
  outfitId?: string | null;
  /** the notes the prompt was written from */
  task?: string | null;
  /** what the prompt writer answered (kept as params.promptMeta, not read) */
  promptMeta?: unknown;
};
export type RunpodBuilder = {
  /** the values as the step resolved them → what runs, or the refusal in today's words (a 400). Rolls the seed. */
  build: (values: Obj) => { ok: true; built: RunpodBuilt } | { ok: false; error: string };
  /** free and pure: from the values as written (a reference = unknown → the defaults, marked estimated by the node) */
  estimate: (values: Obj) => number;
  /** a completed row → the worker's outputs */
  outputs: (row: SettledRow) => Obj;
};

// ── qwen21-bfs ─────────────────────────────────────────────────────────────────────────────────────────────────
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const given = (v: unknown): boolean => v !== undefined && v !== null;

/** The swap's graded / raw pictures of a completed row: the worker's own `swapOutputs` (by filename prefix: "output"
 *  graded, "raw" raw), else (a v1 worker, a row settled without them) the first `batch` URLs graded, the rest raw. */
export function swapOutputsOf(row: Pick<SettledRow, "params" | "image_urls">): { graded: string[]; raw: string[]; seed: number | null } {
  const p = isObj(row.params) ? row.params : {};
  const swap = isObj(p.swap) ? p.swap : {};
  const urls = Array.isArray(row.image_urls) ? row.image_urls.filter((u): u is string => typeof u === "string" && !!u) : [];
  const outs = Array.isArray(p.swapOutputs) ? p.swapOutputs.filter(isObj) : [];
  let graded = outs.filter((o) => (o.prefix === "output" || o.prefix === "final") && typeof o.url === "string").map((o) => o.url as string);
  let raw = outs.filter((o) => o.prefix === "raw" && typeof o.url === "string").map((o) => o.url as string);
  if (!graded.length && !raw.length) {
    const batch = Math.max(1, Math.trunc(num(swap.batch) ?? 1));
    graded = urls.slice(0, batch);
    raw = urls.slice(batch);
  }
  return { graded, raw, seed: num(swap.seed) ?? null };
}

const refuse = (error: string) => ({ ok: false as const, error });
/** the character's pictures in <imageN> order after the canvas and the head — AR1: each optional (absent / null / ""
 *  = not sent; the numbers close up — buildSwapGraph), each on our storage when given */
const OPTIONAL_PICTURES = [
  ["body", "The body picture is not in our storage."],
  ["expressions", "The expressions picture is not in our storage."],
] as const;

const qwen21: RunpodBuilder = {
  build(v) {
    // 1. the prompt: the FINISHED text, trimmed (the golden prompt Qwen read had no trailing newline)
    if (typeof v.prompt !== "string" || !v.prompt.trim()) return refuse("The prompt is empty.");
    const prompt = v.prompt.trim();
    if (prompt.length > MAX_SWAP_PROMPT_CHARS) {
      return refuse(`The prompt is ${prompt.length.toLocaleString("en-US")} characters; swap takes at most 20,000 characters.`);
    }
    // 1b. the batch (1–3), before anything else
    const batch = given(v.batch) ? (v.batch as number) : SWAP_DEFAULTS.batch;
    const batchRefusal = swapBatchRefusal(batch);
    if (batchRefusal) return refuse(batchRefusal);
    // 2–4. the pictures, in <imageN> order — every one on our storage (the worker fetches only from there); the face
    // is required (Qwen 2.1's head swap is built on it — AR1), the rest go when given
    if (!isOwnStorageUrl(v.canvas)) return refuse("The canvas picture is not in our storage.");
    if (!given(v.head) || v.head === "") return refuse(SWAP_NO_FACE);
    if (!isOwnStorageUrl(v.head)) return refuse("The face picture is not in our storage.");
    const pic: Partial<Record<(typeof OPTIONAL_PICTURES)[number][0], string>> = {};
    for (const [k, words] of OPTIONAL_PICTURES) {
      if (!given(v[k]) || v[k] === "") continue;
      if (!isOwnStorageUrl(v[k])) return refuse(words);
      pic[k] = v[k] as string;
    }
    const clothing = given(v.clothing) && v.clothing !== "" ? v.clothing : null;
    if (clothing !== null && !isOwnStorageUrl(clothing)) return refuse("The outfit picture is not in our storage.");
    const rawExtras = given(v.extras) ? v.extras : [];
    if (!Array.isArray(rawExtras) || !rawExtras.every((u) => typeof u === "string")) return refuse("The extra pictures must be a list of URLs.");
    const extras = rawExtras as string[];
    if (extras.length > MAX_SWAP_EXTRAS) return refuse(`At most ${MAX_SWAP_EXTRAS} extra pictures.`);
    if (!extras.every((u) => isOwnStorageUrl(u))) return refuse("An extra picture is not in our storage.");
    const total = 2 + Object.keys(pic).length + (clothing ? 1 : 0) + extras.length;
    if (total > SWAP_LIMITS.pictures) return refuse(`At most ${SWAP_LIMITS.pictures} pictures in all, the photo included — ${total} were given.`);
    // 5. the graph (checks seed / batch / steps / LUT strength / megapixels)
    const seedRandom = !given(v.seed);
    const seed = seedRandom ? randomInt(0, 2 ** 32) : (v.seed as number);
    const steps = given(v.steps) ? (v.steps as number) : SWAP_DEFAULTS.steps;
    const lutStrength = given(v.lutStrength) ? (v.lutStrength as number) : SWAP_DEFAULTS.lutStrength;
    const megapixels = given(v.megapixels) ? (v.megapixels as number) : undefined; // absent = the template's
    const canvasUrl = v.canvas as string;
    const head = v.head as string;
    let workflow: Obj;
    try {
      workflow = buildSwapGraph({
        canvasUrl,
        headUrl: head,
        bodyUrl: pic.body ?? null,
        expressionsUrl: pic.expressions ?? null,
        extraUrls: [...(clothing ? [clothing as string] : []), ...extras],
        extraLabels: [...(clothing ? ["clothing"] : []), ...extras.map(() => "")],
        prompt,
        seed,
        batch,
        steps,
        lutStrength,
        megapixels,
      });
    } catch (e) {
      if (e instanceof SwapGraphError) return refuse(`${e.message.charAt(0).toUpperCase()}${e.message.slice(1)}.`);
      throw e;
    }
    const refs = {
      head,
      ...(pic.body ? { body: pic.body } : {}),
      ...(pic.expressions ? { expressions: pic.expressions } : {}),
      ...(clothing ? { clothing: clothing as string } : {}),
      ...(extras.length ? { extras: [...extras] } : {}),
    };
    return {
      ok: true,
      built: {
        workflow,
        prompt,
        seed,
        usd: estSwapUsd(steps, batch),
        // startSwapJob's params.swap, key for key and in its order; promptMeta beside it (the prompt path)
        params: (meta) => ({
          swap: {
            canvasUrl,
            refs,
            ...(meta.refAssets ? { refAssets: { ...meta.refAssets } } : {}),
            seed,
            ...(seedRandom ? { seedRandom: true } : {}),
            batch,
            steps,
            lutStrength,
            ...(megapixels !== undefined ? { megapixels } : {}),
            ...(meta.outfitId ? { outfitId: meta.outfitId } : {}),
            ...(typeof meta.task === "string" ? { task: meta.task } : {}),
            ...(meta.characterName ? { characterName: meta.characterName } : {}),
          },
          ...(meta.promptMeta !== undefined && meta.promptMeta !== null ? { promptMeta: meta.promptMeta } : {}),
        }),
      },
    };
  },
  estimate(v) {
    const steps = num(v.steps) ?? SWAP_DEFAULTS.steps;
    const batch = num(v.batch) ?? SWAP_DEFAULTS.batch;
    return Math.round(estSwapUsd(steps, batch) * 1e6) / 1e6;
  },
  outputs(row) {
    const o = swapOutputsOf(row);
    return { graded: o.graded, raw: o.raw, image: o.graded[0] ?? null, seed: o.seed };
  },
};

const krea2Builder: RunpodBuilder = {
  build(v) {
    if (typeof v.prompt !== "string" || !v.prompt.trim()) return refuse("The prompt is empty.");
    const prompt = v.prompt.trim();
    if (prompt.length > MAX_SWAP_PROMPT_CHARS) {
      return refuse(`The prompt is ${prompt.length.toLocaleString("en-US")} characters; Krea 2 takes at most 20,000 characters.`);
    }
    if (!isOwnStorageUrl(v.photo)) return refuse("The input photo is not in our storage.");
    const photoUrl = v.photo as string;
    const rawLoras = given(v.loras) ? v.loras : [];
    const lorasCheck = checkKrea2Loras(rawLoras);
    if (!lorasCheck.ok) return refuse(lorasCheck.error);
    const seedRandom = !given(v.seed);
    const seed = seedRandom ? randomInt(1, 2 ** 31 - 1) : (v.seed as number);
    const denoise = given(v.denoise) ? (v.denoise as number) : KREA2_DEFAULTS.denoise;
    const steps = given(v.steps) ? (v.steps as number) : KREA2_DEFAULTS.steps;
    const cfg = given(v.cfg) ? (v.cfg as number) : KREA2_DEFAULTS.cfg;
    const megapixels = given(v.megapixels) ? (v.megapixels as number) : KREA2_DEFAULTS.megapixels;
    const negativePrompt = typeof v.negativePrompt === "string" && v.negativePrompt.trim() ? v.negativePrompt.trim() : undefined;

    let workflow: Obj;
    try {
      workflow = buildKrea2Graph({
        photoUrl,
        prompt,
        negativePrompt,
        loras: lorasCheck.loras,
        seed,
        grainSeed: seed,
        denoise,
        steps,
        cfg,
        megapixels,
      });
    } catch (e) {
      if (e instanceof Krea2GraphError) return refuse(`${e.message.charAt(0).toUpperCase()}${e.message.slice(1)}.`);
      throw e;
    }

    return {
      ok: true,
      built: {
        workflow,
        prompt,
        seed,
        usd: estKrea2Usd(steps),
        params: (meta) => ({
          // params.swap keeps RunPod webhook, /api/swap/status progress polling, and reconcile working identically
          swap: {
            canvasUrl: photoUrl,
            seed,
            ...(seedRandom ? { seedRandom: true } : {}),
            batch: 1,
            steps,
            denoise,
            cfg,
            megapixels,
            loras: lorasCheck.loras,
            ...(meta.characterName ? { characterName: meta.characterName } : {}),
          },
          krea2: {
            photoUrl,
            seed,
            steps,
            denoise,
            cfg,
            megapixels,
            loras: lorasCheck.loras,
          },
          ...(meta.promptMeta !== undefined && meta.promptMeta !== null ? { promptMeta: meta.promptMeta } : {}),
        }),
      },
    };
  },
  estimate(v) {
    return estKrea2Usd(num(v.steps) ?? KREA2_DEFAULTS.steps);
  },
  outputs(row) {
    const o = swapOutputsOf(row);
    return { graded: o.graded, raw: o.raw, image: o.graded[0] ?? null, seed: o.seed };
  },
};

/** builder key → the code (runpod.json's `builder`) */
export const RUNPOD_BUILDERS: Readonly<Record<string, RunpodBuilder>> = Object.freeze({ "qwen21-bfs": qwen21, krea2: krea2Builder });

/** runpod.json, typed */
export const RUNPOD_WORKERS: Readonly<Record<string, RunpodWorker>> = Object.freeze(workersJson as unknown as Record<string, RunpodWorker>);
export const RUNPOD_WORKER_IDS: readonly string[] = Object.keys(RUNPOD_WORKERS);
/** the gpu node's worker when a step names none (runpodWorkerList.ts GPU_DEFAULT_WORKER — the run route's pre-check reads
 *  the same constant) */
export const DEFAULT_RUNPOD_WORKER = GPU_DEFAULT_WORKER;

export const getRunpodWorker = (id: unknown): RunpodWorker | null =>
  typeof id === "string" && Object.prototype.hasOwnProperty.call(RUNPOD_WORKERS, id) ? RUNPOD_WORKERS[id] : null;
export const getRunpodBuilder = (w: Pick<RunpodWorker, "builder">): RunpodBuilder | null =>
  Object.prototype.hasOwnProperty.call(RUNPOD_BUILDERS, w.builder) ? RUNPOD_BUILDERS[w.builder] : null;
