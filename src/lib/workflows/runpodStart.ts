// Workflows — starting ONE job on a RunPod worker of the catalog (docs/WORKFLOWS.md §4 NN, 2026-10-07 — Daniel: "Qwen
// is special, it has to be on RunPod … any future model that gets put into RunPod needs to work like that"). SERVER
// ONLY. The `gpu` node's core (nodes/runpod.ts): startSwapJob's steps on the PROMPT path (src/lib/swapStart.ts, unchanged and not
// called), WITHOUT the character read — the pictures come in as URLs (a workflow's earlier steps found them) — and
// generic over runpod.json's workers through runpodWorkers.ts. On the user's OWN RunPod account (PK1, 2026-10-30 —
// docs/PROVIDER_KEYS.md: their key + their endpoint id for the worker; creditCost 0). Refusals, before anything is
// written, in startSwapJob's order and words where it has them:
//   0. the worker: a key of runpod.json with a builder (else 400); the user's RunPod auth for it
//      (providerKeyStore.getRunpodAuth — the active RunPod key with an endpoint id for this worker; none → 428
//      no_runpod_key; a missing ATLAS_KEY_SECRET → 503 with its words);
//   1. the notes kept for Reuse (`task`: text ≤ 2 000), the prompt writer's answer kept (`promptMeta`: JSON ≤ 40 000);
//   2. the builder (runpodWorkers.ts): the prompt, the batch, the pictures on our storage, the graph's ranges;
//   3. the character, when one is named: one of the user's own (one light read of its name — "character not found")
//      → the row's character_id, its R2 folder characters/{user}/{character}/<folder>/{id} and params.swap's
//      characterName; none → generations/{user}/{id}.
// Then, in this order (rule 16 — nothing is lost if the page closes):
//   4. THE ROW: pending, the worker's model + mode, endpoint/sampler_backend "runpod", the finished prompt, params =
//      { ...extraParams, <the builder's own params — params.swap for Qwen>, providerKey { provider: "runpod", id, name,
//      last4, endpoint } (the key it ran on — the settle polls on it; attribution), creditCost: 0 } (the cores' rule: the
//      own keys win) — under the caller's id when it is a UUID (the step's deterministic one); taken → 409, nothing
//      written. No progress is written: on the prompt path startSwapJob writes none either (its "writing prompt"
//      phase belongs to the one-click path) — the card reads "queued" until the worker's first progress;
//   5. submitJob on the user's endpoint with their key, that r2_prefix and the webhook (runpodWebhookUrl(id), when the
//      app has a public base);
//   6. the stamp provider_job_id "{endpoint}:{jobId}" + processing (tried twice).
// A failure after 4. marks the row failed and answers 502; when the submit went through and only the stamp failed,
// the job is running (and billed): the row is left alone and the answer is a 500 that names the job (the Wan rule).
// The words this file writes never name the host (the transport's own errors pass through as runpod.ts words them).
// Settling is settleSwapGeneration's (webhook, status poll, reconcile, cron) — the row is a swap row (params.swap).

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CHARACTERS_MIGRATION, characterPrefix, charactersDbError, isMissingRelation, readUuid } from "@/lib/charactersServer";
import { claimForWorkflowStep, releaseSpend, withClaim } from "@/lib/mcp/guard";
import { ProviderKeyConfigError, getRunpodAuth } from "@/lib/providerKeyStore";
import { runpodWebhookUrl, submitJob } from "@/lib/runpod";
import { SWAP_TASK_MAX } from "@/lib/swapPrompt";
import { parseRefAssets } from "@/lib/swapSlots";
import { RUNPOD_WORKER_IDS, getRunpodBuilder, getRunpodWorker } from "@/lib/workflows/runpodWorkers";

type Obj = Record<string, unknown>;

export type RunpodStartInput = {
  /** a UUID for the row (the step's deterministic id); anything else → a fresh one */
  id?: string;
  /** a key of runpod.json */
  worker: string;
  /** the worker's inputs by name (runpod.json's `inputs`) */
  values: Obj;
  /** one of the user's characters → character_id, the R2 folder, params.swap.characterName; "" / null = none */
  characterId?: string | null;
  /** the asset id each character picture that went used ({ face?, body?, expressions?, extras?: [ids] } — EX1: her
   *  extras' ids in the order they went) — kept for Reuse */
  refAssets?: unknown;
  /** the wardrobe outfit the clothing came from — kept for Reuse */
  outfitId?: string | null;
  /** the notes the prompt was written from — kept for Reuse */
  task?: unknown;
  /** what the prompt writer answered — kept as params.promptMeta */
  promptMeta?: unknown;
  /** extra keys merged into params first (the workflow stamp, the MCP's `via`); the core's own keys win */
  extraParams?: Obj;
};
export type RunpodStartResult =
  | { ok: true; generationId: string; jobRef: string; seed: number; usd: number }
  // 402 / 429: a token's limits refused a workflow step — cap / switch (fails) · no slot (the node defers) — phase-aw
  // 428 no_runpod_key (PK1) · 503 the key secret missing
  | { ok: false; status: 400 | 402 | 409 | 428 | 429 | 500 | 502 | 503; error: string; generationId?: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_PROMPT_META_CHARS = 40_000;
/** PK1: the code a start without the user's RunPod auth answers (src/lib/providers.ts PROVIDERS.runpod.noKey) */
export const NO_RUNPOD_KEY = "no_runpod_key";

const refuse = (error: string): RunpodStartResult => ({ ok: false, status: 400, error });

async function failRow(admin: SupabaseClient, id: string, message: string): Promise<void> {
  const { error } = await admin
    .from("generations")
    .update({ status: "failed", error: message.slice(0, 600), completed_at: new Date().toISOString() })
    .eq("id", id)
    .in("status", ["pending", "processing"]);
  if (error) console.error(`runpod: row ${id} could not be marked failed: ${error.message}`);
}

/** Start one worker job (see the header). Every outcome, a refusal included, is a RunpodStartResult. */
export async function startRunpodJob(admin: SupabaseClient, userId: string, input: RunpodStartInput): Promise<RunpodStartResult> {
  let rowId: string | null = null;
  let claimId: string | null = null;
  try {
    // ── 0. the worker, configured ──────────────────────────────────────────
    const worker = getRunpodWorker(input.worker);
    const builder = worker ? getRunpodBuilder(worker) : null;
    if (!worker || !builder) return refuse(`No GPU worker "${String(input.worker)}" — the workers: ${RUNPOD_WORKER_IDS.join(", ")}.`);
    if (!UUID_RE.test(userId)) throw new Error("unexpected non-UUID user id"); // the R2 path rule
    // PK1: the user's own RunPod key and their endpoint for this worker — none → 428, nothing written
    let auth: Awaited<ReturnType<typeof getRunpodAuth>>;
    try {
      auth = await getRunpodAuth(admin, userId, worker.id);
    } catch (e) {
      if (e instanceof ProviderKeyConfigError) return { ok: false, status: 503, error: e.message };
      throw e;
    }
    if (!auth) return { ok: false, status: 428, error: NO_RUNPOD_KEY };

    // ── 1. what is kept for Reuse ──────────────────────────────────────────
    let task: string | null = null;
    if (input.task !== undefined && input.task !== null) {
      if (typeof input.task !== "string") return refuse("The notes must be text.");
      if (input.task.length > SWAP_TASK_MAX) {
        return refuse(`The notes are ${input.task.length.toLocaleString("en-US")} characters; swap takes at most 2,000.`);
      }
      task = input.task;
    }
    let promptMeta: unknown;
    if (input.promptMeta !== undefined && input.promptMeta !== null) {
      const text = JSON.stringify(input.promptMeta);
      if (text === undefined) return refuse("promptMeta must be JSON.");
      if (text.length > MAX_PROMPT_META_CHARS) return refuse("promptMeta is too large.");
      promptMeta = JSON.parse(text) as unknown; // a plain JSON copy, whatever came in
    }
    // EX1: her extras' ids ride beside the slots' (kept for Reuse / Open in the Studio)
    const rawRefs = input.refAssets && typeof input.refAssets === "object" && !Array.isArray(input.refAssets) ? (input.refAssets as Obj) : null;
    const herExtras = rawRefs && Array.isArray(rawRefs.extras) ? rawRefs.extras.filter((x): x is string => typeof x === "string" && !!x) : [];
    const parsed = parseRefAssets(rawRefs ? Object.fromEntries(Object.entries(rawRefs).filter(([k]) => k !== "extras")) : input.refAssets);
    if (parsed === false) return refuse("refAssets must be { face?, body?, expressions?, extras? } picture ids.");
    // kept for Reuse: the ids of the pictures that went (a role given as null went as nothing — AR1)
    const slotIds = parsed ? (Object.fromEntries(Object.entries(parsed).filter(([, v]) => typeof v === "string")) as Record<string, string>) : undefined;
    const refAssets: Record<string, string | string[]> | undefined = herExtras.length ? { ...(slotIds ?? {}), extras: herExtras } : slotIds;
    const outfitId = typeof input.outfitId === "string" && input.outfitId ? input.outfitId : null;

    // ── 2. the builder: the worker's values → what runs ────────────────────
    const made = builder.build(input.values ?? {});
    if (!made.ok) return refuse(made.error);
    const built = made.built;

    // ── 3. the character (a light read: the name, and that it is the user's) ──
    let character: { id: string; name: string } | null = null;
    if (input.characterId !== undefined && input.characterId !== null && input.characterId !== "") {
      const cid = readUuid(input.characterId);
      if (!cid) return refuse("character not found");
      const { data, error } = await admin.from("characters").select("id, name").eq("id", cid).eq("user_id", userId).maybeSingle();
      if (error) throw charactersDbError(error);
      const row = data as { id?: unknown; name?: unknown } | null;
      if (!row || typeof row.id !== "string") return refuse("character not found");
      character = { id: row.id, name: typeof row.name === "string" ? row.name : "" };
    }

    // ── 3b. the token's limits (phase-aw, Hairline E3 — guard.ts claimForWorkflowStep): one job slot + the estimate ──
    const step = await claimForWorkflowStep(admin, userId, input.extraParams, built.usd, "GPU job");
    if (!step.ok) return { ok: false, status: step.defer ? 429 : 402, error: step.error };
    claimId = step.claimId;

    // ── 4. the row, FIRST ──────────────────────────────────────────────────
    const askedId = input.id;
    const id = typeof askedId === "string" && UUID_RE.test(askedId) ? askedId.toLowerCase() : randomUUID();
    const r2Prefix = character ? `${characterPrefix(userId, character.id)}/${worker.folder}/${id}` : `generations/${userId}/${id}`;
    const params = {
      ...(withClaim(input.extraParams, claimId) ?? {}),
      ...built.params({
        characterName: character?.name ?? null,
        refAssets: refAssets ?? null,
        outfitId,
        task,
        promptMeta,
      }),
      providerKey: { provider: "runpod", id: auth.id, name: auth.name, last4: auth.last4, endpoint: auth.endpoint },
      creditCost: 0,
    };
    const { error: insertErr } = await admin.from("generations").insert({
      id,
      user_id: userId,
      status: "pending",
      endpoint: "runpod",
      model: worker.model,
      mode: worker.mode,
      sampler_backend: "runpod",
      prompt: built.prompt,
      params,
      r2_prefix: r2Prefix,
      ...(character ? { character_id: character.id } : {}),
    });
    // the id is the primary key: taken = this same job was sent already — the first one owns the row
    if (insertErr?.code === "23505") {
      return { ok: false, status: 409, error: worker.mode === "swap" ? "that swap was already sent" : "that job was already sent" };
    }
    if (insertErr && character && isMissingRelation(insertErr.code)) return { ok: false, status: 500, error: CHARACTERS_MIGRATION };
    if (insertErr) throw new Error(`generations insert: ${insertErr.message}`);
    rowId = id;

    // ── 5. the submit ──────────────────────────────────────────────────────
    const jobRef = await submitJob({ key: auth.key, endpoint: auth.endpoint }, { workflow: built.workflow, r2_prefix: r2Prefix }, { webhook: runpodWebhookUrl(id) });

    // ── 6. the stamp ───────────────────────────────────────────────────────
    const stamp = () => admin.from("generations").update({ provider_job_id: jobRef, status: "processing" }).eq("id", id);
    let { error: stampErr } = await stamp();
    if (stampErr) ({ error: stampErr } = await stamp());
    if (stampErr) {
      // the job IS running (and billed): never mark this row failed
      rowId = null;
      console.error(`runpod: job ${jobRef} submitted, but row ${id} could not record it: ${stampErr.message}`);
      return {
        ok: false,
        status: 500,
        error: `The ${worker.mode === "swap" ? "swap" : "job"} was submitted (job ${jobRef}) but could not be recorded: ${stampErr.message}`,
        generationId: id,
      };
    }
    return { ok: true, generationId: id, jobRef, seed: built.seed, usd: built.usd };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (rowId) {
      await failRow(admin, rowId, message);
      return { ok: false, status: 502, error: message, generationId: rowId };
    }
    // nothing written: a database read failed
    return { ok: false, status: 500, error: message };
  } finally {
    // the row (when made) carries the claim and counts from now on; a start that made none frees its slot at once
    if (claimId) await releaseSpend(admin, userId, claimId);
  }
}
