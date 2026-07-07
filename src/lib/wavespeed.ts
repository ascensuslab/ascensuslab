import { createHmac, timingSafeEqual } from "node:crypto";

// WaveSpeed transport bits shared by the describe submit route, the webhook
// receiver, and the reconcile sweep. Shapes verified empirically 2026-07-08
// (see PHASE_G_FINDINGS.md).

export const WS_BASE = "https://api.wavespeed.ai/api/v3";

export type WsTaskResult = {
  id?: string;
  status?: string; // created | processing | completed | failed
  outputs?: unknown[];
  error?: string;
  usage?: unknown;
};

export type DescribeOutcome =
  | { status: "completed"; text: string; usage: unknown }
  | { status: "failed"; error: string };

// Task result → terminal outcome, or null while still running. The
// completed-but-empty case counts as failed (nothing usable came back).
export function mapTaskResult(result: WsTaskResult): DescribeOutcome | null {
  if (result.status === "failed" || result.error) {
    return { status: "failed", error: result.error || "provider task failed" };
  }
  if (result.status === "completed") {
    const first = result.outputs?.[0];
    if (typeof first === "string" && first.length > 0) {
      return { status: "completed", text: first, usage: result.usage ?? null };
    }
    return { status: "failed", error: "completed with no text output" };
  }
  return null;
}

export async function fetchTaskResult(taskId: string): Promise<WsTaskResult> {
  const res = await fetch(`${WS_BASE}/predictions/${taskId}/result`, {
    headers: { Authorization: `Bearer ${process.env.WAVESPEED_KEY ?? ""}` },
    cache: "no-store", // task status must never be cached (see runpod.ts)
  });
  if (!res.ok) {
    throw new Error(`wavespeed result ${res.status}`);
  }
  const body = await res.json();
  return (body?.data ?? body) as WsTaskResult;
}

// ---- webhook signature (HMAC-SHA256 over "{id}.{timestamp}.{rawBody}") ----

const SECRET_CACHE_MS = 60 * 60 * 1000;
const TIMESTAMP_TOLERANCE_S = 5 * 60;
let secretCache: { at: number; secret: string | null } | null = null;

// The signing secret comes from the WaveSpeed API (whsec_ prefix stripped).
async function getSigningSecret(): Promise<string | null> {
  if (secretCache && Date.now() - secretCache.at < SECRET_CACHE_MS) {
    return secretCache.secret;
  }
  try {
    const res = await fetch(`${WS_BASE}/webhook/secret`, {
      headers: { Authorization: `Bearer ${process.env.WAVESPEED_KEY ?? ""}` },
    });
    if (!res.ok) throw new Error(`secret ${res.status}`);
    const body = await res.json();
    const raw: string = body?.data?.secret ?? body?.secret ?? "";
    const secret = raw.startsWith("whsec_") ? raw.slice("whsec_".length) : raw;
    secretCache = { at: Date.now(), secret: secret || null };
  } catch {
    secretCache = { at: Date.now(), secret: null };
  }
  return secretCache.secret;
}

export type SignatureCheck = "valid" | "invalid" | "unavailable";

/**
 * Verify a WaveSpeed webhook. "unavailable" means the signing secret couldn't
 * be fetched — the caller decides whether its other gates (URL token +
 * task-id match) are sufficient. "invalid" must always be rejected.
 */
export async function verifyWavespeedSignature(
  headers: Headers,
  rawBody: string,
): Promise<SignatureCheck> {
  const id = headers.get("webhook-id");
  const ts = headers.get("webhook-timestamp");
  const sig = headers.get("webhook-signature");
  if (!id || !ts || !sig) return "invalid";

  const age = Math.abs(Date.now() / 1000 - Number(ts));
  if (!Number.isFinite(age) || age > TIMESTAMP_TOLERANCE_S) return "invalid";

  const secret = await getSigningSecret();
  if (!secret) return "unavailable";

  const expected = createHmac("sha256", secret)
    .update(`${id}.${ts}.${rawBody}`)
    .digest("hex");
  const given = sig.includes(",") ? sig.split(",")[1] : sig;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(given ?? "", "utf8");
  return a.length === b.length && timingSafeEqual(a, b) ? "valid" : "invalid";
}
