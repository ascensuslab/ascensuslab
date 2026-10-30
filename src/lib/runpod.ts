// RunPod serverless transport for swap (Qwen 2.1 BFS, docs/SWAP_QWEN21.md) — revived from the
// image pipeline's src/lib/runpod.ts (tag image-pipeline-final) WITHOUT compute pools. SERVER ONLY.
// PK1 (2026-10-30 — docs/PROVIDER_KEYS.md): no app account any more — every call runs on the ACTING USER's own RunPod
// key and their endpoint for the worker (providerKeyStore.getRunpodAuth: the key + extra.endpoints[worker]), passed in
// explicitly; RUNPOD_API_KEY / RUNPOD_SWAP_ENDPOINT are read nowhere.
//   submitJob   POST /run with { input, webhook? } on auth { key, endpoint } → the jobRef "{endpoint}:{jobId}" (the
//               endpoint rides in the ref, so a status call needs only the key);
//   fetchStatus GET /status/{jobId} → JobStatus (never cached: a stale IN_PROGRESS would keep a
//               finished row in flight);
//   cancelJob   POST /cancel/{jobId}, best-effort (a row given up on stops costing GPU time);
//   mapRunPodStatus  the payload → JobStatus, shared by the polls and the webhook (RunPod POSTs
//               the same shape it serves on /status).
// While a job runs, /status carries the worker's live progress as `output` (IN_PROGRESS): that is
// SwapProgress. Never logs the key, the webhook URL (it carries RUNPOD_WEBHOOK_TOKEN) or a signed URL.

const API_BASE = "https://api.runpod.ai/v2";

/** The worker's live progress payload (qwen21-bfs-worker handler.py ProgressRelay): phase in
 *  execution order "loading" · "encoding" · "extracting LUT" · "sampling" · "decoding" ·
 *  "grading" · "saving" · "done"; stage / step / stage_steps are null outside sampling;
 *  steps_done / steps_total count sampler steps across the three stages; pct 0–100; elapsed =
 *  seconds since ComfyUI queued the graph. Best-effort: a job may finish without any. */
export type SwapProgress = {
  phase: string;
  stage: number | null;
  stages: number | null;
  step: number | null;
  stage_steps: number | null;
  steps_done: number;
  steps_total: number;
  pct: number;
  elapsed: number;
};

/** One image the worker delivered: its save node, the save node's filename_prefix ("output" =
 *  LUT-graded, "raw" = the raw decode) and our R2 URL. */
export type SwapOutput = { node: string; prefix: string; url: string };

export type JobStatus =
  | { status: "queued"; progress?: SwapProgress }
  | { status: "generating"; progress?: SwapProgress }
  /** images = every image, graded first (the worker's order); seconds = ComfyUI time */
  | { status: "done"; images: string[]; outputs: SwapOutput[]; seconds?: number }
  | { status: "error"; error: string };

/** The user's RunPod auth for one worker (providerKeyStore.getRunpodAuth): their key and their endpoint id. */
export type RunpodAuth = { key: string; endpoint: string };

const ENDPOINT_RE = /^[A-Za-z0-9_-]+$/;

/** The webhook RunPod calls when the job ends: /api/webhooks/runpod?token=…&gen=<id>. Built like
 *  atlasWebhookUrl(): the app's public https base is ATLAS_WEBHOOK_BASE_URL (prod
 *  https://www.realstagram.ai — the FINAL host, the apex redirects); unset / not https, or no
 *  RUNPOD_WEBHOOK_TOKEN → undefined → no webhook, the status poll / reconcile / cron settle. */
export function runpodWebhookUrl(generationId: string): string | undefined {
  const base = process.env.ATLAS_WEBHOOK_BASE_URL;
  const token = process.env.RUNPOD_WEBHOOK_TOKEN;
  if (!base || !/^https:\/\//i.test(base) || !token) return undefined;
  return `${base.replace(/\/+$/, "")}/api/webhooks/runpod?token=${encodeURIComponent(token)}&gen=${encodeURIComponent(generationId)}`;
}

/** Save-time check of a user's RunPod key AND its endpoint (PK1, 2026-10-30 — docs/PROVIDER_KEYS.md): GET
 *  /v2/{endpoint}/health with the key — free, no job. A 2xx proves both; 401/403 = the key is refused; 404 = no such
 *  endpoint on the key's account; no answer or another status = it could not be checked (a key we could not test is not
 *  stored). The key is never logged or echoed. */
export async function validateRunpodKey(key: string, endpoint: string): Promise<{ valid: boolean; reason?: string }> {
  if (!/^[A-Za-z0-9_-]+$/.test(endpoint)) return { valid: false, reason: "that doesn't look like an endpoint id" };
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/${endpoint}/health`, {
      headers: { Authorization: `Bearer ${key}` },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return { valid: false, reason: "the key could not be checked (no answer) — try again" };
  }
  if (res.status === 401 || res.status === 403) return { valid: false, reason: "the key was refused" };
  if (res.status === 404) return { valid: false, reason: `the key's account has no endpoint ${endpoint} — check the endpoint id` };
  if (!res.ok) return { valid: false, reason: `the key could not be checked (RunPod answered ${res.status}) — try again` };
  return { valid: true };
}

export type SubmitInput = {
  /** the patched ComfyUI graph (buildSwapGraph) */
  workflow: Record<string, unknown>;
  /** where the worker writes output_<i>.png / raw_<i>.png on R2 */
  r2_prefix: string;
};

/** A RunPod error body, short and on one line (never echoes our request). */
async function bodyText(res: Response): Promise<string> {
  const t = await res.text().catch(() => "");
  return t.replace(/\s+/g, " ").slice(0, 300);
}

/** POST /run on the user's endpoint with their key. Returns the jobRef "{endpoint}:{jobId}". */
export async function submitJob(auth: RunpodAuth, input: SubmitInput, opts: { webhook?: string } = {}): Promise<string> {
  const endpoint = auth.endpoint;
  if (!ENDPOINT_RE.test(endpoint)) throw new Error("RunPod: that is not an endpoint id");
  if (!auth.key) throw new Error("RunPod: no key");
  const res = await fetch(`${API_BASE}/${endpoint}/run`, {
    method: "POST",
    headers: { Authorization: `Bearer ${auth.key}`, "Content-Type": "application/json" },
    // webhook is a top-level field of the /run body (sibling to input), per RunPod's contract
    body: JSON.stringify({ input, ...(opts.webhook ? { webhook: opts.webhook } : {}) }),
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`RunPod /run ${res.status}: ${await bodyText(res)}`);
  const data = (await res.json().catch(() => null)) as { id?: unknown } | null;
  if (typeof data?.id !== "string" || !data.id) throw new Error("RunPod /run returned no job id");
  return `${endpoint}:${data.id}`;
}

/** "{endpoint}:{jobId}" → its parts, or null. */
export function splitJobRef(jobRef: string): { endpoint: string; jobId: string } | null {
  const sep = jobRef.indexOf(":");
  if (sep < 1 || sep === jobRef.length - 1) return null;
  return { endpoint: jobRef.slice(0, sep), jobId: jobRef.slice(sep + 1) };
}

/** GET /status/{jobId} on the job's endpoint (from its ref) with the key it was submitted on, mapped onto JobStatus.
 *  Throws when RunPod cannot answer (network, 5xx, a job id it no longer knows) — the settle path decides how long to
 *  keep asking. */
export async function fetchStatus(key: string, jobRef: string): Promise<JobStatus> {
  const ref = splitJobRef(jobRef);
  if (!ref) return { status: "error", error: `bad jobRef: ${jobRef}` };
  const res = await fetch(`${API_BASE}/${ref.endpoint}/status/${encodeURIComponent(ref.jobId)}`, {
    headers: { Authorization: `Bearer ${key}` },
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`RunPod /status ${res.status}: ${await bodyText(res)}`);
  return mapRunPodStatus(await res.json());
}

/** POST /cancel/{jobId} with the key it was submitted on — best-effort, never throws (true = RunPod accepted it). */
export async function cancelJob(key: string, jobRef: string): Promise<boolean> {
  const ref = splitJobRef(jobRef);
  if (!ref) return false;
  try {
    const res = await fetch(`${API_BASE}/${ref.endpoint}/cancel/${encodeURIComponent(ref.jobId)}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

const numOrNull = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** The worker's progress payload (IN_PROGRESS output), or undefined when it is not one. */
export function readSwapProgress(v: unknown): SwapProgress | undefined {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  if (typeof o.phase !== "string" || !o.phase) return undefined;
  return {
    phase: o.phase.slice(0, 40),
    stage: numOrNull(o.stage),
    stages: numOrNull(o.stages),
    step: numOrNull(o.step),
    stage_steps: numOrNull(o.stage_steps),
    steps_done: numOrNull(o.steps_done) ?? 0,
    steps_total: numOrNull(o.steps_total) ?? 0,
    pct: Math.max(0, Math.min(100, numOrNull(o.pct) ?? 0)),
    elapsed: numOrNull(o.elapsed) ?? 0,
  };
}

/** The worker's `outputs` list (v2); a v1 worker has none → []. */
function readOutputs(v: unknown): SwapOutput[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((o): SwapOutput[] => {
    if (!o || typeof o !== "object") return [];
    const r = o as Record<string, unknown>;
    return typeof r.url === "string" ? [{ node: String(r.node ?? ""), prefix: String(r.prefix ?? ""), url: r.url }] : [];
  });
}

/**
 * RunPod job payload → JobStatus. Shared by /status polling and the webhook receiver.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mapRunPodStatus(data: any): JobStatus {
  switch (data?.status) {
    case "IN_QUEUE":
      return { status: "queued" };
    case "IN_PROGRESS": {
      // the worker's progress_update payload rides as `output` while the job runs
      const progress = readSwapProgress(data.output);
      return progress ? { status: "generating", progress } : { status: "generating" };
    }
    case "COMPLETED": {
      const out = data.output ?? {};
      // the handler reports its own failures as { error } with job status COMPLETED
      if (out.error) {
        // "node_errors" alone is useless in the DB — keep a slice of the detail
        const detail =
          out.error === "node_errors" && out.node_errors
            ? `node_errors: ${JSON.stringify(out.node_errors).slice(0, 300)}`
            : String(out.error);
        return { status: "error", error: detail };
      }
      const images: string[] = Array.isArray(out.images) ? out.images.filter((u: unknown): u is string => typeof u === "string") : [];
      if (images.length === 0) return { status: "error", error: "job completed with no output images" };
      const seconds = numOrNull(out.seconds);
      return { status: "done", images, outputs: readOutputs(out.outputs), ...(seconds !== null ? { seconds } : {}) };
    }
    case "FAILED":
    case "CANCELLED":
    case "TIMED_OUT":
      return { status: "error", error: data.error ? String(data.error).slice(0, 600) : `job ${data.status}` };
    default:
      // unknown / transitional states — still working
      return { status: "generating" };
  }
}
