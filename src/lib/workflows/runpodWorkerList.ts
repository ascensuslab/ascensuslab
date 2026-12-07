// The RunPod workers by id and title (runpod.json), and the one a single endpoint id belongs to — PURE and client-safe
// (PK1, 2026-10-30 — docs/PROVIDER_KEYS.md): a RunPod key carries the account's endpoint id per worker
// (provider_keys.extra.endpoints), so the key form, the store's check and the MCP's add_key name the workers from here.
// runpodWorkers.ts (server) holds the builders; this file only the list.

import workersJson from "./runpod.json";

export type RunpodWorkerRef = { id: string; title: string };

/** Every worker of runpod.json, in its order. */
export const RUNPOD_WORKERS: readonly RunpodWorkerRef[] = Object.values(workersJson as Record<string, { id: string; title: string }>).map((w) => ({
  id: w.id,
  title: w.title,
}));

/** The worker a `gpu` step runs on when it names none — THE one constant: the gpu node (runpodWorkers.ts
 *  DEFAULT_RUNPOD_WORKER) and the run route's key pre-check (providers.ts gpuWorkersOfRun) both read it, so the order of
 *  runpod.json never changes which worker a step without one runs on. */
export const GPU_DEFAULT_WORKER = "qwen21-bfs";

/** The worker a lone endpoint id is for (add_key's `endpoint`): the first — runpod.json holds one today. */
export const DEFAULT_RUNPOD_WORKER: string = RUNPOD_WORKERS[0]?.id ?? "qwen21-bfs";

/** The worker ids. */
export const RUNPOD_WORKER_IDS: readonly string[] = RUNPOD_WORKERS.map((w) => w.id);
