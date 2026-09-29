// Bulk › Photos (docs/BULK_SWAP.md) — the two routes' cores, SERVER ONLY: createSwapBatch
// (POST /api/bulk/batch-swap) and submitSwapItem (POST /api/bulk/generate-swap). The route files
// only authenticate and answer; everything else is here, on the caller's service-role client, so
// the offline harness (opus5-changes/2026-09-29-swap/bulk-i/) runs it against a fake database.
// Each returns { status, body } — the route answers exactly that.
//
// createSwapBatch — nothing is spent here. Checks before any write, each a refusal in the words
// the user reads: swap configured (RunPod + the prompt writer; 500 naming the variable) · the
// body's shapes as POST /api/swap reads them (refAssets, outfitId, extraUrls; 400) · the
// character the user's (404) · 1–50 photos, every one our storage (400, named) · the pictures
// (resolveSwapSlots with refAssets / outfitId / extraUrls exactly as POST /api/swap — its words,
// 400) · the notes ≤ 2 000 · steps / batch / seed (startSwapJob's ranges: the graph on a stand-in
// prompt; the batch — 1–3 images per photo, swapBatchRefusal: cap3 2026-09-29, ×4 ran past the
// worker's 900 s — is checked first, with the body's shapes, before anything is read). Then the batch row (status "preparing", params = SwapBatchParams with the resolved
// pictures as a SNAPSHOT) and one bulk_items row per photo (status "captioned" = ready to submit,
// prompt null). No items → no batch.
// Per photo (bulk-l, 2026-09-29 — R8's per-clip looks for photos): `photos[i].overrides = { outfitId?,
// task? }` — outfitId absent = the batch's clothing, null = none for this photo, an id = that wardrobe
// outfit of the user's (every id named read in ONE query, like batch-wan's resolveClipLooks; else 400
// "Photo n: That outfit is not in your wardrobe."); task absent = the batch's notes, a string ≤ 2 000 =
// this photo's. The item stores `params.overrides = { outfitId?, clothingUrl?, task? }` — the outfit's
// picture resolved at create, a snapshot like the batch's refs. Checked before anything is written.
//
// submitSwapItem — one photo → one swap, through startSwapJob's one-click path (Gemini writes the
// prompt from the batch's Notes, then RunPod). generate-wan's structure and its CLAIM, identical
// (2026-09-26, batch b85b73d2): the user's swap item (400 / 404) · batch not cancelled (409) · an
// item whose generation is pending / processing / completed → { generationId, skipped: true } ·
// swap configured (500 { error, notConfigured: true } — before the claim, so no photo is blamed;
// the engine stops with the message) · a live generation for this item not yet linked (created
// within CLAIM_TTL) → { generationId, skipped: true } · ONE conditional UPDATE claims the item
// (params.submitClaim = now, only while generation_id is the one read and no fresh claim exists);
// the loser answers { skipped: true, claimed: true } · startSwapJob with the batch's snapshot
// (refAssets = its ids, refsOverride = its URLs, clothing and extras included), its steps / batch
// / LUT / megapixels, the batch seed or null (startSwapJob rolls a random one, seedRandom), and the
// bulk link (batch_id + params.bulk). The item's own notes win over the batch's task, its own
// clothing (a picture, or none) over the batch's (through refsOverride — swapItemEffective). Success → the item links generation_id, stores the seed that
// ran (params.seed — the last successful submit's; the row's params.swap.seed is the truth for
// each attempt), the batch goes preparing → running → { generationId, jobRef, seed, usd }. A
// refusal / failure → bulk_items.error "submit: <error>" (+ the generation it wrote, if any) and
// startSwapJob's status — but a 409 from it becomes 502: 409 means "batch cancelled" to the engine.
// Every exit after the claim drops params.submitClaim.

import type { SupabaseClient } from "@supabase/supabase-js";
import { BULK_WAN_MIGRATION, isMissingColumn } from "@/lib/bulkWan";
import {
  MAX_SWAP_PHOTOS,
  loadSwapItem,
  swapItemEffective,
  type SwapBatchParams,
  type SwapItemOverrides,
  type SwapItemParams,
} from "@/lib/bulkSwap";
import { ownsCharacter } from "@/lib/charactersServer";
import { isOwnStorageUrl } from "@/lib/media";
import { openrouterKeySet } from "@/lib/openrouter";
import { RunPodConfigError, assertSwapReady } from "@/lib/runpod";
import { SWAP_DEFAULTS, SwapGraphError, buildSwapGraph, swapBatchRefusal } from "@/lib/swapGraph";
import { SWAP_TASK_MAX } from "@/lib/swapPrompt";
import { parseRefAssets, resolveSwapSlots } from "@/lib/swapSlots";
import { startSwapJob } from "@/lib/swapStart";
import type { WardrobeItem } from "@/lib/wardrobe";
import { listWardrobeItemsByIds } from "@/lib/wardrobeServer";

/** What a route answers: NextResponse.json(body, { status }). */
export type RouteAnswer = { status: number; body: Record<string, unknown> };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const answer = (status: number, body: Record<string, unknown>): RouteAnswer => ({ status, body });
const bad = (error: string): RouteAnswer => answer(400, { error });
const MAX_NAME = 200; // a photo's display name (batch-wan's clip-name cap)

/** generate-swap's maxDuration: the one-click path runs Gemini (≈ 20 s, one retry) + the submit */
export const GENERATE_SWAP_MAX_DURATION_S = 300;
/** a claim (and an unlinked live generation) older than one function lifetime is a dead request's */
const CLAIM_TTL_MS = GENERATE_SWAP_MAX_DURATION_S * 1000;

/** RunPod and the prompt writer configured? The message names the missing variable; null = ready. */
function swapConfigError(): string | null {
  try {
    assertSwapReady();
  } catch (e) {
    if (e instanceof RunPodConfigError) return e.message;
    throw e;
  }
  return openrouterKeySet() ? null : "the swap prompt writer is not configured: OPENROUTER_API_KEY is not set";
}

/** One photo's overrides as the body gives them (not resolved yet): outfitId absent = the batch's,
 *  null = none, a non-empty string = a wardrobe id; task absent = the batch's, a string = its own. */
export type SwapPhotoLook = { outfitId?: string | null; task?: string };

/** `photos[i].overrides` of /api/bulk/batch-swap → each photo's look, or the 400 message ("Photo n:
 *  …" — the grid's p-00n, a name may repeat). Absent / null `overrides` = none. Pure. */
export function readPhotoLooks(photos: readonly Obj[]): { ok: true; looks: SwapPhotoLook[] } | { ok: false; error: string } {
  const looks: SwapPhotoLook[] = [];
  for (const [i, p] of photos.entries()) {
    const at = `Photo ${i + 1}`;
    const o = p.overrides;
    if (o === undefined || o === null) {
      looks.push({});
      continue;
    }
    if (!isObj(o)) return { ok: false, error: `${at}: the overrides must be an object.` };
    const look: SwapPhotoLook = {};
    if (o.outfitId !== undefined) {
      if (o.outfitId !== null && (typeof o.outfitId !== "string" || !o.outfitId)) {
        return { ok: false, error: `${at}: that outfit must be a wardrobe id or null.` };
      }
      look.outfitId = o.outfitId as string | null;
    }
    if (o.task !== undefined) {
      if (typeof o.task !== "string") return { ok: false, error: `${at}: the notes must be text.` };
      if (o.task.length > SWAP_TASK_MAX) {
        return { ok: false, error: `${at}: the notes are ${o.task.length.toLocaleString("en-US")} characters; swap takes at most 2,000.` };
      }
      look.task = o.task;
    }
    looks.push(look);
  }
  return { ok: true, looks };
}

/** The looks → each item's `params.overrides` (undefined = none), against the user's wardrobe items
 *  of ONE read (`items` = the user's own only): an id that is not the user's OUTFIT → 400 "Photo n:
 *  That outfit is not in your wardrobe."; its picture off our storage → 400 "Photo n: The outfit
 *  picture is not in our storage." Pure. */
export function resolvePhotoLooks(
  looks: readonly SwapPhotoLook[],
  items: readonly WardrobeItem[],
): { ok: true; overrides: (SwapItemOverrides | undefined)[] } | { ok: false; error: string } {
  const byId = new Map(items.map((it) => [it.id.toLowerCase(), it]));
  const out: (SwapItemOverrides | undefined)[] = [];
  for (const [i, look] of looks.entries()) {
    const at = `Photo ${i + 1}`;
    const ov: SwapItemOverrides = {};
    if (look.outfitId === null) ov.outfitId = null;
    else if (typeof look.outfitId === "string") {
      const it = byId.get(look.outfitId.toLowerCase());
      if (!it || it.kind !== "outfit") return { ok: false, error: `${at}: That outfit is not in your wardrobe.` };
      if (!isOwnStorageUrl(it.url)) return { ok: false, error: `${at}: The outfit picture is not in our storage.` };
      ov.outfitId = it.id;
      ov.clothingUrl = it.url;
    }
    if (typeof look.task === "string") ov.task = look.task;
    out.push(Object.keys(ov).length ? ov : undefined);
  }
  return { ok: true, overrides: out };
}

/** absent / null → undefined; a number → it; anything else → false (the caller answers 400) */
function optNumber(v: unknown): number | undefined | false {
  if (v === undefined || v === null) return undefined;
  return typeof v === "number" && Number.isFinite(v) ? v : false;
}

/** POST /api/bulk/batch-swap's core (see the header). */
export async function createSwapBatch(admin: SupabaseClient, userId: string, raw: unknown): Promise<RouteAnswer> {
  const body: Obj = isObj(raw) ? raw : {};

  // ── swap configured: a batch that cannot run is never created ────────────
  const cfg = swapConfigError();
  if (cfg) return answer(500, { error: cfg });

  // ── the body's shapes, as POST /api/swap reads them ──────────────────────
  const refAssets = parseRefAssets(body.refAssets);
  if (refAssets === false) return bad("refAssets must be an object of up to 3 picture ids (face, body, expressions).");
  const outfitId = body.outfitId;
  if (outfitId !== undefined && outfitId !== null && typeof outfitId !== "string") return bad("outfitId must be text.");
  const extraUrls = body.extraUrls;
  if (extraUrls !== undefined && extraUrls !== null && !(Array.isArray(extraUrls) && extraUrls.every((u) => typeof u === "string"))) {
    return bad("extraUrls must be a list of URLs.");
  }
  // the batch (1–3 images per photo): a ×4 would fail every photo at the worker's 900 s
  const batchBody = optNumber(body.batch);
  if (batchBody === false) return bad("batch must be a number.");
  const batchRefusal = batchBody === undefined ? null : swapBatchRefusal(batchBody);
  if (batchRefusal) return bad(batchRefusal);

  // ── the character: the user's own ─────────────────────────────────────────
  const characterId = typeof body.characterId === "string" ? body.characterId : "";
  if (!(await ownsCharacter(admin, userId, characterId))) return answer(404, { error: "character not found" });

  // ── the photos ───────────────────────────────────────────────────────────
  const photos: Obj[] = Array.isArray(body.photos) ? body.photos.map((p) => (isObj(p) ? p : {})) : [];
  if (!photos.length) return bad("A photos batch needs at least one photo.");
  if (photos.length > MAX_SWAP_PHOTOS) return bad(`Photo batches take at most ${MAX_SWAP_PHOTOS} photos.`);
  const names = photos.map((p) => (typeof p.name === "string" && p.name.trim() ? p.name.slice(0, MAX_NAME) : undefined));
  const label = (i: number) => (names[i] ? `"${names[i]}"` : `Photo ${i + 1}`);
  for (const [i, p] of photos.entries()) {
    if (!isOwnStorageUrl(p.url)) return bad(`${label(i)} must be one of your uploaded files.`);
  }
  // each photo's own clothing / notes: their shapes now, the wardrobe read below
  const looksRead = readPhotoLooks(photos);
  if (!looksRead.ok) return bad(looksRead.error);

  // ── the pictures: resolveSwapSlots exactly as POST /api/swap (the first photo stands as the
  //    canvas — every photo was checked above, and the rest of the slots are the same for all) ──
  const resolved = await resolveSwapSlots(admin, userId, {
    characterId,
    canvasUrl: photos[0].url,
    outfitId: typeof outfitId === "string" ? outfitId : null,
    ...(Array.isArray(extraUrls) ? { extraUrls: extraUrls as string[] } : {}),
    ...(refAssets ? { refAssets } : {}),
  });
  if (!resolved.ok) return bad(resolved.error);
  const s = resolved.value;

  // ── the notes and the numbers (startSwapJob's limits) ────────────────────
  const task = body.task ?? "";
  if (typeof task !== "string") return bad("The notes must be text.");
  if (task.length > SWAP_TASK_MAX) {
    return bad(`The notes are ${task.length.toLocaleString("en-US")} characters; swap takes at most 2,000.`);
  }
  const seedIn = optNumber(body.seed);
  const batchIn = optNumber(body.batch);
  const stepsIn = optNumber(body.steps);
  if (seedIn === false) return bad("seed must be a number.");
  if (batchIn === false) return bad("batch must be a number.");
  if (stepsIn === false) return bad("steps must be a number.");
  const seed = seedIn ?? null;
  const steps = stepsIn ?? SWAP_DEFAULTS.steps;
  const batch = batchIn ?? SWAP_DEFAULTS.batch;
  const lutStrength = SWAP_DEFAULTS.lutStrength;
  const megapixels = SWAP_DEFAULTS.megapixels;
  try {
    // the ranges, as startSwapJob checks them on the one-click path: the graph on a stand-in
    // prompt (a random seed per photo stands in as 0)
    buildSwapGraph({
      canvasUrl: s.canvasUrl,
      headUrl: s.refs.head,
      bodyUrl: s.refs.body,
      expressionsUrl: s.refs.expressions,
      extraUrls: s.graphExtras.urls,
      extraLabels: s.graphExtras.labels,
      prompt: "·",
      seed: seed ?? 0,
      batch,
      steps,
      lutStrength,
      megapixels,
    });
  } catch (e) {
    if (e instanceof SwapGraphError) return bad(`${e.message.charAt(0).toUpperCase()}${e.message.slice(1)}.`);
    throw e;
  }

  // ── each photo's own outfit: every id named, in ONE read of the user's wardrobe ──
  const lookIds = [...new Set(looksRead.looks.map((l) => l.outfitId).filter((x): x is string => typeof x === "string"))];
  const lookItems = lookIds.length ? await listWardrobeItemsByIds(admin, userId, lookIds) : [];
  const looks = resolvePhotoLooks(looksRead.looks, lookItems);
  if (!looks.ok) return bad(looks.error);

  // ── write: the batch, then its items (no items → no batch) ───────────────
  const n = photos.length;
  const params: SwapBatchParams = {
    kind: "swap",
    characterId: s.character.id,
    characterName: s.character.name,
    refs: {
      head: s.refs.head,
      body: s.refs.body,
      expressions: s.refs.expressions,
      ...(s.refs.clothing ? { clothing: s.refs.clothing } : {}),
      ...(s.refs.extras?.length ? { extras: [...s.refs.extras] } : {}),
    },
    refAssets: { ...s.refAssetIds },
    outfitId: s.outfitId,
    task,
    steps,
    batch: batch as SwapBatchParams["batch"],
    seed,
    lutStrength,
    megapixels,
    costPerItem: 0,
    photos: n,
  };
  const { data: row, error: batchErr } = await admin
    .from("bulk_batches")
    .insert({
      user_id: userId,
      name: n === 1 && names[0] ? names[0] : `${n} photos`,
      total: n,
      status: "preparing",
      params,
    })
    .select("id")
    .single();
  if (batchErr || !row) throw new Error(`bulk_batches insert: ${batchErr?.message ?? "no row"}`);
  const batchId = (row as { id: string }).id;

  const size = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v) : null);
  const { error: itemsErr } = await admin.from("bulk_items").insert(
    photos.map((p, i) => {
      const width = size(p.width);
      const height = size(p.height);
      const ov = looks.overrides[i];
      const ip: SwapItemParams = {
        ...(names[i] !== undefined ? { name: names[i] } : {}),
        ...(width !== null ? { width } : {}),
        ...(height !== null ? { height } : {}),
        ...(ov ? { overrides: ov } : {}),
      };
      return {
        batch_id: batchId,
        user_id: userId,
        idx: i,
        source_url: p.url as string,
        width,
        height,
        status: "captioned",
        prompt: null,
        params: ip,
      };
    }),
  );
  if (itemsErr) {
    await admin.from("bulk_batches").delete().eq("id", batchId);
    if (isMissingColumn(itemsErr.code)) return answer(500, { error: BULK_WAN_MIGRATION });
    throw new Error(`bulk_items insert: ${itemsErr.message}`);
  }
  return answer(200, { batchId, total: n });
}

/** POST /api/bulk/generate-swap's core (see the header). `budgetMs` = what startSwapJob may still
 *  take (the route's budget less what has passed since its request began). */
export async function submitSwapItem(
  admin: SupabaseClient,
  userId: string,
  raw: unknown,
  opts: { budgetMs: number },
): Promise<RouteAnswer> {
  const began = Date.now();
  const found = await loadSwapItem(admin, userId, isObj(raw) ? raw.itemId : undefined);
  if (!found.ok) return answer(found.status, { error: found.error });
  const { item, batch } = found;
  const p: SwapItemParams = item.params ?? {};
  // what every write after the claim stores: the params as read, minus any claim (ours, or a dead
  // request's stale one)
  const base: SwapItemParams = { ...p };
  delete base.submitClaim;
  const bp = batch.params;

  // idempotent re-run: a live or finished generation is never sent again
  if (item.generation_id) {
    const { data: gen } = await admin
      .from("generations")
      .select("id, status")
      .eq("id", item.generation_id)
      .maybeSingle();
    if (gen && ["pending", "processing", "completed"].includes((gen as { status: string }).status)) {
      return answer(200, { generationId: (gen as { id: string }).id, skipped: true });
    }
    // failed → fall through and submit again
  }

  // swap configured — before the claim: every photo would fail the same way, so none is blamed
  const cfg = swapConfigError();
  if (cfg) return answer(500, { error: cfg, notConfigured: true });

  let claimed = false;
  const failed = async (status: number, error: string, generationId?: string, extra: Record<string, unknown> = {}) => {
    const { error: writeErr } = await admin
      .from("bulk_items")
      .update({
        error: `submit: ${error}`,
        ...(generationId ? { generation_id: generationId } : {}),
        // the claim goes with the failure, so an immediate Retry can take the photo again
        ...(claimed ? { params: base } : {}),
      })
      .eq("id", item.id);
    if (writeErr) console.error(`generate-swap: item ${item.id} could not record its failure: ${writeErr.message}`);
    return answer(status, { error, ...(generationId ? { generationId } : {}), ...extra });
  };

  const now = Date.now();
  const claimIso = new Date(now).toISOString();
  const staleIso = new Date(now - CLAIM_TTL_MS).toISOString();

  // second belt: a live generation for this photo the item does not link yet = another request
  // is submitting it, or submitted it and died before the link (that job runs, billed)
  const { data: live, error: liveErr } = await admin
    .from("generations")
    .select("id")
    .eq("batch_id", batch.id)
    .eq("params->bulk->>itemId", item.id)
    .in("status", ["pending", "processing"])
    .gte("created_at", staleIso)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (liveErr) return answer(500, { error: `generations read: ${liveErr.message}` });
  if (live) return answer(200, { generationId: (live as { id: string }).id, skipped: true });

  // the claim: one conditional UPDATE — the link unchanged since the read and no fresh claim.
  // ISO strings from toISOString compare correctly as text.
  const claim = admin
    .from("bulk_items")
    .update({ params: { ...base, submitClaim: claimIso } })
    .eq("id", item.id)
    .or(`params->>submitClaim.is.null,params->>submitClaim.lt."${staleIso}"`);
  const { data: won, error: claimErr } = await (item.generation_id
    ? claim.eq("generation_id", item.generation_id)
    : claim.is("generation_id", null)
  ).select("id");
  if (claimErr) return answer(500, { error: `bulk_items claim: ${claimErr.message}` });
  if (!won || won.length === 0) return answer(200, { skipped: true, claimed: true });
  claimed = true;

  // the photo's own notes / clothing win over the batch's (absent = the batch's)
  const eff = swapItemEffective(p, {
    task: typeof bp.task === "string" ? bp.task : "",
    clothing: bp.refs.clothing ?? null,
    outfitId: bp.outfitId ?? null,
  });

  let started: Awaited<ReturnType<typeof startSwapJob>>;
  try {
    started = await startSwapJob(admin, userId, {
      characterId: bp.characterId,
      canvasUrl: item.source_url,
      task: eff.task,
      seed: bp.seed ?? null,
      batch: bp.batch,
      steps: bp.steps,
      lutStrength: bp.lutStrength,
      megapixels: bp.megapixels,
      // the snapshot: its ids first, its URLs where a picture was removed since; the clothing (the
      // photo's own snapshot, else the batch's) and extras as URLs (a character or wardrobe edited
      // since never changes the batch)
      refAssets: { ...bp.refAssets },
      refsOverride: {
        head: bp.refs.head,
        body: bp.refs.body,
        expressions: bp.refs.expressions,
        clothing: eff.clothing,
        outfitId: eff.outfitId,
        extras: bp.refs.extras ?? [],
      },
      bulk: { batchId: batch.id, itemId: item.id, idx: item.idx },
      deadlineMs: Math.max(0, opts.budgetMs - (Date.now() - began)),
    });
  } catch (err) {
    // a throw past startSwapJob's own handling: release the photo, then answer as before
    const { error: releaseErr } = await admin.from("bulk_items").update({ params: base }).eq("id", item.id);
    if (releaseErr) console.error(`generate-swap: item ${item.id} could not release its claim: ${releaseErr.message}`);
    throw err;
  }
  if (!started.ok) {
    // startSwapJob's 409 ("stopped before it reached RunPod") must never read as "batch cancelled"
    const status = started.status === 409 ? 502 : started.status;
    return failed(status, started.error, started.generationId, started.refused ? { refused: true } : {});
  }
  const { generationId, jobRef, seed, usd } = started;

  // the link drops the claim (base, never p) and stores the seed that ran
  const link = () =>
    admin
      .from("bulk_items")
      .update({ generation_id: generationId, error: null, params: { ...base, seed } })
      .eq("id", item.id);
  let { error: linkErr } = await link();
  if (linkErr) ({ error: linkErr } = await link());
  if (linkErr) console.error(`generate-swap: item ${item.id} could not link generation ${generationId}: ${linkErr.message}`);

  // the first submit flips the batch out of "preparing" (idempotent)
  await admin.from("bulk_batches").update({ status: "running" }).eq("id", batch.id).eq("status", "preparing");

  return answer(200, { generationId, jobRef, seed, usd });
}
