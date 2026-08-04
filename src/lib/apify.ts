// Minimal Apify REST client (no SDK — fetch only, like the RunPod transport).
// Actor runs are async: start → webhook on ACTOR.RUN.SUCCEEDED (prod) or
// reconcile-polling via getRun (dev, no APP_URL — same split as RunPod).

const BASE = "https://api.apify.com/v2";

function token(): string {
  const t = process.env.APIFY_TOKEN;
  if (!t) throw new Error("APIFY_TOKEN not configured");
  return t;
}

export type ApifyRun = {
  id: string;
  status:
    | "READY"
    | "RUNNING"
    | "SUCCEEDED"
    | "FAILED"
    | "ABORTED"
    | "TIMED-OUT"
    | string;
  defaultDatasetId: string;
  usageTotalUsd?: number;
};

/** Start an actor run; optionally register an ad-hoc webhook for terminal events. */
export async function startRun(
  actorId: string,
  input: Record<string, unknown>,
  opts?: { webhookUrl?: string },
): Promise<ApifyRun> {
  const params = new URLSearchParams({ token: token() });
  if (opts?.webhookUrl) {
    const webhooks = [
      {
        eventTypes: [
          "ACTOR.RUN.SUCCEEDED",
          "ACTOR.RUN.FAILED",
          "ACTOR.RUN.ABORTED",
          "ACTOR.RUN.TIMED_OUT",
        ],
        requestUrl: opts.webhookUrl,
        // Default payload template includes eventType + resource (the run).
      },
    ];
    params.set("webhooks", Buffer.from(JSON.stringify(webhooks)).toString("base64"));
  }
  // Actor ids in "user/actor-name" form use ~ in the path.
  const path = actorId.replace("/", "~");
  const res = await fetch(`${BASE}/actors/${path}/runs?${params}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`apify start ${res.status}: ${JSON.stringify(body?.error ?? body).slice(0, 300)}`);
  }
  return body.data as ApifyRun;
}

/** Abort a running actor run (the account panel's "Cancel import"). */
export async function abortRun(runId: string): Promise<void> {
  const res = await fetch(`${BASE}/actor-runs/${runId}/abort?token=${token()}`, { method: "POST" });
  // 409 = already terminal — cancelling a finished run is fine.
  if (!res.ok && res.status !== 409) throw new Error(`apify abort ${res.status}`);
}

export async function getRun(runId: string): Promise<ApifyRun> {
  const res = await fetch(`${BASE}/actor-runs/${runId}?token=${token()}`);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`apify run ${res.status}`);
  const d = body.data;
  return { ...d, usageTotalUsd: d?.usageTotalUsd ?? d?.stats?.usageTotalUsd } as ApifyRun;
}

/** Drain a dataset (paginated). Items are actor-specific raw objects. */
export async function getDatasetItems(
  datasetId: string,
  maxItems = 5000,
): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  const page = 500;
  for (let offset = 0; offset < maxItems; offset += page) {
    const res = await fetch(
      `${BASE}/datasets/${datasetId}/items?token=${token()}&format=json&clean=true&offset=${offset}&limit=${page}`,
    );
    if (!res.ok) throw new Error(`apify dataset ${res.status}`);
    const items = (await res.json()) as Record<string, unknown>[];
    out.push(...items);
    if (items.length < page) break;
  }
  return out;
}
