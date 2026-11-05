// Carousels — starting ONE carousel: one photo × one character → one Gemini reading → one Nano Banana
// edit per slide, on the user's own Atlas key (BYOK, creditCost 0). SERVER ONLY. The core of
// POST /api/carousel and Bulk › Carousels (`bulk`). docs/CAROUSELS.md is the recipe;
// opus5-changes/2026-10-04-carousel/PLAN.md "The flow" is the contract this follows step by step.
//
// Refusals, before anything is written, in this order (the route answers 401 itself):
//   400 the body (ids = unique UUIDs, one per slide of the plan; photoUrl; characterId; styles 1–4
//       distinct known; perStyle 1–6; counts optional, known styles → 1–6) · 400 the photo is not one of the user's own files
//   (ownStoragePathError) or is a video · 404 the character · 400 the face picture is not the
//   character's / the character has none · 428 no_atlas_key · 428 no_openrouter_key (the reader runs on the user's own
//   OpenRouter key — PK1, 2026-10-30) ·
//   409 the same photo + character already in flight (a live carousel row, by the settle's clock).
// Then (rule 16 — nothing is lost if the page closes):
//   1. ALL slide rows go in at once, `pending`, under the caller's ids (the optimistic cards), one
//      R2 folder for the carousel (characters/{user}/{char}/carousels/{carouselId}), params.carousel
//      with the reading's fields still null, params.progress { phase: "reading photo" }; an id taken
//      → 409, nothing written. Then the claim, settled like upscale's: of two identical carousels
//      racing, the oldest goes on; a later one takes its rows back and answers 409.
//   2. the photo is fetched once (our storage) and read: readPhoto, ONE Gemini call asking for
//      readCount(plan) poses per pose style (the largest style count — the script's rule; each style
//      then uses its own first countFor(plan, style)). A failure fails
//      every slide row "Couldn't read the photo: …" (nothing sent to Atlas) → 422 refused / 502.
//   3. the photo is uploaded to Atlas once; the face reference once, ONLY when the face shows
//      (face_visible full | partial) — hidden → no reference, base §2b, one image.
//   4. per slide (4 at a time): the pose sentence (missing → that row fails "The reader gave n poses
//      for <style>"), the prompt (buildSlidePrompt), the row updated { prompt, params filled,
//      progress dropped } while still `pending`, generateImage (submitNanoEdit), the stamp
//      { provider_job_id "atlas:<id>", processing } (tried twice; a stamp that fails after a
//      submit that went through does NOT fail the row — it is running and billed). A failed submit
//      fails THAT row; a key Atlas refused (401 / 403) fails it and every row not yet sent, and
//      nothing more is sent. Past the deadline the unsent rows fail "The server stopped before the
//      slide reached Atlas".
// Settling is wanSettle's (the webhook, reconcile, the cron): the mirror at <r2_prefix>/<style>_<n>.jpg,
// the content filter's "failed" sent again once (retry.ts). Keys and Atlas's URLs are never logged.

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { NANO_EDIT_MODEL, nanoEditRequestBody, submitNanoEdit } from "@/lib/atlas";
import { getActiveAtlasKey } from "@/lib/atlasKeyStore";
import { getActiveProviderKey } from "@/lib/providerKeyStore";
import { atlasWebhookUrl } from "@/lib/atlasWebhook";
import { defaultAsset } from "@/lib/characters";
import { cachedQuote, quoteBodyOf } from "@/lib/models/quote";
import { CHARACTERS_MIGRATION, characterPrefix, getCharacterForUser, isMissingRelation } from "@/lib/charactersServer";
import { ROW_COLUMNS, rowToJob, type GenRow, type Job } from "@/lib/jobs";
import { VIDEO_URL_RE } from "@/lib/media";
import { ownStoragePathError } from "@/lib/upscaleStart";
import { MAX_PICTURE_BYTES, fetchOwnMedia } from "@/lib/wan/media";
import { ATLAS_ORPHAN_MS, ATLAS_TIMEOUT_MS, WAN_JOB_PREFIX, atlasClockStart } from "@/lib/wanSettle";
import { buildSlidePrompt, isPoseStyle, poseSentence, type Analysis, type PoseStyle, type Poses } from "./prompts";
import { readPhoto } from "./read";
import { keyRefusedWords, uploadPicture } from "./retry";
import {
  CAROUSEL_MODE,
  CAROUSEL_USD_PER_SLIDE,
  copyPlan,
  planSlides,
  readCount,
  readPlan,
  type CarouselParams,
  type CarouselPlan,
  type CarouselReading,
  type PlannedSlide,
} from "./types";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** submits in flight at once per carousel (PLAN: "Submits run 4 in parallel") */
export const CAROUSEL_SUBMIT_PARALLEL = 4;
/** Nano Banana 2 edit at 1K, 3:4 (docs/CAROUSELS.md: 896×1200) — the slide's nominal size */
export const SLIDE_SIZE = { width: 896, height: 1200 } as const;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

export const CAROUSEL_WORDS = {
  body: "Send the carousel as { ids, photoUrl, characterId, faceAssetId?, styles, perStyle }.",
  plan: "Pick 1–4 different styles (now, big, moment, pro) and 1–6 poses per style.",
  ids: "Send one unique id (a UUID) per slide of the plan.",
  photo: "photoUrl must be one of your own files.",
  notPicture: "The photo must be a picture, not a video.",
  character: "That character was not found.",
  noKey: "no_atlas_key",
  /** PK1: the reader's key (the user's own OpenRouter key) is missing — the code every caller switches on */
  noLlmKey: "no_openrouter_key",
  taken: "that carousel was already sent",
  stopped: "The server stopped before the slide was sent",
} as const;
const faceNotHers = (name: string) => `That face picture isn't ${name}'s.`;
const noFace = (name: string) => `${name} has no face picture yet.`;
const inFlightWords = (name: string) => `This photo is already being made into a carousel of ${name}. Wait for that one to finish.`;
const fewPoses = (got: number, style: string) => `The reader gave ${got} poses for ${style}`;

export type CarouselBody = {
  ids: string[];
  photoUrl: string;
  characterId: string;
  faceAssetId?: string;
  plan: CarouselPlan;
};

/** A carousel's body (the Studio's POST /api/carousel until U8; the MCP's generate_carousel now) → what to run, or its refusal in words (a 400). Pure. */
export function readCarouselBody(body: unknown): { ok: true; body: CarouselBody } | { ok: false; error: string } {
  if (!isObj(body)) return { ok: false, error: CAROUSEL_WORDS.body };
  const plan = readPlan(body);
  if (!plan) return { ok: false, error: CAROUSEL_WORDS.plan };
  if (typeof body.photoUrl !== "string" || !body.photoUrl.trim()) return { ok: false, error: CAROUSEL_WORDS.photo };
  if (typeof body.characterId !== "string" || !UUID_RE.test(body.characterId)) return { ok: false, error: CAROUSEL_WORDS.character };
  const face = body.faceAssetId;
  if (face !== undefined && face !== null && face !== "" && (typeof face !== "string" || !UUID_RE.test(face))) {
    return { ok: false, error: CAROUSEL_WORDS.body };
  }
  const ids = body.ids;
  const n = planSlides(plan).length;
  if (!Array.isArray(ids) || ids.length !== n || !ids.every((x) => typeof x === "string" && UUID_RE.test(x))) {
    return { ok: false, error: CAROUSEL_WORDS.ids };
  }
  const lower = ids.map((x) => (x as string).toLowerCase());
  if (new Set(lower).size !== lower.length) return { ok: false, error: CAROUSEL_WORDS.ids };
  return {
    ok: true,
    body: {
      ids: lower,
      photoUrl: body.photoUrl.trim(),
      characterId: body.characterId.toLowerCase(),
      ...(typeof face === "string" && face ? { faceAssetId: face.toLowerCase() } : {}),
      plan,
    },
  };
}

// ── the claim: one carousel per photo + character in flight ─────────────────
export type CarouselFlightRow = { id: string; created_at: string; provider_job_id: string | null; params: unknown };

/** Of `rows` (this photo's carousel slide rows pending / processing for this character), the live
 *  carousels — a row the settle is about to fail (no prediction 15 min after its clock started, or
 *  past 45 min) no longer holds the photo — oldest first: [carouselId, its first created_at]. Pure. */
export function liveCarousels(rows: readonly CarouselFlightRow[], now: number): string[] {
  const first = new Map<string, string>();
  for (const r of rows) {
    const c = isObj(r.params) && isObj(r.params.carousel) ? r.params.carousel : null;
    const id = c && typeof c.id === "string" ? c.id : null;
    if (!id) continue;
    const age = now - atlasClockStart(r);
    if (!(age <= ATLAS_TIMEOUT_MS)) continue;
    if (!(r.provider_job_id ?? "").startsWith(WAN_JOB_PREFIX) && age > ATLAS_ORPHAN_MS) continue;
    const at = first.get(id);
    if (at === undefined || r.created_at < at) first.set(id, r.created_at);
  }
  return [...first.entries()]
    .sort((a, b) => Date.parse(a[1]) - Date.parse(b[1]) || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([id]) => id);
}

async function readInFlight(admin: SupabaseClient, userId: string, characterId: string, photoUrl: string): Promise<CarouselFlightRow[]> {
  const { data, error } = await admin
    .from("generations")
    .select("id, created_at, provider_job_id, params")
    .eq("user_id", userId)
    .eq("mode", CAROUSEL_MODE)
    .eq("character_id", characterId)
    .eq("params->carousel->>photoUrl", photoUrl)
    .in("status", ["pending", "processing"])
    .order("created_at", { ascending: true })
    .limit(400);
  if (error) throw new Error(`generations read (carousels in flight): ${error.message}`);
  return (data ?? []) as CarouselFlightRow[];
}

// ── the start ───────────────────────────────────────────────────────────────
export type StartCarouselResult =
  | { ok: true; carouselId: string; generationIds: string[]; usd: number; jobs: Job[] }
  | { ok: false; status: number; error: string; generationIds?: string[] };

/** The reading's facts a row keeps (CarouselReading). */
const readingOf = (a: Analysis): CarouselReading => ({
  shot: a.shot,
  face_visible: a.face_visible,
  face_notes: a.face_notes,
  holding: a.holding,
  framing: a.framing,
  keep: [...a.keep],
});
/** how many sentences the reader gave for a style (`now`: the two panels) */
const posesGiven = (a: Analysis, poses: Poses, style: PlannedSlide["style"]): number =>
  style === "now"
    ? [a.left_panel, a.right_panel].filter((s) => typeof s === "string" && s.trim()).length
    : (poses[style] ?? []).filter((s) => typeof s === "string" && s.trim()).length;

async function pool<T>(items: readonly T[], n: number, fn: (t: T) => Promise<void>): Promise<void> {
  let next = 0;
  const lanes = Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) await fn(items[next++]);
  });
  await Promise.all(lanes);
}

/** One slide's price on this key: the quote of the slide body's priced fields (the doc's Settings row, no prompt or
 *  pictures — they do not change the price), else the list's CAROUSEL_USD_PER_SLIDE. Only with ≥ 60 s left. */
async function slideQuote(key: string, keyId: string, leftMs: number): Promise<number> {
  if (leftMs < 60_000) return CAROUSEL_USD_PER_SLIDE;
  const { prompt: _p, images: _i, ...priced } = nanoEditRequestBody("", []);
  void _p;
  void _i;
  const q = await cachedQuote(key, quoteBodyOf(NANO_EDIT_MODEL, priced), { keyId, timeoutMs: Math.min(8_000, leftMs - 52_000) });
  return q && q.usd > 0 ? Math.round(q.usd * 1e6) / 1e6 : CAROUSEL_USD_PER_SLIDE;
}

/** Start one carousel (see the header). Every outcome, a refusal included, is a StartCarouselResult. */
export async function startCarousel(
  admin: SupabaseClient,
  userId: string,
  input: {
    body: unknown;
    deadlineMs?: number;
    /** Bulk › Carousels: the batch link → every slide row's batch_id + params.bulk { batchId, itemId, idx } */
    bulk?: { batchId: string; itemId: string; idx: number };
    /** extra keys merged into params first (the MCP server's `via` stamp); the core's own keys win */
    extraParams?: Record<string, unknown>;
    /** OF1 (2026-11-05): the account's owner-id set the photo is checked against (storageOwners — the caller's ctx, never
     *  a request body); absent = [userId]. The slides' folder stays the account's. */
    ownerIds?: readonly string[];
  },
): Promise<StartCarouselResult> {
  const deadline = input.deadlineMs ?? Date.now() + 280_000;
  const left = () => deadline - Date.now();
  if (!UUID_RE.test(userId)) return { ok: false, status: 500, error: "unexpected non-UUID user id" };

  // ── refusals ─────────────────────────────────────────────────────────────
  const read = readCarouselBody(input.body);
  if (!read.ok) return { ok: false, status: 400, error: read.error };
  const { ids, photoUrl, characterId, plan } = read.body;
  if (ownStoragePathError(photoUrl, input.ownerIds ?? userId)) return { ok: false, status: 400, error: CAROUSEL_WORDS.photo };
  if (VIDEO_URL_RE.test(photoUrl)) return { ok: false, status: 400, error: CAROUSEL_WORDS.notPicture };
  const character = await getCharacterForUser(admin, userId, characterId); // a database error throws (the route's 500)
  if (!character) return { ok: false, status: 404, error: CAROUSEL_WORDS.character };
  const faces = character.assets?.face ?? [];
  const face = read.body.faceAssetId ? faces.find((a) => a.id.toLowerCase() === read.body.faceAssetId) ?? null : defaultAsset(character, "face");
  if (!face) return { ok: false, status: 400, error: read.body.faceAssetId ? faceNotHers(character.name) : noFace(character.name) };
  const active = await getActiveAtlasKey(admin, userId);
  if (!active) return { ok: false, status: 428, error: CAROUSEL_WORDS.noKey };
  const { key, ...keyInfo } = active;
  const llm = await getActiveProviderKey(admin, userId, "openrouter");
  if (!llm) return { ok: false, status: 428, error: CAROUSEL_WORDS.noLlmKey };
  if (liveCarousels(await readInFlight(admin, userId, characterId, photoUrl), Date.now()).length) {
    return { ok: false, status: 409, error: inFlightWords(character.name) };
  }

  // QP1 (2026-10-21): one slide's price = the provider's quote on this key (free, ≤ 8 s, cached 60 s — the Studio's dry
  // run usually asked the same a moment ago); no answer → the list's CAROUSEL_USD_PER_SLIDE as before
  const slideUsd = await slideQuote(key, keyInfo.id, left());

  // ── 1. the rows, first ───────────────────────────────────────────────────
  const carouselId = randomUUID();
  const slides = planSlides(plan);
  const of = slides.length;
  const atlasKey = { id: keyInfo.id, name: keyInfo.name, last4: keyInfo.last4 };
  const r2Prefix = `${characterPrefix(userId, characterId)}/carousels/${carouselId}`;
  const base: Obj[] = slides.map((s, i) => {
    const carousel: CarouselParams = {
      id: carouselId,
      idx: i + 1,
      of,
      style: s.style,
      n: s.n,
      plan: copyPlan(plan),
      photoUrl,
      characterName: character.name,
      faceAssetId: face.id,
      faceVisible: null,
      shot: null,
      sentence: null,
      useRef: null,
      retried: 0,
    };
    return {
      ...(input.extraParams ?? {}),
      carousel,
      atlasUsd: slideUsd, // the price per slide (quoted on the key, else the list's); the key is billed (Costs reads it like a Wan row's)
      atlasKey, // attribution snapshot (never the key)
      creditCost: 0,
      width: SLIDE_SIZE.width,
      height: SLIDE_SIZE.height,
      ...(input.bulk ? { bulk: { batchId: input.bulk.batchId, itemId: input.bulk.itemId, idx: input.bulk.idx } } : {}),
      progress: { phase: "reading photo" },
    };
  });
  const { error: insertErr } = await admin.from("generations").insert(
    slides.map((_, i) => ({
      id: ids[i],
      user_id: userId,
      status: "pending",
      endpoint: "atlas",
      model: NANO_EDIT_MODEL,
      mode: CAROUSEL_MODE,
      sampler_backend: "atlas",
      prompt: "",
      params: base[i],
      r2_prefix: r2Prefix,
      atlas_key_id: keyInfo.id,
      character_id: characterId,
      ...(input.bulk ? { batch_id: input.bulk.batchId } : {}),
    })),
  );
  // an id is the primary key: taken = this carousel was sent already (a replayed POST) — the first
  // one owns the rows, so nothing is written here and nothing is marked failed
  if (insertErr?.code === "23505") return { ok: false, status: 409, error: CAROUSEL_WORDS.taken };
  if (insertErr && isMissingRelation(insertErr.code)) return { ok: false, status: 500, error: CHARACTERS_MIGRATION };
  if (insertErr) return { ok: false, status: 500, error: `generations insert: ${insertErr.message}` };
  const generationIds = [...ids];

  /** fail rows not sent yet (pending, no prediction id) — with their params (progress dropped) when
   *  given. A row with a prediction (or one whose stamp is still on its way) is never touched here. */
  const failRows = async (rowIds: readonly string[], message: string, paramsOf?: (id: string) => Obj | undefined) => {
    const at = new Date().toISOString();
    await Promise.all(
      rowIds.map(async (id) => {
        const p = paramsOf?.(id);
        const { error } = await admin
          .from("generations")
          .update({ status: "failed", error: message.slice(0, 600), completed_at: at, ...(p ? { params: p } : {}) })
          .eq("id", id)
          .eq("status", "pending")
          .is("provider_job_id", null);
        if (error) console.error(`carousel: row ${id} could not be marked failed: ${error.message}`);
      }),
    );
  };
  const withoutProgress = (p: Obj): Obj => {
    const { progress: _p, ...rest } = p;
    void _p;
    return rest;
  };
  const baseOf = (id: string) => withoutProgress(base[ids.indexOf(id)]);

  try {
    // ── the claim, settled: the oldest identical carousel goes on ──────────
    const live = liveCarousels(await readInFlight(admin, userId, characterId, photoUrl), Date.now());
    if (live.length && live[0] !== carouselId) {
      const { data: gone, error: delErr } = await admin
        .from("generations")
        .delete()
        .in("id", ids)
        .eq("status", "pending")
        .is("provider_job_id", null)
        .select("id");
      if (delErr || (gone?.length ?? 0) < ids.length) {
        await failRows(ids, inFlightWords(character.name), baseOf);
        return { ok: false, status: 409, error: inFlightWords(character.name), generationIds };
      }
      return { ok: false, status: 409, error: inFlightWords(character.name) };
    }

    // ── 2. the photo, read ────────────────────────────────────────────────
    let photo: { bytes: Buffer; contentType: string };
    try {
      photo = await fetchOwnMedia(photoUrl, MAX_PICTURE_BYTES, "The photo");
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      await failRows(ids, `Couldn't read the photo: ${why}`, baseOf);
      return { ok: false, status: 502, error: `Couldn't read the photo: ${why}`, generationIds };
    }
    const poseStyles: PoseStyle[] = plan.styles.filter(isPoseStyle);
    const reading = await readPhoto(photo.bytes, poseStyles, readCount(plan), { deadlineMs: deadline - 60_000, key: llm.key });
    if (!reading.ok) {
      const words = `Couldn't read the photo: ${reading.error}`;
      await failRows(ids, words, baseOf);
      return { ok: false, status: reading.refused ? 422 : 502, error: words, generationIds };
    }
    const { analysis, poses, usd: analysisUsd, model: analysisModel } = reading;
    const useRef = analysis.face_visible === "full" || analysis.face_visible === "partial";

    // the rows' params with the reading (progress dropped) — before the uploads, so a failure there keeps it
    const sentences = slides.map((s) => poseSentence(analysis, poses, s.style, s.n));
    const filled = (i: number, inputs?: { photo: string; face?: string }): Obj => {
      const p = withoutProgress(base[i]);
      const c = p.carousel as CarouselParams;
      const carousel: CarouselParams = {
        ...c,
        faceVisible: analysis.face_visible,
        shot: analysis.shot,
        sentence: sentences[i],
        useRef,
        analysis: readingOf(analysis),
        keep: [...analysis.keep],
        ...(inputs ? { inputs } : {}),
      };
      return { ...p, carousel, ...(i === 0 ? { analysisUsd, analysisModel } : {}) };
    };

    // ── 3. the uploads: the photo once; the face reference only when the face shows ──
    let inputs: { photo: string; face?: string };
    try {
      if (left() < 30_000) throw new Error(CAROUSEL_WORDS.stopped);
      const up = await uploadPicture(key, photo, "The photo", "photo", Math.min(120_000, left() - 15_000));
      if (!up.ok) throw new Error(up.keyStatus ? keyRefusedWords(keyInfo.name, up.keyStatus) : up.error);
      inputs = { photo: up.url };
      if (useRef) {
        const fu = await uploadPicture(key, face.url, "The face picture", "face", Math.min(120_000, left() - 15_000));
        if (!fu.ok) throw new Error(fu.keyStatus ? keyRefusedWords(keyInfo.name, fu.keyStatus) : fu.error);
        inputs.face = fu.url;
      }
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      await failRows(ids, why, (id) => filled(ids.indexOf(id)));
      return { ok: false, status: 502, error: why, generationIds };
    }

    // ── 4. per slide: the prompt, the submit, the stamp ───────────────────
    let keyRefused: string | null = null;
    let sent = 0;
    let firstFailure: string | null = null;
    const failOne = async (i: number, words: string, p: Obj) => {
      firstFailure ??= words;
      await failRows([ids[i]], words, () => p);
    };
    const webhookUrl = atlasWebhookUrl();
    await pool(
      slides.map((_, i) => i),
      CAROUSEL_SUBMIT_PARALLEL,
      async (i) => {
        const s = slides[i];
        const p = filled(i, inputs);
        if (keyRefused) return failOne(i, keyRefused, p);
        if (left() < 15_000) return failOne(i, CAROUSEL_WORDS.stopped, p);
        const sentence = sentences[i];
        if (!sentence) return failOne(i, fewPoses(posesGiven(analysis, poses, s.style), s.style), p);
        const { prompt } = buildSlidePrompt(analysis, sentence);
        const { data: upd, error: updErr } = await admin
          .from("generations")
          .update({ prompt, params: p })
          .eq("id", ids[i])
          .eq("status", "pending")
          .select("id");
        if (updErr) return failOne(i, `The slide could not be saved: ${updErr.message}`, p);
        if (!upd?.length) return; // no longer pending (failed by the orphan rule, removed): never paid for
        const sub = await submitNanoEdit(key, {
          prompt,
          images: useRef && inputs.face ? [inputs.photo, inputs.face] : [inputs.photo],
          webhookUrl,
          timeoutMs: Math.max(5_000, Math.min(60_000, left())),
        });
        if (!sub.ok) {
          if (sub.httpStatus === 401 || sub.httpStatus === 403) {
            keyRefused ??= keyRefusedWords(keyInfo.name, sub.httpStatus);
            return failOne(i, keyRefusedWords(keyInfo.name, sub.httpStatus), p);
          }
          return failOne(i, sub.error, p);
        }
        sent++;
        const jobRef = WAN_JOB_PREFIX + sub.id;
        const stamp = () => admin.from("generations").update({ provider_job_id: jobRef, status: "processing" }).eq("id", ids[i]).eq("status", "pending");
        let { error: stampErr } = await stamp();
        if (stampErr) ({ error: stampErr } = await stamp());
        // the prediction IS running (and billed): never mark this row failed
        if (stampErr) console.error(`carousel: prediction ${sub.id} submitted, but row ${ids[i]} could not record it: ${stampErr.message}`);
      },
    );

    const jobs = await readJobs(admin, ids);
    if (!sent) return { ok: false, status: 502, error: firstFailure ?? "No slide was sent.", generationIds };
    return { ok: true, carouselId, generationIds, usd: Math.round(of * slideUsd * 1e6) / 1e6, jobs };
  } catch (err) {
    // a database read threw mid-way (before any submit: the pool's own failures are caught there):
    // the rows not sent yet fail with the words
    const message = err instanceof Error ? err.message : String(err);
    await failRows(ids, message).catch(() => {});
    return { ok: false, status: 502, error: message, generationIds };
  }
}

/** The carousel's rows as the feed's Jobs, by slide order. */
async function readJobs(admin: SupabaseClient, ids: readonly string[]): Promise<Job[]> {
  const { data, error } = await admin.from("generations").select(ROW_COLUMNS).in("id", [...ids]);
  if (error || !data) return [];
  const byId = new Map((data as unknown as GenRow[]).map((r) => [r.id, r]));
  return ids.flatMap((id) => {
    const r = byId.get(id);
    return r ? [rowToJob(r)] : [];
  });
}
