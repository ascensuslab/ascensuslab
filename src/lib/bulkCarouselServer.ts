// Bulk › Carousels (docs/BULK_CAROUSELS.md) — the two routes' cores, SERVER ONLY: createCarouselBatch
// (Bulk's batch-carousel route) and submitCarouselItem (its generate-carousel route — both retired in U8, the MCP's carousel batch tools call these cores). The route
// files only authenticate and answer; everything else is here, on the caller's service-role client, so
// scripts/carousel-bulk-golden.mts runs it against a fake database. Each returns { status, body } — the
// route answers exactly that. Nothing here is paid: the only paid steps are startCarousel's (the
// Studio's core, docs/CAROUSELS.md "In the app") — one Gemini reading per photo (app spend) and one
// Nano Banana edit per slide on the user's own Atlas key.
//
// createCarouselBatch — nothing is spent here. Checks before any write, each a refusal in the words the
// user reads: the slide plan
// (readPlan: 1–4 distinct styles, 1–6 poses per style, optionally one count per style) · the character the user's (404) · its face
// picture — the body's faceAssetId must be this character's face asset, else its ★ face; none → 400
// "{Name} has no face picture" · 1–50 photos, every one a file in the user's own folders on our storage
// (ownStoragePathError — startCarousel's own rule, so no photo is refused later for it), named · the
// same photo twice, named (startCarousel answers 409 to a second carousel of a photo in flight) · the
// user's active Atlas key (428 no_atlas_key) and OpenRouter key (the reader's — 428 no_openrouter_key, PK1 2026-10-30;
// it was a 500 naming the app's env key) — a batch that cannot run is never created. Then the batch
// row (status "preparing", params = CarouselBatchParams with the face resolved ONCE) and one bulk_items
// row per photo (status "captioned" = ready, prompt null). No items → no batch.
// OF1 (2026-11-05 — storageOwners.ts): "the user's own folders" = the account's id or one of its OWNER-ID SET (a photo
// moved into the team keeps its former account's id in its key): createCarouselBatch's 4th parameter `ownerIds` (from the
// caller's ctx — never the body); submitCarouselItem's `opts.ownerIds`, else read ONCE per submit (ownerIdsOf, before the
// claim; unread → 503 in words, nothing claimed) — handed to startCarousel with the item's photo.
//
// submitCarouselItem — one photo → one carousel, through startCarousel with the batch link. generate-
// swap's structure and its CLAIM (generate-wan's, 2026-09-26): the user's carousel item (400 / 404) ·
// batch not cancelled (409) · the item's carousel is alive — the linked row is a carousel's slide and
// ANY slide of that carousel is pending / processing / completed → { generationId, skipped: true } (a
// carousel whose slides ALL failed — the reading refused, every slide declined twice — is sent again) ·
// the reader's OpenRouter key and the active Atlas key (428 { noKey, provider }) — both before
// the claim: every photo would be refused the same way, so none is blamed · the second belt: a live
// carousel of this item not linked yet (live by the settle's clock — wanSettle) → skipped; one older
// than a request's lifetime (CLAIM_TTL) is a dead request's and is ADOPTED (its first slide linked: a
// resend would be startCarousel's 409) · ONE conditional UPDATE claims the item; the loser answers
// { skipped: true, claimed: true } · startCarousel({ ids: one fresh uuid per planned slide, photoUrl:
// source_url, the batch's character / face / plan }, bulk { batchId, itemId, idx }). Its answers:
//   ok → the item links the carousel's FIRST slide row (every slide row carries batch_id + params.bulk),
//        batch preparing → running → { generationId, generationIds, carouselId, usd };
//        every slide failed with Atlas's key refusal → as the refusal below;
//   428 (the key went between the reads) → claim released, nothing blamed → 428 { noKey };
//   428 no_openrouter_key (the reader's key went meanwhile) → released → 428 { noKey, provider: "openrouter" };
//   a key Atlas refuses ("Atlas refused the key …") → released, the photo NOT blamed and NOT linked →
//        502 { error, keyRefused: true, generationIds } (the engine stops with the words);
//   409 (this photo + character already in flight — the Studio, another batch) → 502 with the words
//        (409 means "batch cancelled" to the engine);
//   the reading failed (422 / 502 with the rows written, all failed "Couldn't read the photo …") and
//        anything else → bulk_items.error "submit: <error>" (+ the first slide row, when rows were
//        written: the row shows the reason) and startCarousel's status.
// Every exit after the claim drops params.submitClaim; a throw releases it and rethrows.

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getActiveAtlasKey } from "@/lib/atlasKeyStore";
import { getActiveProviderKey } from "@/lib/providerKeyStore";
import { BULK_WAN_MIGRATION, isMissingColumn } from "@/lib/bulkWan";
import {
  MAX_CAROUSEL_PHOTOS,
  loadCarouselItem,
  type CarouselBatchParams,
  type CarouselItemParams,
} from "@/lib/bulkCarousel";
import {
  DEFAULT_PLAN,
  copyPlan,
  readCarouselParams,
  readPlan,
  slideCount,
  type CarouselCounts,
  type CarouselPlan,
  type CarouselStyle,
} from "@/lib/carousel/types";
import { defaultAsset } from "@/lib/characters";
import { getCharacterForUser } from "@/lib/charactersServer";
import { OWNER_IDS_UNREAD, OwnerIdsUnread, ownerIdsOf } from "@/lib/storageOwners";
import { ownStoragePathError } from "@/lib/upscaleStart";
import { ATLAS_ORPHAN_MS, ATLAS_TIMEOUT_MS, WAN_JOB_PREFIX } from "@/lib/wanSettle";

/** What a route answers: NextResponse.json(body, { status }). */
export type RouteAnswer = { status: number; body: Record<string, unknown> };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const answer = (status: number, body: Record<string, unknown>): RouteAnswer => ({ status, body });
const bad = (error: string): RouteAnswer => answer(400, { error });
const MAX_NAME = 200; // a photo's display name (batch-wan's clip-name cap)

/** generate-carousel's maxDuration: the reading (≈ 10–20 s, one retry) + the uploads + up to 20 submits */
export const GENERATE_CAROUSEL_MAX_DURATION_S = 300;
/** a claim (and an unlinked live carousel) older than one function lifetime is a dead request's */
const CLAIM_TTL_MS = GENERATE_CAROUSEL_MAX_DURATION_S * 1000;

/** The words the user reads. */
export const CAROUSEL_BULK_WORDS = {
  noKey: "no_atlas_key",
  /** PK1: the reader's key (the user's own OpenRouter key) */
  noLlmKey: "no_openrouter_key",
  badPlan: "Pick 1 to 4 styles (now, big, moment, pro) and 1 to 6 poses per style.",
  noCharacter: "character not found",
  noPhotos: "A carousels batch needs at least one photo.",
  tooMany: `Carousel batches take at most ${MAX_CAROUSEL_PHOTOS} photos.`,
} as const;
const notHerFace = (name: string) => `That face picture isn't ${name}'s`;
const noFace = (name: string) => `${name} has no face picture`;

// ── startCarousel's boundary (src/lib/carousel/start.ts, Slice A2) ──────────
/** What startCarousel takes (PLAN.md "POST /api/carousel" — the Studio's route until U8 — + the bulk link). */
export type StartCarouselInput = {
  body: { ids: string[]; photoUrl: string; characterId: string; faceAssetId?: string; styles: CarouselStyle[]; perStyle: number; counts?: CarouselCounts };
  deadlineMs?: number;
  bulk?: { batchId: string; itemId: string; idx: number };
  extraParams?: Record<string, unknown>;
  /** OF1: the account's owner-id set the photo is checked against (storageOwners); absent = [userId] */
  ownerIds?: readonly string[];
};
/** What startCarousel answers (`jobs` = the rows as the feed's Job — read here only for status / error). */
export type StartCarouselResult =
  | { ok: true; carouselId: string; generationIds: string[]; usd: number; jobs: readonly unknown[] }
  | { ok: false; status: number; error: string; generationIds?: string[] };
export type StartCarouselFn = (admin: SupabaseClient, userId: string, input: StartCarouselInput) => Promise<StartCarouselResult>;

/** The real one, loaded on first use (the golden passes its own — no Gemini, no Atlas, no sharp). */
const realStart: StartCarouselFn = async (admin, userId, input) => {
  const { startCarousel } = await import("@/lib/carousel/start");
  return startCarousel(admin, userId, input);
};

// ── the photos (pure) ───────────────────────────────────────────────────────
/** One photo as the batch takes it (the body's, checked). */
export type CarouselPhotoIn = { url: string; name?: string; width?: number; height?: number };

/** `photos` of a carousel batch's create → the checked photos, or the 400's words: 1–50 · every photo a
 *  file in THIS account's own folders on our storage (`owner`: its id, or its owner-id set — OF1) (named: its name in
 *  quotes, else "Photo n") · the same URL twice (named). Bad sizes are dropped; names cut to 200. Pure. */
export function readCarouselPhotos(raw: unknown, owner: string | readonly string[]): { ok: true; photos: CarouselPhotoIn[] } | { ok: false; error: string } {
  const list: Obj[] = Array.isArray(raw) ? raw.map((p) => (isObj(p) ? p : {})) : [];
  if (!list.length) return { ok: false, error: CAROUSEL_BULK_WORDS.noPhotos };
  if (list.length > MAX_CAROUSEL_PHOTOS) return { ok: false, error: CAROUSEL_BULK_WORDS.tooMany };
  const pos = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v) : undefined);
  const photos: CarouselPhotoIn[] = list.map((p) => {
    const name = typeof p.name === "string" && p.name.trim() ? p.name.slice(0, MAX_NAME) : undefined;
    const width = pos(p.width);
    const height = pos(p.height);
    return {
      url: typeof p.url === "string" ? p.url.trim() : "",
      ...(name !== undefined ? { name } : {}),
      ...(width !== undefined ? { width } : {}),
      ...(height !== undefined ? { height } : {}),
    };
  });
  const label = (i: number) => (photos[i].name ? `"${photos[i].name}"` : `Photo ${i + 1}`);
  const seen = new Map<string, number>();
  for (const [i, p] of photos.entries()) {
    if (!p.url || ownStoragePathError(p.url, owner)) return { ok: false, error: `${label(i)} must be one of your own files.` };
    const first = seen.get(p.url);
    if (first !== undefined) {
      return { ok: false, error: `${label(i)} is in the batch twice (photos ${first + 1} and ${i + 1}) — each photo makes one carousel.` };
    }
    seen.set(p.url, i);
  }
  return { ok: true, photos };
}

/** The Atlas start's words for a key refused at the submit (401 / 403) — the batch stops, no photo is blamed. Pure.
 *  2026-10-06 (docs/MODELS.md §3 E): the words are `The key "<name>" was refused (HTTP …)`; rows failed before keep
 *  the older `Atlas refused the key "<name>"`, so both match. (Lived in Bulk › Upscale's server core until Bulk was
 *  retired — Hairline U8, 2026-10-13.) */
export const isKeyRefusal = (error: string): boolean => /^(?:The key ".*" was refused \(HTTP |Atlas refused the key ")/.test(error);

// ── a carousel batch's create ────────────────────────────────────────────────
/** A carousel batch's create (see the header; the MCP's create_carousel_batch). Body `{ characterId, faceAssetId?, plan:
 *  { styles, perStyle }, photos: [{ url, name?, width?, height? }] }` → 200 { batchId, total }. `ownerIds` (OF1) = the
 *  account's owner-id set the photos are checked against — from the caller's ctx, never the body; absent = [userId]. */
export async function createCarouselBatch(admin: SupabaseClient, userId: string, raw: unknown, ownerIds?: readonly string[]): Promise<RouteAnswer> {
  const body: Obj = isObj(raw) ? raw : {};

  // ── the plan ─────────────────────────────────────────────────────────────
  const plan = readPlan(body.plan);
  if (!plan) return bad(CAROUSEL_BULK_WORDS.badPlan);

  // ── the character, the user's own, and its face picture ──────────────────
  const characterId = typeof body.characterId === "string" ? body.characterId : "";
  const c = await getCharacterForUser(admin, userId, characterId);
  if (!c) return answer(404, { error: CAROUSEL_BULK_WORDS.noCharacter });
  const faces = c.assets?.face ?? [];
  let face = null as (typeof faces)[number] | null;
  if (body.faceAssetId !== undefined && body.faceAssetId !== null && body.faceAssetId !== "") {
    const want = typeof body.faceAssetId === "string" ? body.faceAssetId.toLowerCase() : "";
    face = faces.find((a) => a.id.toLowerCase() === want) ?? null;
    if (!face) return bad(notHerFace(c.name));
  } else {
    face = defaultAsset(c, "face");
  }
  if (!face) return bad(noFace(c.name));

  // ── the photos ───────────────────────────────────────────────────────────
  const read = readCarouselPhotos(body.photos, ownerIds ?? userId);
  if (!read.ok) return bad(read.error);
  const { photos } = read;

  // ── the keys: a batch that cannot run is never created ───────────────────
  const keyRefusal = await missingKeys(admin, userId);
  if (keyRefusal) return keyRefusal;

  // ── write: the batch, then its items (no items → no batch) ───────────────
  const n = photos.length;
  const params: CarouselBatchParams = {
    kind: "carousel",
    characterId: c.id,
    characterName: c.name,
    faceAssetId: face.id,
    faceUrl: face.url,
    plan: copyPlan(plan),
    costPerItem: 0,
    photos: n,
  };
  const { data: row, error: batchErr } = await admin
    .from("bulk_batches")
    .insert({
      user_id: userId,
      name: n === 1 && photos[0].name ? photos[0].name : `${n} photos`,
      total: n,
      status: "preparing",
      params,
    })
    .select("id")
    .single();
  if (batchErr || !row) throw new Error(`bulk_batches insert: ${batchErr?.message ?? "no row"}`);
  const batchId = (row as { id: string }).id;

  const { error: itemsErr } = await admin.from("bulk_items").insert(
    photos.map((p, i) => {
      const ip: CarouselItemParams = {
        ...(p.name !== undefined ? { name: p.name } : {}),
        ...(p.width !== undefined ? { width: p.width } : {}),
        ...(p.height !== undefined ? { height: p.height } : {}),
      };
      return {
        batch_id: batchId,
        user_id: userId,
        idx: i,
        source_url: p.url,
        width: p.width ?? null,
        height: p.height ?? null,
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

// ── a photo's submit ─────────────────────────────────────────────────────────
/** A slide row of this item as the belt reads it. */
export type ItemSlideRow = { id: string; status: string; created_at: string; provider_job_id: string | null; params: unknown };

const LIVE = new Set(["pending", "processing"]);
/** A slide row the settle still counts as running: a prediction and ≤ 45 min old, or none yet and
 *  ≤ 15 min old (wanSettle fails the rest on its next sweep — upscale's liveItemRow rule). Pure. */
const liveBySettle = (r: ItemSlideRow, now: number): boolean => {
  if (!LIVE.has(r.status)) return false;
  const age = now - Date.parse(r.created_at);
  if (!(age <= ATLAS_TIMEOUT_MS)) return false;
  return (r.provider_job_id ?? "").startsWith(WAN_JOB_PREFIX) || age <= ATLAS_ORPHAN_MS;
};

/** The item's newest carousel with a slide still running (by the settle's clock), as `{ carouselId,
 *  firstId, createdAt }` — firstId = its lowest-idx slide row (the link), createdAt = its first row's
 *  insert. null = none. Pure. */
export function liveCarouselOf(rows: readonly ItemSlideRow[], now: number): { carouselId: string; firstId: string; createdAt: number } | null {
  const by = new Map<string, { rows: { id: string; idx: number; at: number }[]; live: boolean }>();
  for (const r of rows) {
    const cp = readCarouselParams(r.params);
    if (!cp) continue;
    const g = by.get(cp.id) ?? { rows: [], live: false };
    g.rows.push({ id: r.id, idx: cp.idx, at: Date.parse(r.created_at) });
    if (liveBySettle(r, now)) g.live = true;
    by.set(cp.id, g);
  }
  let best: { carouselId: string; firstId: string; createdAt: number } | null = null;
  for (const [carouselId, g] of by) {
    if (!g.live) continue;
    const first = [...g.rows].sort((a, b) => a.idx - b.idx)[0];
    const createdAt = Math.min(...g.rows.map((x) => x.at));
    if (!best || createdAt > best.createdAt) best = { carouselId, firstId: first.id, createdAt };
  }
  return best;
}

/** startCarousel's jobs all failed with Atlas's key refusal (the key is dead at Atlas — the photo is not
 *  to blame). Defensive: a job is read for `status` / `error` only. Pure. */
export function allKeyRefused(jobs: readonly unknown[]): string | null {
  if (!jobs.length) return null;
  let words: string | null = null;
  for (const j of jobs) {
    const o = isObj(j) ? j : {};
    const err = typeof o.error === "string" ? o.error : "";
    if (o.status !== "failed" || !isKeyRefusal(err)) return null;
    words ??= err;
  }
  return words;
}

/** The two keys a carousel runs on — the Atlas key (the slides) and the OpenRouter key (the reading, PK1) — → the 428
 *  answer for the first one missing, else null. */
async function missingKeys(admin: SupabaseClient, userId: string): Promise<RouteAnswer | null> {
  if (!(await getActiveAtlasKey(admin, userId))) return answer(428, { error: CAROUSEL_BULK_WORDS.noKey, noKey: true, provider: "atlas" });
  if (!(await getActiveProviderKey(admin, userId, "openrouter"))) {
    return answer(428, { error: CAROUSEL_BULK_WORDS.noLlmKey, noKey: true, provider: "openrouter" });
  }
  return null;
}

/** A photo's submit (see the header; the MCP's run_carousel_batch). `budgetMs` = what startCarousel may still
 *  take (the route's budget less what has passed since its request began); `start` = the golden's
 *  stand-in for startCarousel (absent = the real one); `ownerIds` (OF1) = the account's owner-id set the photo is
 *  checked against (the caller's ctx) — absent = read once here, before the claim. */
export async function submitCarouselItem(
  admin: SupabaseClient,
  userId: string,
  raw: unknown,
  opts: { budgetMs: number; start?: StartCarouselFn; ownerIds?: readonly string[] },
): Promise<RouteAnswer> {
  const began = Date.now();
  const found = await loadCarouselItem(admin, userId, isObj(raw) ? raw.itemId : undefined);
  if (!found.ok) return answer(found.status, { error: found.error });
  const { item, batch } = found;
  const p: CarouselItemParams = item.params ?? {};
  // what every write after the claim stores: the params as read, minus any claim (ours, or a dead
  // request's stale one)
  const base: CarouselItemParams = { ...p };
  delete base.submitClaim;
  const bp = batch.params;

  // idempotent re-run: a carousel with a slide alive or done is never sent again
  if (item.generation_id) {
    const { data: gen } = await admin
      .from("generations")
      .select("id, status, params")
      .eq("id", item.generation_id)
      .maybeSingle();
    const g = gen as { id: string; status: string; params: unknown } | null;
    const cid = g ? readCarouselParams(g.params)?.id : undefined;
    if (g && cid) {
      const { data: slides, error: slidesErr } = await admin
        .from("generations")
        .select("id, status")
        .eq("user_id", userId)
        .eq("params->carousel->>id", cid);
      if (slidesErr) return answer(500, { error: `generations read: ${slidesErr.message}` });
      const list = (slides ?? []) as { status: string }[];
      if (list.some((s) => ["pending", "processing", "completed"].includes(s.status))) {
        return answer(200, { generationId: g.id, skipped: true });
      }
      // every slide failed (the reading refused, all declined twice) → fall through and send again
    } else if (g && ["pending", "processing", "completed"].includes(g.status)) {
      return answer(200, { generationId: g.id, skipped: true });
    }
  }

  // the two keys — before the claim: every photo would be refused the same way, so none is blamed
  const keyRefusal = await missingKeys(admin, userId);
  if (keyRefusal) return keyRefusal;
  // OF1: the account's owner-id set startCarousel checks the photo against — the caller's, else read once (before the
  // claim: unread → 503 in words, nothing claimed, the photo not blamed)
  let owners: readonly string[];
  try {
    owners = opts.ownerIds ?? (await ownerIdsOf(admin, userId));
  } catch (e) {
    if (e instanceof OwnerIdsUnread) return answer(503, { error: OWNER_IDS_UNREAD });
    throw e;
  }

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
    if (writeErr) console.error(`generate-carousel: item ${item.id} could not record its failure: ${writeErr.message}`);
    return answer(status, { error, ...(generationId ? { generationId } : {}), ...extra });
  };
  const release = async () => {
    const { error: releaseErr } = await admin.from("bulk_items").update({ params: base }).eq("id", item.id);
    if (releaseErr) console.error(`generate-carousel: item ${item.id} could not release its claim: ${releaseErr.message}`);
  };

  const now = Date.now();
  const claimIso = new Date(now).toISOString();
  const staleIso = new Date(now - CLAIM_TTL_MS).toISOString();

  // second belt: a live carousel of this photo the item does not link yet = another request is
  // submitting it (it links when it returns), or submitted it and died before the link
  const { data: itemRows, error: liveErr } = await admin
    .from("generations")
    .select("id, status, created_at, provider_job_id, params")
    .eq("batch_id", batch.id)
    .eq("params->bulk->>itemId", item.id)
    .order("created_at", { ascending: false })
    .limit(200);
  if (liveErr) return answer(500, { error: `generations read: ${liveErr.message}` });
  const live = liveCarouselOf((itemRows ?? []) as ItemSlideRow[], now);
  if (live) {
    if (live.firstId !== item.generation_id && live.createdAt < now - CLAIM_TTL_MS) {
      // its request is gone (a function lives ≤ CLAIM_TTL): adopt the carousel — linked only while the
      // item still links what was read
      const adopt = admin.from("bulk_items").update({ generation_id: live.firstId, error: null, params: base }).eq("id", item.id);
      const { error: adoptErr } = await (item.generation_id ? adopt.eq("generation_id", item.generation_id) : adopt.is("generation_id", null));
      if (adoptErr) console.error(`generate-carousel: item ${item.id} could not adopt carousel ${live.carouselId}: ${adoptErr.message}`);
      else await admin.from("bulk_batches").update({ status: "running" }).eq("id", batch.id).eq("status", "preparing");
      return answer(200, { generationId: live.firstId, skipped: true, ...(adoptErr ? {} : { adopted: true }) });
    }
    return answer(200, { generationId: live.firstId, skipped: true });
  }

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

  const plan: CarouselPlan = readPlan(bp.plan) ?? copyPlan(DEFAULT_PLAN);
  const ids = Array.from({ length: slideCount(plan) }, () => randomUUID());
  const start = opts.start ?? realStart;
  let started: StartCarouselResult;
  try {
    started = await start(admin, userId, {
      body: {
        ids,
        photoUrl: item.source_url,
        characterId: bp.characterId,
        ...(bp.faceAssetId ? { faceAssetId: bp.faceAssetId } : {}),
        ...copyPlan(plan),
      },
      // the epoch ms by which startCarousel must be done: the route's budget less what has passed
      deadlineMs: Date.now() + Math.max(0, opts.budgetMs - (Date.now() - began)),
      bulk: { batchId: batch.id, itemId: item.id, idx: item.idx },
      ownerIds: owners,
    });
  } catch (err) {
    // a throw past startCarousel's own handling: release the photo, then answer as before
    await release();
    throw err;
  }

  if (!started.ok) {
    const gids = started.generationIds ?? [];
    if (started.status === 428) {
      // a key went between the reads: nothing written, nothing blamed
      await release();
      const llm = started.error === CAROUSEL_BULK_WORDS.noLlmKey;
      return answer(428, { error: llm ? CAROUSEL_BULK_WORDS.noLlmKey : CAROUSEL_BULK_WORDS.noKey, noKey: true, provider: llm ? "openrouter" : "atlas" });
    }
    if (isKeyRefusal(started.error)) {
      // the key is dead at Atlas: the rows failed, but the photo is not to blame — it waits for a new key
      await release();
      return answer(502, { error: started.error, keyRefused: true, ...(gids.length ? { generationIds: gids } : {}) });
    }
    // startCarousel's 409 (this photo + character already in flight) must never read as "batch cancelled";
    // a reading that failed links the carousel's first row (its slides show the reason)
    return failed(started.status === 409 ? 502 : started.status, started.error, gids[0]);
  }

  const { carouselId, generationIds, usd } = started;
  const refused = allKeyRefused(started.jobs ?? []);
  if (refused) {
    // every slide refused by Atlas for the key: not the photo's fault — not linked, not blamed
    await release();
    return answer(502, { error: refused, keyRefused: true, generationIds });
  }
  const generationId = generationIds[0];

  // the link drops the claim (base, never p)
  const link = () => admin.from("bulk_items").update({ generation_id: generationId, error: null, params: base }).eq("id", item.id);
  let { error: linkErr } = await link();
  if (linkErr) ({ error: linkErr } = await link());
  if (linkErr) console.error(`generate-carousel: item ${item.id} could not link carousel ${carouselId}: ${linkErr.message}`);

  // the first submit flips the batch out of "preparing" (idempotent)
  await admin.from("bulk_batches").update({ status: "running" }).eq("id", batch.id).eq("status", "preparing");

  return answer(200, { generationId, generationIds, carouselId, usd });
}
