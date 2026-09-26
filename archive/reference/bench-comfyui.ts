// Thin ComfyUI client — the transport boundary.
//
// Right now this talks directly to a ComfyUI instance over the SSH tunnel.
// When this becomes the real product, ONLY this file changes: submit/status get
// pointed at a RunPod serverless endpoint (which runs ComfyUI on its own GPUs)
// instead of localhost:8188. The routes and UI stay identical.

const COMFYUI_URL = process.env.COMFYUI_URL ?? "http://localhost:8188";

export type ComfyImage = { filename: string; subfolder: string; type: string };

export type JobStatus =
  | { status: "queued" }
  | { status: "generating" }
  | { status: "done"; images: string[] }
  | { status: "error"; error: string };

/** POST the patched workflow. Returns immediately with the prompt_id. */
export async function submitPrompt(
  workflow: unknown,
  clientId: string,
): Promise<string> {
  const res = await fetch(`${COMFYUI_URL}/prompt`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: workflow, client_id: clientId }),
  });

  if (!res.ok) {
    throw new Error(`ComfyUI /prompt ${res.status}: ${await res.text()}`);
  }

  const data = await res.json();
  if (data.node_errors && Object.keys(data.node_errors).length > 0) {
    throw new Error(`Workflow rejected: ${JSON.stringify(data.node_errors)}`);
  }
  return data.prompt_id as string;
}

/**
 * Non-blocking status for a batch of prompt_ids. One /queue snapshot tells us
 * which are still waiting; /history tells us which have finished.
 */
export async function fetchStatuses(
  ids: string[],
): Promise<Record<string, JobStatus>> {
  const out: Record<string, JobStatus> = {};
  if (ids.length === 0) return out;

  // Which ids are still sitting in the queue (not yet running)?
  let pending = new Set<string>();
  try {
    const q = await fetch(`${COMFYUI_URL}/queue`).then((r) => r.json());
    pending = new Set(
      (q.queue_pending ?? []).map((item: [number, string]) => item[1]),
    );
  } catch {
    // queue endpoint hiccup — fall back to generating/done from history alone
  }

  await Promise.all(
    ids.map(async (id) => {
      const entry = (
        await fetch(`${COMFYUI_URL}/history/${id}`).then((r) => r.json())
      )[id];

      if (entry?.status?.completed) {
        out[id] =
          entry.status.status_str === "error"
            ? {
                status: "error",
                error: JSON.stringify(entry.status.messages ?? entry.status),
              }
            : { status: "done", images: collectImages(entry.outputs) };
      } else if (pending.has(id)) {
        out[id] = { status: "queued" };
      } else {
        out[id] = { status: "generating" };
      }
    }),
  );

  return out;
}

/** Upload an image to ComfyUI's input folder. Returns the name LoadImage expects. */
export async function uploadImage(
  file: Blob,
  filename: string,
): Promise<string> {
  const fd = new FormData();
  fd.append("image", file, filename);
  fd.append("overwrite", "false");

  const res = await fetch(`${COMFYUI_URL}/upload/image`, {
    method: "POST",
    body: fd,
  });
  if (!res.ok) {
    throw new Error(`ComfyUI /upload/image ${res.status}: ${await res.text()}`);
  }
  const d = await res.json();
  return d.subfolder ? `${d.subfolder}/${d.name}` : d.name;
}

type SamplerOpts = { samplers: string[]; schedulers: string[] };

const _opts = (spec: unknown): string[] =>
  Array.isArray((spec as unknown[])?.[0])
    ? ((spec as string[][])[0] ?? [])
    : (((spec as [unknown, { options?: string[] }])?.[1]?.options) ?? []);

async function _nodeSamplers(node: string): Promise<SamplerOpts> {
  const info = await fetch(`${COMFYUI_URL}/object_info/${node}`).then((r) =>
    r.json(),
  );
  const req = info?.[node]?.input?.required ?? {};
  return { samplers: _opts(req.sampler_name), schedulers: _opts(req.scheduler) };
}

/** Sampler + scheduler options for both backends the bench uses. */
export async function listSamplers(): Promise<{
  ksampler: SamplerOpts;
  clown: SamplerOpts;
}> {
  const [ksampler, clown] = await Promise.all([
    _nodeSamplers("KSampler"),
    _nodeSamplers("ClownsharKSampler_Beta").catch(() => ({
      samplers: [],
      schedulers: [],
    })),
  ]);
  return { ksampler, clown };
}

/** The LoRA filenames available on the box, e.g. "krea/fedor_bypass.safetensors". */
export async function listLoras(): Promise<string[]> {
  const info = await fetch(
    `${COMFYUI_URL}/object_info/LoraLoaderModelOnly`,
  ).then((r) => r.json());
  return info?.LoraLoaderModelOnly?.input?.required?.lora_name?.[0] ?? [];
}

function collectImages(
  outputs: Record<string, { images?: ComfyImage[] }>,
): string[] {
  const urls: string[] = [];
  for (const node of Object.values(outputs ?? {})) {
    for (const img of node.images ?? []) {
      const qs = new URLSearchParams({
        filename: img.filename,
        subfolder: img.subfolder,
        type: img.type,
      });
      urls.push(`${COMFYUI_URL}/view?${qs}`);
    }
  }
  return urls;
}
