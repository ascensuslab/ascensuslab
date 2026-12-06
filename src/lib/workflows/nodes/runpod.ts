// Workflows node `gpu` (docs/WORKFLOWS.md §4 NN, 2026-10-07 — Daniel: "Qwen is special, it has to be on RunPod … any
// future model that gets put into RunPod needs to work like that"; the kind is `gpu`, not the host's name — Fable,
// 2026-10-07: the kind sits in every definition and the agent reads it, and we never name a host; this file keeps
// its name, code may) — PAID on the user's OWN RunPod account (PK1, 2026-10-30 — docs/PROVIDER_KEYS.md: their key + their
// endpoint id for the worker; none → 428 with NO_GPU_KEY's words, nothing written): one job on a worker of the catalog (src/lib/workflows/runpod.json — `qwen21-bfs` first), its inputs
// the worker's own (canvas · head · body? · expressions? · clothing? · extras ≤ 5 · prompt · seed · batch 1–3 · steps
// 4–200 · lutStrength · megapixels — the ranges are the swap's), run by runpodStart.ts (startSwapJob's prompt path
// without the character read: the row in the bar's `params.swap` shape, the submit with the webhook, the stamp).
// Besides the worker's values, what the row keeps for Reuse: characterId (absent = the run's character), refAssets,
// outfitId, task, promptMeta (the prompt writer's answer). A future worker = a JSON entry + a builder.
// onSettle: the row completed → the builder's outputs (Qwen: graded, raw, image, seed); failed → its words.
// ADAPTIVE (slice AD, 2026-10-08): `shape(with)` = gpuShapeFor — `worker` + THAT worker's inputs from runpod.json + the
// node's own fields, its outputs. Daniel, 2026-10-08: the GPU node stays Qwen as it is today ("we will add more
// capabilities later") — the shape only reads runpod.json's entry (qwen21-bfs, the default); no generalisation here.

import { estSwapUsd } from "@/lib/pricing";
import { noKeysText } from "@/lib/providers";
import { fmtUsd } from "@/lib/models/validate";
import { startRunpodJob } from "@/lib/workflows/runpodStart";
import {
  DEFAULT_RUNPOD_WORKER, RUNPOD_WORKERS, RUNPOD_WORKER_IDS, getRunpodBuilder, getRunpodWorker, type RunpodWorker,
} from "@/lib/workflows/runpodWorkers";
import {
  isLiteralWrapper,
  type NodeDef, type NodeEstimate, type NodeInput, type NodeOutput, type NodeSettleResult, type NodeShape, type NodeStartResult, type SettledRow,
} from "@/lib/workflows/types";

type Obj = Record<string, unknown>;
const F = (name: string, kind: NodeInput["kind"], label: string, description: string, more: Partial<NodeInput> = {}): NodeInput =>
  ({ name, label, description, kind, required: false, ...more });

const WORKERS: RunpodWorker[] = Object.values(RUNPOD_WORKERS);
/** PK1: the step's words when the account has no RunPod key (with an endpoint id for the worker) — 428 */
export const NO_GPU_KEY = noKeysText(["runpod"]);
/** every worker's inputs, the first spelling of a name kept, each depending on `worker` */
const WORKER_INPUTS: NodeInput[] = (() => {
  const seen = new Set<string>();
  const out: NodeInput[] = [];
  for (const w of WORKERS) for (const f of w.inputs) {
    if (seen.has(f.name)) continue;
    seen.add(f.name);
    // Base GPU_INPUTS is the fallback when `worker` is dynamic; only fields required by EVERY worker stay required here.
    const requiredByAll = !!f.required && WORKERS.every((other) => other.inputs.some((x) => x.name === f.name && x.required));
    out.push({ ...f, required: requiredByAll, dependsOn: ["worker"] });
  }
  return out;
})();
const WORKER_OUTPUTS: NodeOutput[] = (() => {
  const seen = new Set<string>();
  return WORKERS.flatMap((w) => w.outputs.filter((o) => (seen.has(o.key) ? false : (seen.add(o.key), true))));
})();

/** the worker's values from the step's fields (its own input names; a null = not given) */
export function workerValues(worker: RunpodWorker, w: Obj): Obj {
  const out: Obj = {};
  for (const f of worker.inputs) if (w[f.name] !== undefined && w[f.name] !== null) out[f.name] = w[f.name];
  return out;
}
const workerOf = (w: Obj): RunpodWorker | null => getRunpodWorker(w.worker === undefined || w.worker === null ? DEFAULT_RUNPOD_WORKER : w.worker);
const isRefText = (v: unknown) => typeof v === "string" && v.startsWith("$");

function estimateRunpod(w: Obj): NodeEstimate {
  const worker = workerOf(w);
  const builder = worker ? getRunpodBuilder(worker) : null;
  if (!worker || !builder) {
    const usd = Math.round(estSwapUsd(80, 1) * 1e6) / 1e6;
    return { usd, estimated: true, text: `≈ ${fmtUsd(usd)} · your key`, paidBy: "key" };
  }
  const values = Object.fromEntries(Object.entries(workerValues(worker, w)).filter(([, v]) => !isRefText(v)));
  const usd = builder.estimate(values);
  return { usd, estimated: true, text: `${worker.title} ≈ ${fmtUsd(usd)} · your key`, paidBy: "key" };
}

function settle(rows: SettledRow[]): NodeSettleResult {
  const row = rows[0];
  if (!row) return { pending: true };
  if (row.status === "failed") return { ok: false, error: row.error ?? "The job failed." };
  if (row.status !== "completed") return { pending: true };
  // the row's worker, by its mode (a row read without one: the first worker's)
  const worker = WORKERS.find((x) => x.mode === row.mode) ?? getRunpodWorker(DEFAULT_RUNPOD_WORKER);
  const builder = worker ? getRunpodBuilder(worker) : null;
  if (!builder) return { ok: false, error: "The job's worker is no longer in the catalog." };
  return { ok: true, outputs: builder.outputs(row) };
}

/** the kind's BASE (types.ts NodeDef.inputs): the selector, every worker's inputs, the node's own fields */
const GPU_INPUTS: NodeInput[] = [
  F("worker", "select", "Worker", "Which worker runs the step.", {
    default: DEFAULT_RUNPOD_WORKER,
    options: RUNPOD_WORKER_IDS.map((id) => ({ value: id, label: RUNPOD_WORKERS[id].title })),
    widget: "select",
  }),
  ...WORKER_INPUTS,
  F("characterId", "text", "Character", "The character the pictures are of (the row's character and folder); empty = the run's.", { nullable: true, widget: "character", advanced: true }),
  F("refAssets", "json", "Picture ids", "{ face?, body?, expressions?, extras? } — the character pictures used, her extras' ids in order (kept for Reuse).", { nullable: true, widget: "refs", advanced: true }),
  F("outfitId", "text", "Outfit", "The wardrobe outfit the clothing came from (kept for Reuse).", { nullable: true, widget: "outfit", advanced: true }),
  F("task", "textarea", "Notes", "The notes the prompt was written from (kept for Reuse).", { nullable: true, maxLength: 2000, widget: "notes", advanced: true }),
  F("promptMeta", "json", "Prompt writer's answer", "What the prompt writer answered ({ geminiOutput, usd, model }), kept with the row.", { nullable: true, advanced: true }),
];

// ── the shape (slice AD) ──────────────────────────────────────────────────────────────────────────────────────
export const GPU_SELECTORS = ["worker"] as const;
/** the node's own fields beside a worker's (kept on the row for Reuse; never sent to the worker) */
const GPU_OWN = ["characterId", "refAssets", "outfitId", "task", "promptMeta"] as const;
const gpuField = (name: string): NodeInput => {
  const f = GPU_INPUTS.find((x) => x.name === name);
  if (!f) throw new Error(`gpu: no field ${name}`);
  return { ...f };
};

/** The gpu node's exact ports (types.ts NodeShape): `worker` (absent = the default, qwen21-bfs) + that worker's inputs
 *  as runpod.json declares them + the node's own fields; its outputs. An unknown worker → the selector only + the
 *  problem. Pure. */
export function gpuShapeFor(w: Record<string, unknown>): NodeShape {
  const raw = isLiteralWrapper(w.worker) ? w.worker.$literal : w.worker;
  const id = raw === undefined || raw === null || raw === "" ? DEFAULT_RUNPOD_WORKER : raw;
  const worker = getRunpodWorker(id);
  if (!worker) {
    return {
      inputs: [gpuField("worker")],
      outputs: [],
      model: null,
      problemAt: "worker",
      problems: [`No GPU worker "${String(id)}" — the workers: ${RUNPOD_WORKER_IDS.join(", ")}.`],
    };
  }
  const inputs: NodeInput[] = [gpuField("worker"), ...worker.inputs.map((f) => ({ ...f })), ...GPU_OWN.map(gpuField)];
  const names = new Set(inputs.map((f) => f.name));
  const refused: Record<string, string> = {};
  for (const k of Object.keys(w)) {
    if (!names.has(k)) refused[k] = `\`${k}\` is not a field of the ${worker.title} worker — its fields: ${worker.inputs.map((f) => f.name).join(", ")}.`;
  }
  return {
    inputs,
    outputs: worker.outputs.map((o) => ({ ...o })),
    model: { id: worker.id, name: worker.title, provider: "runpod" },
    ...(Object.keys(refused).length ? { refused } : {}),
  };
}

export const runpodNode: NodeDef = {
  kind: "gpu",
  title: "GPU worker",
  description: "A self-hosted worker on our own GPU (Qwen 2.1 swap first), run with a finished prompt and the pictures as "
    + "files — the same row, settle and History as the Image bar's swap. App spend.",
  paid: true,
  timeoutS: Math.max(...WORKERS.map((w) => w.timeoutS)),
  maxTimeoutS: Math.max(...WORKERS.map((w) => w.maxTimeoutS)),
  retryable: true,
  inputs: GPU_INPUTS,
  outputs: WORKER_OUTPUTS,
  shape: (w) => gpuShapeFor(w),
  shapeBy: [...GPU_SELECTORS],
  estimate: estimateRunpod,
  start: async (ctx, w): Promise<NodeStartResult> => {
    const worker = workerOf(w);
    if (!worker) return { ok: false, status: 400, error: `No GPU worker "${String(w.worker)}" — the workers: ${RUNPOD_WORKER_IDS.join(", ")}.` };
    try {
      const r = await startRunpodJob(ctx.admin, ctx.userId, {
        id: ctx.generationId(),
        worker: worker.id,
        values: workerValues(worker, w),
        characterId: typeof w.characterId === "string" && w.characterId ? w.characterId : (ctx.characterId ?? null), // null = not given
        refAssets: w.refAssets,
        outfitId: typeof w.outfitId === "string" ? w.outfitId : null,
        task: w.task,
        promptMeta: w.promptMeta,
        extraParams: ctx.extraParams,
      });
      if (r.ok) return { ok: true, generationId: r.generationId };
      // phase-aw (Hairline E3): the token has no job slot free — nothing written; the step waits for one (deferred)
      if (r.status === 429 && !r.generationId) return { ok: false, status: r.status, error: r.error, deferred: true };
      // PK1: no RunPod auth → its words (nothing written); a missing key secret (503) is no transient trouble
      if (r.status === 428) return { ok: false, status: 428, error: NO_GPU_KEY };
      return { ok: false, status: r.status, error: r.error, ...(r.status >= 500 && r.status !== 503 && !r.generationId ? { transient: true } : {}) };
    } catch (e) {
      return { ok: false, status: 500, error: e instanceof Error ? e.message : String(e) };
    }
  },
  onSettle: (rows) => settle(rows),
};
