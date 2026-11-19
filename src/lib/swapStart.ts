// Swap (Qwen 2.1 BFS full-body swap on RunPod serverless, docs/SWAP_QWEN21.md) — starting ONE swap: the character's
// head, body and expressions onto a canvas photo, 1–3 images from one prompt + seed (×4 runs past the worker's 900 s).
// SERVER ONLY; the core of POST /api/swap. RunPod bills the USER's own account (docs/PROVIDER_KEYS.md): their RunPod key
// and their endpoint id for the worker (providerKeyStore.getRunpodAuth); creditCost 0.
// Two ways in:
//   • the PROMPT path: the caller sends the finished prompt — checked, row, submit, stamp;
//   • the ONE-CLICK path: the caller sends only the Notes (`task`) — the row goes in FIRST with the phase "writing
//     prompt", the LLM writes the prompt here (writeSwapPrompt, on the SAME pictures in the SAME order the graph wires —
//     both from resolveSwapSlots), then submit and stamp. The page may close after the click.
// A `prompt` wins when both are sent; a `task` sent with it is only kept (params.swap.task) for Reuse.
// Refusals before anything is written:
//   0. the user's RunPod auth (else 428 no_runpod_key) and, on the one-click path, their OpenRouter key (428
//      no_openrouter_key);
//   1. the prompt: trimmed (the golden prompt had no trailing newline), not empty, ≤ 20 000; or the task ≤ 2 000;
//   1b. the batch: a whole number 1–3 (swapBatchRefusal);
//   2–4. the pictures (resolveSwapSlots): the user's character with a default face, body and expressions (or a picked
//      version per role), the outfit when named → <image5>, ≤ 5 extras after it; every URL on our own storage (the
//      worker only fetches from it);
//   5. the graph (buildSwapGraph range checks) — on the one-click path on a stand-in prompt.
// Then, in this order (nothing is lost if the page closes):
//   6. the row: pending, mode "swap", model "qwen21-bfs", params.swap (everything a Reuse needs, incl. `refAssets`),
//      params.providerKey (the key it runs on — the settle polls on it); under the caller's id when it is a UUID (taken →
//      409). R2 folder: characters/{user}/{character}/swaps/{id};
//   6b. one-click only: the LLM writes the prompt (≈ 20 s); a refusal fails the row (422), any other failure too (502);
//      the prompt + params.promptMeta are written only while the row is still pending. Past `deadlineMs` nothing is
//      submitted: the row fails, 502;
//   7. the graph is submitted to the user's RunPod endpoint with the webhook (/api/webhooks/runpod?token=…&gen=<id>);
//   8. the row is stamped provider_job_id + processing.
// `refsOverride` runs a batch's SNAPSHOT of the pictures and `bulk` links the row to its batch. A submit failure after
// 6. marks the row failed (502). When only the stamp failed, the job is running (and billed): the row is left alone and
// the answer is a 500 naming the job. Settling is swapSettle.ts; a row the server died on before 7. fails there after
// 15 min. Keys and the webhook URL are never logged.

import { randomInt, randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CHARACTERS_MIGRATION, characterPrefix, isMissingRelation } from "@/lib/charactersServer";
import { getActiveProviderKey, getRunpodAuth } from "@/lib/providerKeyStore";
import { estSwapUsd } from "@/lib/pricing";
import { runpodWebhookUrl, submitJob } from "@/lib/runpod";
import { SWAP_DEFAULTS, SwapGraphError, buildSwapGraph, swapBatchRefusal, type SwapGraph } from "@/lib/swapGraph";
import { swapWritingProgress } from "@/lib/swapProgress";
import { SWAP_TASK_MAX, writeSwapPrompt } from "@/lib/swapPrompt";
import { MAX_SWAP_EXTRAS, resolveSwapSlots, sheetPictureOf, type SwapRefAssets, type SwapRefsOverride } from "@/lib/swapSlots";

export { MAX_SWAP_EXTRAS };
export type { SwapRefsOverride };

export type StartSwapInput = {
  /** the optimistic card's UUID; anything else → randomUUID() */
  id?: string;
  /** one of the user's characters (its default face / body / expressions are the refs) */
  characterId: string;
  /** <image1>, the photo being edited: our R2 URL */
  canvasUrl: string;
  /** the prompt path: the FINISHED prompt (≤ 20 000 characters, not empty); wins over `task` */
  prompt?: string;
  /** the one-click path: the Notes (the prompt box, sent to Gemini as-is; ≤ 2 000, may be "") */
  task?: string;
  /** absent / null → a random 32-bit seed (params.swap.seedRandom marks it) */
  seed?: number | null;
  /** 1–3, default 1 (swapBatchRefusal) */
  batch?: number;
  /** 4–200, default the template's (80) */
  steps?: number;
  /** 0–1, default the template's (0.3) */
  lutStrength?: number;
  /** 0.25–2.5, output + canvas size (nodes 613 and 619 together); absent = the template's (1.4) */
  megapixels?: number;
  /** a wardrobe outfit of the user → the clothing ref on <image5>; absent / null / "" = none */
  outfitId?: string | null;
  /** extra refs after the clothing (<image6>… or <image5>… without one): our R2 URLs, ≤ 5 */
  extraUrls?: string[];
  /** a picked picture per slot: character_assets ids of this character (any kind — a slot is a position); face / body /
   *  expressions left out = the ★ default, null = not sent (the face is required) */
  refAssets?: SwapRefAssets;
  /** her extras by id (her extra pictures, with their labels), after the clothing, before `extraUrls`; ≤ 5 together */
  extraAssets?: string[];
  /** a batch's SNAPSHOT of the pictures by URL (our storage; SwapRefsOverride in swapSlots.ts) — sent with `refAssets`
   *  naming all three roles; a picture removed since runs its snapshot URL instead of being refused; the clothing and
   *  extras are the snapshot's (`outfitId` / `extraUrls` ignored) */
  refsOverride?: SwapRefsOverride;
  /** the batch link → the row's batch_id + params.bulk { batchId, itemId, idx } */
  bulk?: { batchId: string; itemId: string; idx: number };
  /** the prompt path only: whatever the prompt route returned (geminiOutput, usd, …), kept as
   *  params.promptMeta, not read (the one-click path writes its own) */
  promptMeta?: unknown;
  /** the time this call may take, in ms from its start (the route's maxDuration less a margin):
   *  when writing the prompt leaves too little for the submit, nothing is submitted and the row
   *  fails. Absent = no limit. */
  deadlineMs?: number;
  /** extra keys merged into params first (the MCP server's `via` stamp); the core's own keys win */
  extraParams?: Record<string, unknown>;
};
export type StartSwapResult =
  | { ok: true; generationId: string; jobRef: string; seed: number; usd: number }
  | { ok: false; status: 400 | 409 | 422 | 428 | 500 | 502; error: string; generationId?: string; refused?: boolean };

export const MAX_SWAP_PROMPT_CHARS = 20_000;
const MAX_PROMPT_META_CHARS = 40_000;
/** what the submit (a 30 s timeout) and the stamp (two tries) may still need after the prompt */
const SUBMIT_RESERVE_MS = 40_000;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** the swap's worker (runpod.json) — the endpoint id the user's RunPod key carries for it */
const SWAP_WORKER = "qwen21-bfs";

const refuse = (error: string): StartSwapResult => ({ ok: false, status: 400, error });

/** A row this call inserted fails with `message` (only while still in flight). */
async function failRow(admin: SupabaseClient, id: string, message: string): Promise<void> {
  const { error } = await admin
    .from("generations")
    .update({ status: "failed", error: message.slice(0, 600), completed_at: new Date().toISOString() })
    .eq("id", id)
    .in("status", ["pending", "processing"]);
  if (error) console.error(`swap: row ${id} could not be marked failed: ${error.message}`);
}

/** Start one swap (see the header). Every outcome, a refusal included, is a StartSwapResult. */
export async function startSwapJob(admin: SupabaseClient, userId: string, input: StartSwapInput): Promise<StartSwapResult> {
  const started = Date.now();
  let rowId: string | null = null;
  try {
    // ── 0. the user's RunPod auth: nothing is written otherwise ──
    if (!UUID_RE.test(userId)) throw new Error("unexpected non-UUID user id"); // the R2 path rule
    const auth = await getRunpodAuth(admin, userId, SWAP_WORKER);
    if (!auth) return { ok: false, status: 428, error: "no_runpod_key" };

    // ── 1. the prompt, or the task (the one-click path) ──
    let task: string | null = null;
    if (input.task !== undefined && input.task !== null) {
      if (typeof input.task !== "string") return refuse("The notes must be text.");
      if (input.task.length > SWAP_TASK_MAX) {
        return refuse(`The notes are ${input.task.length.toLocaleString("en-US")} characters; swap takes at most 2,000.`);
      }
      task = input.task;
    }
    const writes = input.prompt === undefined || input.prompt === null; // the LLM writes it here
    let prompt = "";
    if (!writes) {
      if (typeof input.prompt !== "string" || !input.prompt.trim()) return refuse("The prompt is empty.");
      prompt = input.prompt.trim();
      if (prompt.length > MAX_SWAP_PROMPT_CHARS) {
        return refuse(`The prompt is ${prompt.length.toLocaleString("en-US")} characters; swap takes at most 20,000 characters.`);
      }
    } else if (task === null) {
      return refuse("Send the notes (task) or a finished prompt.");
    }
    // the writer runs on the user's own OpenRouter key — none → 428, nothing written
    let llmKey = "";
    if (writes) {
      const k = await getActiveProviderKey(admin, userId, "openrouter");
      if (!k) return { ok: false, status: 428, error: "no_openrouter_key" };
      llmKey = k.key;
    }

    // ── 1b. the batch (1–3): refused before anything is read ──
    const batchRefusal = swapBatchRefusal(input.batch ?? SWAP_DEFAULTS.batch);
    if (batchRefusal) return refuse(batchRefusal);

    // ── 2–4. the pictures, in <imageN> order ──
    const resolved = await resolveSwapSlots(admin, userId, {
      characterId: input.characterId,
      canvasUrl: input.canvasUrl,
      outfitId: input.outfitId,
      extraUrls: input.extraUrls,
      refAssets: input.refAssets,
      ...(input.extraAssets?.length ? { extraAssets: input.extraAssets } : {}),
      refsOverride: input.refsOverride,
    });
    if (!resolved.ok) return refuse(resolved.error);
    const s = resolved.value;

    // ── 5. the graph (checks seed / batch / steps / LUT strength) ──
    const seedRandom = input.seed === undefined || input.seed === null;
    const seed = seedRandom ? randomInt(0, 2 ** 32) : (input.seed as number);
    const batch = input.batch ?? SWAP_DEFAULTS.batch;
    const steps = input.steps ?? SWAP_DEFAULTS.steps;
    const lutStrength = input.lutStrength ?? SWAP_DEFAULTS.lutStrength;
    const megapixels = input.megapixels ?? undefined; // absent = the template's
    const graphFor = (text: string): SwapGraph =>
      buildSwapGraph({
        canvasUrl: s.canvasUrl,
        headUrl: s.refs.head,
        // only the pictures that go (an absent role sends nothing; the numbers close up)
        bodyUrl: s.refs.body ?? null,
        expressionsUrl: s.refs.expressions ?? null,
        extraUrls: s.graphExtras.urls,
        extraLabels: s.graphExtras.labels,
        prompt: text,
        seed,
        batch,
        steps,
        lutStrength,
        megapixels,
      });
    let workflow: SwapGraph | null = null;
    try {
      // one-click: the ranges are checked now on a stand-in prompt (nothing written for a bad value); the real graph is built
      // once the LLM has answered
      const built = graphFor(writes ? "·" : prompt);
      if (!writes) workflow = built;
    } catch (e) {
      if (e instanceof SwapGraphError) return refuse(`${e.message.charAt(0).toUpperCase()}${e.message.slice(1)}.`);
      throw e;
    }

    let promptMeta: unknown;
    if (!writes && input.promptMeta !== undefined && input.promptMeta !== null) {
      const text = JSON.stringify(input.promptMeta);
      if (text === undefined) return refuse("promptMeta must be JSON.");
      if (text.length > MAX_PROMPT_META_CHARS) return refuse("promptMeta is too large.");
      promptMeta = JSON.parse(text) as unknown; // a plain JSON copy, whatever came in
    }

    // ── 6. the row, FIRST ──
    const askedId = input.id;
    const id = typeof askedId === "string" && UUID_RE.test(askedId) ? askedId.toLowerCase() : randomUUID();
    const r2Prefix = `${characterPrefix(userId, s.character.id)}/swaps/${id}`;
    const usd = estSwapUsd(steps, batch);
    const base = {
      ...(input.extraParams ?? {}),
      swap: {
        canvasUrl: s.canvasUrl,
        refs: s.refs,
        // the asset each character slot used (picked or ★ default) — Reuse restores these pictures
        refAssets: s.refAssetIds,
        seed,
        // the seed was rolled here: "Run again" rolls a new one
        ...(seedRandom ? { seedRandom: true } : {}),
        batch,
        steps,
        lutStrength,
        ...(megapixels !== undefined ? { megapixels } : {}),
        ...(s.outfitId ? { outfitId: s.outfitId } : {}),
        ...(task !== null ? { task } : {}),
        // the chip keeps the name if the character is deleted later (character_id → null)
        characterName: s.character.name,
      },
      ...(promptMeta !== undefined ? { promptMeta } : {}),
      providerKey: { provider: "runpod", id: auth.id, name: auth.name, last4: auth.last4, endpoint: auth.endpoint },
      creditCost: 0,
      // a batch's row (the engine finds it by itemId)
      ...(input.bulk ? { bulk: { batchId: input.bulk.batchId, itemId: input.bulk.itemId, idx: input.bulk.idx } } : {}),
    };
    const params = writes ? { ...base, progress: swapWritingProgress(steps) } : base;
    const { error: insertErr } = await admin.from("generations").insert({
      id,
      user_id: userId,
      status: "pending",
      endpoint: "runpod",
      model: "qwen21-bfs",
      mode: "swap",
      sampler_backend: "runpod",
      prompt,
      params,
      r2_prefix: r2Prefix,
      character_id: s.character.id,
      ...(input.bulk ? { batch_id: input.bulk.batchId } : {}),
    });
    // the id is the primary key: taken = this same swap was sent already (a replayed POST) — the
    // first one owns the row, so nothing is written here and nothing is marked failed
    if (insertErr?.code === "23505") return { ok: false, status: 409, error: "that swap was already sent" };
    if (insertErr && isMissingRelation(insertErr.code)) return { ok: false, status: 500, error: CHARACTERS_MIGRATION };
    if (insertErr) throw new Error(`generations insert: ${insertErr.message}`);
    rowId = id;

    // ── 6b. one-click: the LLM writes the prompt, onto the row ──
    if (writes) {
      // each picture's slot with its kind / label (the sheet's "kind ≠ slot" and extra lines)
      const w = await writeSwapPrompt({ key: llmKey, imageUrls: s.slots.map((x) => x.url), roles: s.slots.map(sheetPictureOf), task: task ?? "" });
      if (!w.ok) {
        const error = w.refused ? `Gemini refused to write the prompt: ${w.error}` : `The prompt could not be written: ${w.error}`;
        rowId = null;
        await failRow(admin, id, error);
        return {
          ok: false,
          status: w.refused ? 422 : w.status === 400 ? 400 : 502,
          error,
          generationId: id,
          ...(w.refused ? { refused: true } : {}),
        };
      }
      prompt = w.prompt.trim(); // as the prompt path trims what it is sent
      if (!prompt || prompt.length > MAX_SWAP_PROMPT_CHARS) {
        rowId = null;
        const error = `The prompt could not be written: Gemini's answer is ${prompt ? "over 20,000 characters" : "empty"}.`;
        await failRow(admin, id, error);
        return { ok: false, status: 502, error, generationId: id };
      }
      if (input.deadlineMs !== undefined && Date.now() - started > input.deadlineMs - SUBMIT_RESERVE_MS) {
        rowId = null;
        const error = "Writing the prompt took too long, so nothing was sent to RunPod. Press Generate again.";
        await failRow(admin, id, error);
        return { ok: false, status: 502, error, generationId: id };
      }
      workflow = graphFor(prompt);
      const written = { ...base, promptMeta: { geminiOutput: w.geminiOutput, usd: w.usd, model: w.model } };
      const { data: upd, error: updErr } = await admin
        .from("generations")
        .update({ prompt, params: written })
        .eq("id", id)
        .eq("status", "pending")
        .select("id");
      if (updErr) throw new Error(`generations update (the prompt): ${updErr.message}`);
      if (!upd?.length) {
        // settled meanwhile (the 15-minute orphan rule): it stays as it is, nothing is submitted
        rowId = null;
        return { ok: false, status: 409, error: "that swap was stopped before it reached RunPod", generationId: id };
      }
    }

    // ── 7. the submit ──
    const jobRef = await submitJob({ key: auth.key, endpoint: auth.endpoint }, { workflow: workflow as SwapGraph, r2_prefix: r2Prefix }, { webhook: runpodWebhookUrl(id) });

    // ── 8. the stamp ──
    const stamp = () => admin.from("generations").update({ provider_job_id: jobRef, status: "processing" }).eq("id", id);
    let { error: stampErr } = await stamp();
    if (stampErr) ({ error: stampErr } = await stamp());
    if (stampErr) {
      // the job IS running (and billed): never mark this row failed
      rowId = null;
      console.error(`swap: job ${jobRef} submitted, but row ${id} could not record it: ${stampErr.message}`);
      return {
        ok: false,
        status: 500,
        error: `The swap was submitted to RunPod (job ${jobRef}) but could not be recorded: ${stampErr.message}`,
        generationId: id,
      };
    }
    return { ok: true, generationId: id, jobRef, seed, usd };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (rowId) {
      await failRow(admin, rowId, message);
      return { ok: false, status: 502, error: message, generationId: rowId };
    }
    // nothing written: RunPod not configured (the message names the variable), a database read
    return { ok: false, status: 500, error: message };
  }
}
