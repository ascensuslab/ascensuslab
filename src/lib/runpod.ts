// RunPod serverless transport — the boundary the bench's comfyui.ts used to be.
//
// Submit a patched ComfyUI workflow to the model's endpoint via /run, poll /status,
// and read the R2 URLs the handler returns. Job refs are "{endpoint}:{jobId}" so
// status calls know which endpoint to ask without extra state.

const API_BASE = "https://api.runpod.ai/v2";

export type Model = "turbo" | "raw" | "sky";

export type JobStatus =
  | { status: "queued" }
  | { status: "generating" }
  | { status: "done"; images: string[]; seconds?: number }
  | { status: "error"; error: string };

function apiKey(): string {
  const key = process.env.RUNPOD_API_KEY;
  if (!key) throw new Error("RUNPOD_API_KEY is not set");
  return key;
}

function endpointFor(model: Model): string {
  const id =
    model === "raw"
      ? process.env.RUNPOD_RAW_ENDPOINT
      : model === "sky"
        ? process.env.RUNPOD_SKY_ENDPOINT
        : process.env.RUNPOD_TURBO_ENDPOINT;
  if (!id) throw new Error(`RunPod endpoint for "${model}" is not set`);
  return id;
}

export type SubmitInput = {
  // Exactly one of these: a full patched ComfyUI graph (the original
  // contract), the faceswap parameters object (unified krea image builds the
  // graph worker-side, Phase M), or the SKY video params (sky-api endpoint).
  workflow?: unknown;
  faceswap?: Record<string, unknown>;
  sky?: Record<string, unknown>;
  r2_prefix?: string;
  // string = original contract (works on every handler build); string[] = two+
  // distinct LoRAs in one graph (detailer) — needs the list-aware handler
  custom_lora_url?: string | string[];
};

export type SubmitOpts = {
  // RunPod POSTs the job's terminal status here. Top-level field of the /run
  // body (sibling to input) per the RunPod contract — the handler stays
  // webhook-agnostic.
  webhook?: string;
};

/** POST /run on the model's endpoint. Returns a jobRef of "{endpoint}:{jobId}". */
export async function submitJob(
  model: Model,
  input: SubmitInput,
  opts: SubmitOpts = {},
): Promise<string> {
  const endpoint = endpointFor(model);
  const res = await fetch(`${API_BASE}/${endpoint}/run`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ input, ...(opts.webhook ? { webhook: opts.webhook } : {}) }),
  });
  if (!res.ok) {
    throw new Error(`RunPod /run ${res.status}: ${await res.text()}`);
  }
  const data = await res.json();
  if (!data.id) throw new Error(`RunPod /run returned no job id: ${JSON.stringify(data)}`);
  return `${endpoint}:${data.id}`;
}

/** GET /status/{jobId}, mapped onto the app's JobStatus shape. */
export async function fetchStatus(jobRef: string): Promise<JobStatus> {
  const sep = jobRef.indexOf(":");
  if (sep < 1) return { status: "error", error: `bad jobRef: ${jobRef}` };
  const endpoint = jobRef.slice(0, sep);
  const jobId = jobRef.slice(sep + 1);

  const res = await fetch(`${API_BASE}/${endpoint}/status/${jobId}`, {
    headers: { Authorization: `Bearer ${apiKey()}` },
    // Job status must NEVER be cached — a stale IN_PROGRESS would make
    // reconcile skip a row that actually needs rescuing.
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`RunPod /status ${res.status}: ${await res.text()}`);
  }
  return mapRunPodStatus(await res.json());
}

/**
 * RunPod job payload → the app's JobStatus. Shared by /status polling and the
 * webhook receiver (RunPod POSTs the same shape it serves on /status).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mapRunPodStatus(data: any): JobStatus {
  switch (data.status) {
    case "IN_QUEUE":
      return { status: "queued" };
    case "IN_PROGRESS":
      return { status: "generating" };
    case "COMPLETED": {
      const out = data.output ?? {};
      // The handler reports its own failures as { error } with job status COMPLETED.
      if (out.error) {
        // "node_errors" alone is useless in the DB — keep a slice of the detail
        const detail =
          out.error === "node_errors" && out.node_errors
            ? `node_errors: ${JSON.stringify(out.node_errors).slice(0, 300)}`
            : String(out.error);
        return { status: "error", error: detail };
      }
      // The krea handler returns { images }, the sky handler { videos } —
      // both are R2 URLs and flow into generations.image_urls unchanged.
      const images = Array.isArray(out.images)
        ? out.images
        : Array.isArray(out.videos)
          ? out.videos
          : [];
      if (images.length === 0) {
        return { status: "error", error: "job completed with no output media" };
      }
      return { status: "done", images, seconds: out.seconds };
    }
    case "FAILED":
    case "CANCELLED":
    case "TIMED_OUT":
      return {
        status: "error",
        error: data.error ? String(data.error) : `job ${data.status}`,
      };
    default:
      // Unknown/transitional states — treat as still working.
      return { status: "generating" };
  }
}
