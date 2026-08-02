import type { SupabaseClient } from "@supabase/supabase-js";
import { submitJob, type Model } from "@/lib/runpod";
import { getGenerationCost } from "@/lib/credits";

// The Phase B/E persistence wrapper, factored out of /api/generate for Phase K
// so bulk submits go through the identical flow: deduct credits → insert the
// generations row → submit to RunPod with the webhook URL → stamp the jobRef.
// Every failure past the deduct refunds exactly what was deducted; terminal
// results later land via applyTerminalStatus (webhook / reconcile), which
// reads params.creditCost from the row this writes.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PersistSubmitArgs = {
  model: Model;
  mode: string;
  samplerBackend: string;
  prompt: string;
  // Exactly one of these shapes goes to RunPod: a patched graph, the faceswap
  // params object (unified krea image), or the sky video params (sky-api).
  workflow?: unknown;
  faceswap?: Record<string, unknown>;
  sky?: Record<string, unknown>;
  // Persisted verbatim after creditCost injection — must already contain
  // everything Reuse needs (seed, dims, loras, source imageUrl, …).
  params: Record<string, unknown>;
  // one URL is sent as a plain string (works on every handler build); an
  // array only when the graph needs 2+ distinct downloads (face detailer)
  customLoraUrl?: string | string[];
  batchId?: string; // Phase K: stamp bulk rows with their batch
  // Cost override (video jobs cost more than images). Absent = the standard
  // per-generation cost. Refunds always return params.creditCost regardless.
  cost?: number;
};

export type PersistSubmitOutcome =
  | { ok: true; generationId: string; jobRef: string; cost: number }
  | { ok: false; status: number; error: string };

export async function persistAndSubmit(
  admin: SupabaseClient,
  userId: string,
  args: PersistSubmitArgs,
): Promise<PersistSubmitOutcome> {
  const cost = args.cost ?? (await getGenerationCost(admin));
  const { data: ok, error: deductErr } = await admin.rpc("deduct_credits", {
    p_user: userId,
    p_amount: cost,
  });
  if (deductErr) throw new Error(`credits: ${deductErr.message}`);
  if (!ok) {
    return { ok: false, status: 402, error: "out of credits" };
  }

  const refund = () =>
    admin
      .rpc("refund_credits", { p_user: userId, p_amount: cost })
      .then(({ error: e }) => {
        if (e) console.error("refund failed:", e.message);
      });

  const params = {
    // what was actually deducted — a later refund returns exactly this even
    // if the tunable cost changes while the job is in flight
    creditCost: cost,
    ...args.params,
  };

  const { data: row, error: insertErr } = await admin
    .from("generations")
    .insert({
      user_id: userId,
      status: "pending",
      endpoint: args.model,
      model: args.model,
      mode: args.mode,
      sampler_backend: args.samplerBackend,
      prompt: args.prompt,
      params,
      ...(args.batchId ? { batch_id: args.batchId } : {}),
    })
    .select("id")
    .single();
  if (insertErr || !row) {
    await refund();
    throw new Error(`generations insert: ${insertErr?.message ?? "no row"}`);
  }

  // Per-user R2 path. Both ids are server-issued UUIDs; the guard enforces the
  // no-path-traversal rule even if that ever changes.
  if (!UUID_RE.test(userId) || !UUID_RE.test(row.id)) {
    await refund();
    throw new Error("unexpected non-UUID id");
  }
  const r2_prefix = `generations/${userId}/${row.id}`;

  // Webhook push (Phase E): only when RunPod can actually reach us — both
  // the shared token and a public APP_URL must exist. Local dev has
  // neither reachable, so reconcile/polling covers it there.
  const webhookToken = process.env.RUNPOD_WEBHOOK_TOKEN;
  const appUrl = process.env.APP_URL?.replace(/\/$/, "");
  const webhook =
    webhookToken && appUrl
      ? `${appUrl}/api/webhooks/runpod?token=${encodeURIComponent(webhookToken)}&gen=${row.id}`
      : undefined;

  let jobRef: string;
  try {
    jobRef = await submitJob(
      args.model,
      {
        ...(args.sky
          ? { sky: args.sky }
          : args.faceswap
            ? { faceswap: args.faceswap }
            : { workflow: args.workflow }),
        r2_prefix,
        // collapse a 1-element array to the plain-string contract so
        // single-LoRA jobs never depend on the list-aware handler build
        ...(args.customLoraUrl?.length
          ? {
              custom_lora_url:
                Array.isArray(args.customLoraUrl) && args.customLoraUrl.length === 1
                  ? args.customLoraUrl[0]
                  : args.customLoraUrl,
            }
          : {}),
      },
      { webhook },
    );
  } catch (e) {
    await refund();
    await admin
      .from("generations")
      .update({
        status: "failed",
        error: e instanceof Error ? e.message : String(e),
        completed_at: new Date().toISOString(),
      })
      .eq("id", row.id);
    throw e;
  }

  await admin
    .from("generations")
    .update({ provider_job_id: jobRef, status: "processing", r2_prefix })
    .eq("id", row.id);

  return { ok: true, generationId: row.id, jobRef, cost };
}
