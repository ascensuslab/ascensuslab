// Wan 3.0 — starting ONE paid video on Atlas Cloud, on the user's own key (BYOK: Atlas bills
// them directly, the app charges no credits — creditCost 0). SERVER ONLY. The core of
// The Wan start core — the MCP and the workflows' Wan step call it (the Studio's POST /api/video and Bulk's generate route did until U8; docs/CHARACTERS_BULK_WAN.md §5).
// The caller has authenticated the user, read the job (readWanJob: own-storage URLs, ≤ 3 people,
// a clip) and fetched the key (its 428 is the caller's). startWanJob then:
//   0. checks the character, when one is named: one of the user's own, else 400 "character not found";
//   1. composes the prompt SERVER-side (compose(): the Studio's copy is a preview, this one ships;
//      a job Wan cannot take → its WanJobError words, 400; over 20 000 characters → 400) — or,
//      with `promptOverride` (the Studio's hand edit, 2026-09-25d), ships that text instead once
//      checkPromptOverride() passes it (not empty, ≤ 20 000 characters; else 400): params.prompt =
//      what shipped, params.composedPrompt + params.promptEdited: true; params.job stays the job — and
//      measures the clip itself (ffmpeg; over 14 s → 400; clip + video over 30 s → 400);
// Then, in this order (rule 16 — nothing is lost if the page closes):
//   2. the generations row is inserted: pending, the [video] label, everything Reuse needs —
//      under the caller's id when it is a UUID (the Studio's optimistic card, so the Realtime
//      INSERT heard while the files upload lands on that card); that id already taken → 409,
//      nothing written. With a character: character_id + params.characterId, and the video's
//      R2 folder is characters/{user}/{character}/videos/{id}; with a batch: batch_id +
//      params.bulk {batchId, itemId, idx};
//   3. each file is fetched from R2 and uploaded to Atlas — pictures in @Image order, then the clip;
//   4. generateVideo is submitted (webhook_url in prod) → the row becomes "atlas:<id>", processing.
// Any failure after 2. marks the row failed and answers 502 — except when the submit went through
// and only the stamp failed: the prediction is running (and billed), so the row is left alone
// and the answer is a 500 that names the prediction. Since 2026-09-26 the row also names the key it runs on
// (atlas_key_id + params.atlasKey {id, name, last4} — settling polls that same key). Settling (webhook, reconcile, cron) is
// src/lib/wanSettle.ts. The key is never logged.

import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { submitWan, uploadMedia, type WanRefer } from "@/lib/atlas";
import { atlasWebhookUrl } from "@/lib/atlasWebhook";
import { CHARACTERS_MIGRATION, characterPrefix, getCharacterForUser, isMissingRelation } from "@/lib/charactersServer";
import { estWanUsd } from "@/lib/pricing";
import { cachedQuote } from "@/lib/models/quote";
import { checkPromptOverride, compose, MAX_PROMPT_CHARS } from "@/lib/wan/compose";
import { wanRowLabel } from "@/lib/wan/label";
import {
  downloadOwnMedia, dropTempDir, fetchOwnMedia, makeTempDir, MAX_CLIP_BYTES, MAX_PICTURE_BYTES,
  probeClip, WanMediaError, type ClipProbe,
} from "@/lib/wan/media";
import { CLIP_MISSING, clipIsTooLong, clipTooLong, readAnalysisExtras } from "@/lib/wan/request";
import { wanSettings } from "@/lib/wan/settings";
import {
  WanJobError, hasPic, picUrl,
  type ComposeResult, type WanJob, type WanRatio, type WanResolution, type WanSettings, type WanSettingsInput,
  type WanUpload,
} from "@/lib/wan/types";
import { WAN_JOB_PREFIX } from "@/lib/wanSettle";

export type StartWanInput = {
  /** the optimistic card's UUID; anything else → randomUUID() */
  id?: string;
  /** already through readWanJob (own-storage URLs, ≤ 3 people) */
  job: WanJob;
  settings: WanSettingsInput;
  /** Gemini's cost for this job's analysis (app spend) — clamped 0 ≤ x < 5, else 0 */
  analysisUsd?: number;
  /** a WanAnalyzeResult or a bare WanAnalysis → readAnalysisExtras → params.analysis */
  analysis?: unknown;
  /** verified the user's own via getCharacterForUser → 400 "character not found" if not; "" / null = none */
  characterId?: string | null;
  /** every person's character in order (R15; the Studio's characterIds): kept as params.characterIds
   *  for "Videos with X" (X as ANY subject). Only the user's own survive; others become null. */
  characterIds?: (string | null)[];
  /** → row.batch_id + params.bulk */
  batch?: { batchId: string; itemId: string; idx: number };
  /** the user's ACTIVE Atlas key (getActiveAtlasKey) — the CALLER answers 428 when there is none */
  key: string;
  /** which key that is (2026-09-26, several keys per account): → row.atlas_key_id +
   *  params.atlasKey {id, name, last4}, the attribution snapshot (never the key itself) */
  keyInfo: { id: string; name: string; last4: string };
  /** an absolute time (ms since the epoch) the work must be done by; default Date.now() + 280 000 */
  deadlineMs?: number;
  /** the Studio's hand-edited prompt (2026-09-25d); absent = the composed prompt ships. Checked
   *  against compose()'s uploads (checkOverride); Bulk never sends one. */
  promptOverride?: string;
  /** extra keys merged into params first (the MCP server's `via` stamp); the core's own keys win */
  extraParams?: Record<string, unknown>;
};
export type StartWanResult =
  | { ok: true; generationId: string; jobRef: string; prompt: string; settings: WanSettings; usd: number }
  | { ok: false; status: 400 | 409 | 500 | 502; error: string; generationId?: string };

// ── WAN_REFERS_DIRECT_R2 — Fable flips this during the live test. false = the proven path (every file uploaded to Atlas first);
// true = refers carries our own R2 URLs as they are, no uploads (unverified: whether Atlas fetches external URLs).
const WAN_REFERS_DIRECT_R2: boolean = false;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHORT_SIDE: Record<WanResolution, number> = { "480p": 480, "720p": 720, "1080p": 1080 };
const EXT_BY_TYPE: Record<string, string> = {
  "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif", "image/avif": ".avif",
  "image/heic": ".heic", "video/mp4": ".mp4", "video/quicktime": ".mov", "video/webm": ".webm", "video/x-m4v": ".m4v",
};
const ROLE_NAME: Record<WanUpload["role"], string> = {
  video: "clip", face: "face picture", body: "body picture", expressions: "expression sheet",
  outfit: "outfit picture", background: "background picture", prop: "reference picture",
};

/** The video's nominal size for the gallery: the resolution's short side, the long side from
 *  the ratio — for "adaptive", from the clip (Wan keeps the clip's shape). Absent when unknown. */
function nominalSize(resolution: WanResolution, ratio: WanRatio, clip: ClipProbe): { width?: number; height?: number } {
  const short = SHORT_SIDE[resolution];
  let aspect = 0;
  if (ratio === "adaptive") aspect = clip.width && clip.height ? clip.width / clip.height : 0;
  else {
    const [w, h] = ratio.split(":").map(Number);
    aspect = w / h;
  }
  if (!(aspect > 0)) return {};
  const even = (n: number) => Math.round(n / 2) * 2;
  return aspect >= 1 ? { width: even(short * aspect), height: short } : { width: short, height: even(short / aspect) };
}

/** A file name for Atlas: the token and role (as atlas.py's inputs/ names), the file's extension. */
function fileName(u: WanUpload, contentType: string): string {
  const ext = /\.([a-z0-9]{1,5})$/i.exec(new URL(u.url).pathname)?.[0]?.toLowerCase()
    ?? EXT_BY_TYPE[contentType] ?? (u.role === "video" ? ".mp4" : ".jpg");
  return `${u.token.slice(1)}-${u.role}${ext}`;
}

const uploadWhat = (u: WanUpload) =>
  u.role === "prop" && u.label ? `The reference picture "${u.label}"`
    : u.char === null ? `The ${ROLE_NAME[u.role]}` : `Subject ${u.char + 1}'s ${ROLE_NAME[u.role]}`;

/** The proven path (atlas.py run()): every file uploaded to Atlas, pictures in @Image order, then
 *  the clip (already downloaded, from its temp copy); refers carries Atlas's URLs in that order. */
async function uploadRefers(
  key: string,
  uploads: WanUpload[],
  clip: { path: string; contentType: string },
  left: () => number,
): Promise<WanRefer[]> {
  const refers: WanRefer[] = [];
  const ordered = [...uploads.filter((u) => u.role !== "video"), ...uploads.filter((u) => u.role === "video")];
  for (const u of ordered) {
    if (left() < 40_000) throw new Error("Ran out of time uploading the files; nothing was generated. Try again.");
    const isClip = u.role === "video";
    const file = isClip
      ? { bytes: await readFile(clip.path), contentType: clip.contentType }
      : await fetchOwnMedia(u.url, MAX_PICTURE_BYTES, uploadWhat(u));
    const type = file.contentType || (isClip ? "video/mp4" : "image/jpeg");
    const up = await uploadMedia(key, file.bytes, fileName(u, type), type, { timeoutMs: Math.min(180_000, left() - 30_000) });
    if (!up.ok) throw new Error(`Uploading ${u.token} failed: ${up.error}`);
    refers.push({ url: up.url, type: isClip ? "video" : "image" });
  }
  return refers;
}

/** One video's price on this key: the quote of { model, resolution, duration } (what the price depends on), else
 *  estWanUsd's table. Only with ≥ 90 s left (the uploads come after). */
async function wanUsd(key: string, keyId: string, settings: WanSettings, leftMs: number): Promise<number> {
  const table = estWanUsd(settings.duration, settings.resolution);
  if (leftMs < 90_000) return table;
  const q = await cachedQuote(key, { model: WAN_MODEL_ID, resolution: settings.resolution, duration: settings.duration }, { keyId, timeoutMs: Math.min(8_000, leftMs - 82_000) });
  return q && q.usd > 0 ? Math.round(q.usd * 1e6) / 1e6 : table;
}
const WAN_MODEL_ID = "alibaba/wan-3.0-prime/reference-to-video";

/** Start one Wan 3.0 video (see the header). Every outcome, a refusal included, is a StartWanResult. */
export async function startWanJob(admin: SupabaseClient, userId: string, input: StartWanInput): Promise<StartWanResult> {
  const deadline = input.deadlineMs ?? Date.now() + 280_000;
  const left = () => deadline - Date.now();
  const job = input.job;
  let rowId: string | null = null;
  let tmp: string | null = null;
  try {
    if (!input.key) throw new Error("startWanJob needs the user's key (the caller answers 428 without one)");
    if (!hasPic(job.clip)) return { ok: false, status: 400, error: CLIP_MISSING };

    // ── 0. the character: the user's own, or nothing is written ─────────────
    let characterId: string | null = null;
    if (input.characterId !== undefined && input.characterId !== null && input.characterId !== "") {
      const character = await getCharacterForUser(admin, userId, String(input.characterId));
      if (!character) return { ok: false, status: 400, error: "character not found" };
      characterId = character.id;
    }
    // every person's character (R15): the user's own only (anything else → null), Subject 1 = characterId
    let characterIds: (string | null)[] = [];
    if (Array.isArray(input.characterIds) && input.characterIds.some(Boolean)) {
      characterIds = await Promise.all(
        input.characterIds.slice(0, 3).map(async (cid, k) => {
          if (k === 0 && characterId) return characterId;
          if (typeof cid !== "string" || !/^[0-9a-f-]{36}$/i.test(cid)) return null;
          const c = await getCharacterForUser(admin, userId, cid);
          return c ? c.id : null;
        }),
      );
    }

    let composed: ComposeResult;
    try {
      // a hand-edited prompt ships verbatim whatever the people count (Daniel, 2026-09-26): without
      // Gemini's who-is-who, the composed text kept beside it (and the upload order) use the plain
      // default target instead of refusing; params.job stays the job as sent
      const many = job.characters.length > 1 && input.promptOverride !== undefined && input.promptOverride !== null;
      composed = compose(
        many
          ? { ...job, characters: job.characters.map((c) => (c.target ? c : { ...c, target: `the ${c.gender} in @Video1` })) }
          : job,
      );
    } catch (e) {
      if (e instanceof WanJobError) return { ok: false, status: 400, error: e.message };
      throw e;
    }
    // a hand-edited prompt (the Studio's "Edit prompt"): checked (not empty, ≤ 20 000), then
    // it ships instead of the composed one; the composed one is kept beside it (params.composedPrompt)
    let override: string | null = null;
    if (input.promptOverride !== undefined) {
      const checked = checkPromptOverride(input.promptOverride);
      if (!checked.ok) return { ok: false, status: 400, error: checked.error };
      override = checked.prompt;
    } else if (composed.prompt.length > MAX_PROMPT_CHARS) {
      return {
        ok: false,
        status: 400,
        error: `The prompt is ${composed.prompt.length.toLocaleString("en-US")} characters; Wan 3.0 Prime takes at most 20,000 characters.`,
      };
    }

    tmp = await makeTempDir();
    const clipPath = join(tmp, "clip");
    const clipFile = await downloadOwnMedia(picUrl(job.clip), clipPath, MAX_CLIP_BYTES, "The clip");
    const probe = await probeClip(clipPath);
    if (clipIsTooLong(probe.seconds)) return { ok: false, status: 400, error: clipTooLong(probe.seconds) };
    const settings = wanSettings(input.settings ?? {}, probe.seconds);

    // ── 1. the row ──────────────────────────────────────────────────────────
    if (!UUID_RE.test(userId)) throw new Error("unexpected non-UUID user id");
    const askedId = input.id; // the optimistic card's id; anything but a UUID → a fresh one
    const id = typeof askedId === "string" && UUID_RE.test(askedId) ? askedId.toLowerCase() : randomUUID();
    // QP1 (2026-10-21): the provider's quote on this key for the run's priced fields (free, ≤ 8 s with time to spare,
    // cached 60 s); no answer → the table's estimate as before
    const usd = await wanUsd(input.key, input.keyInfo.id, settings, left());
    const spent = Number(input.analysisUsd);
    const extras = readAnalysisExtras(input.analysis);
    const batch = input.batch;
    const params = {
      ...(input.extraParams ?? {}),
      wan: true,
      // the job as composed (every file an R2 URL) + the clip's measured length: Reuse reloads it
      job: { ...job, clip: { ...(job.clip as object), seconds: probe.seconds } },
      prompt: override ?? composed.prompt,
      // hand-edited: `prompt` is what shipped, `composedPrompt` what the templates wrote
      ...(override !== null ? { composedPrompt: composed.prompt, promptEdited: true } : {}),
      uploads: composed.uploads,
      settings,
      analysis: {
        people: extras.people,
        assignments: extras.assignments,
        keep: job.keep ?? [],
        notes: job.notes ?? [],
        changes: job.changes ?? [],
        problems: extras.problems,
      },
      atlasUsd: usd, // an estimate at Atlas's unit price for this resolution; Atlas bills the user's key
      // which key it ran on, snapshotted (2026-09-26): attribution survives a rename or delete
      atlasKey: { id: input.keyInfo.id, name: input.keyInfo.name, last4: input.keyInfo.last4 },
      analysisUsd: Number.isFinite(spent) && spent >= 0 && spent < 5 ? spent : 0, // app spend (OpenRouter)
      creditCost: 0,
      seed: settings.seed ?? null,
      ...nominalSize(settings.resolution, settings.ratio, probe),
      ...(characterId ? { characterId } : {}),
      ...(characterIds.some(Boolean) ? { characterIds } : {}),
      ...(batch ? { bulk: { batchId: batch.batchId, itemId: batch.itemId, idx: batch.idx } } : {}),
    };
    const { error: insertErr } = await admin.from("generations").insert({
      id,
      user_id: userId,
      status: "pending",
      endpoint: "atlas",
      model: "wan3",
      mode: "video",
      sampler_backend: "atlas",
      prompt: wanRowLabel(settings, job),
      params,
      r2_prefix: characterId ? `${characterPrefix(userId, characterId)}/videos/${id}` : `generations/${userId}/${id}`,
      atlas_key_id: input.keyInfo.id,
      ...(characterId ? { character_id: characterId } : {}),
      ...(batch ? { batch_id: batch.batchId } : {}),
    });
    // the id is the primary key: taken = this same job was sent already (a replayed POST) — the
    // first one owns the row, so nothing is written here and nothing is marked failed
    if (insertErr?.code === "23505") return { ok: false, status: 409, error: "that job was already sent" };
    // generations.character_id missing = phase-ab not run (the characters read above would
    // normally have said so first)
    if (insertErr && characterId && isMissingRelation(insertErr.code)) {
      return { ok: false, status: 500, error: CHARACTERS_MIGRATION };
    }
    if (insertErr) throw new Error(`generations insert: ${insertErr.message}`);
    rowId = id;

    // ── 2. the files ────────────────────────────────────────────────────────
    const refers: WanRefer[] = WAN_REFERS_DIRECT_R2
      ? composed.uploads
          .filter((u) => u.role !== "video")
          .map((u): WanRefer => ({ url: u.url, type: "image" }))
          .concat([{ url: picUrl(job.clip), type: "video" }])
      : await uploadRefers(input.key, composed.uploads, { path: clipPath, contentType: clipFile.contentType }, left);

    // ── 3. the submit ───────────────────────────────────────────────────────
    if (left() < 15_000) throw new Error("Ran out of time before submitting; nothing was generated. Try again.");
    const sub = await submitWan(input.key, {
      prompt: override ?? composed.prompt.trim(), // serve.py strips it before atlas.run: no trailing newline
      refers,
      settings,
      webhookUrl: atlasWebhookUrl(),
      timeoutMs: Math.min(60_000, left()),
    });
    if (!sub.ok) throw new Error(sub.error);
    const jobRef = WAN_JOB_PREFIX + sub.id;
    const stamp = () => admin.from("generations").update({ provider_job_id: jobRef, status: "processing" }).eq("id", id);
    let { error: stampErr } = await stamp();
    if (stampErr) ({ error: stampErr } = await stamp());
    if (stampErr) {
      // the prediction IS running (and billed): never mark this row failed
      rowId = null;
      console.error(`wan: prediction ${sub.id} submitted, but row ${id} could not record it: ${stampErr.message}`);
      return {
        ok: false,
        status: 500,
        error: `The video was submitted (prediction ${sub.id}) but could not be recorded: ${stampErr.message}`,
        generationId: id,
      };
    }
    return { ok: true, generationId: id, jobRef, prompt: override ?? composed.prompt, settings, usd };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (rowId) {
      const { error } = await admin
        .from("generations")
        .update({ status: "failed", error: message.slice(0, 600), completed_at: new Date().toISOString() })
        .eq("id", rowId)
        .in("status", ["pending", "processing"]);
      if (error) console.error(`wan: row ${rowId} could not be marked failed: ${error.message}`);
      return { ok: false, status: 502, error: message, generationId: rowId };
    }
    if (err instanceof WanMediaError || err instanceof WanJobError) return { ok: false, status: 400, error: message };
    return { ok: false, status: 500, error: message };
  } finally {
    await dropTempDir(tmp);
  }
}
