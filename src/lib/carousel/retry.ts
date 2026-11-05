// Carousels — sending ONE slide again (PLAN.md "The flow" steps 6–7). SERVER ONLY.
//   auto   — the settle (wanSettle) saw Atlas fail a slide with the content-filter wording
//            (isDeclinedReason) and the slide has not been retried yet (params.carousel.retried < 1):
//            the same prompt goes again, the row stays `processing` (the card never shows failed);
//   manual — POST /api/carousel/retry on a `failed` slide (no cap): back to `processing`, error cleared.
// No Gemini again: the row's stored prompt and its stored Atlas inputs (params.carousel.inputs).
// If Atlas answers the submit with a 4xx other than 401 / 403 / 429 (an input URL that expired, say —
// a 4xx means no job was started, nothing billed), the photo (and the face reference when the slide
// uses it) are fetched from OUR storage again, uploaded again, and the submit is sent once more.
//
// The race rule (the webhook, a reconcile and the cron may all see the same failed prediction):
// the CLAIM comes before any paid call — one conditional write that takes the row off its old
// prediction (provider_job_id → null, the retry counted, params.resubmittedAt = now; auto: only while
// the row is still `processing` on THAT prediction; manual: only while it is `failed`). Exactly one
// caller wins it; the others see 0 rows and send nothing. Then the submit, then the stamp
// ("atlas:<new id>", conditional on the row still being ours: processing, no id). params.resubmittedAt
// restarts the settle's clock (wanSettle atlasClockStart): the 15-min orphan rule and the 45-min
// limit count from the resubmit, not from the carousel's creation. A failed submit fails the row
// (conditional) with words; a failed stamp leaves the row processing without an id (the prediction IS
// running and billed — the orphan rule fails it after 15 min, as for a Wan video).
// Also here (shared with start.ts, kept out of it so wanSettle → retry has no import cycle):
// keyRefusedWords, uploadPicture. Keys and Atlas URLs are never logged.

import type { SupabaseClient } from "@supabase/supabase-js";
import { submitNanoEdit, uploadMedia } from "@/lib/atlas";
import { getActiveAtlasKey } from "@/lib/atlasKeyStore";
import { atlasWebhookUrl } from "@/lib/atlasWebhook";
import { getCharacterAssetForUser } from "@/lib/charactersServer";
import { ROW_COLUMNS, rowToJob, type GenRow, type Job } from "@/lib/jobs";
import { ownerIdsOf } from "@/lib/storageOwners";
import { ownStoragePathError } from "@/lib/upscaleStart";
import { MAX_PICTURE_BYTES, fetchOwnMedia } from "@/lib/wan/media";
import { CAROUSEL_MODE, readCarouselParams, type CarouselParams } from "./types";

/** = wanSettle's WAN_JOB_PREFIX (not imported: wanSettle imports this file) */
const JOB_PREFIX = "atlas:";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** upscaleStart's words for a key Atlas refused (401 / 403 on a submit or an upload). */
export const keyRefusedWords = (name: string, status: number): string =>
  `The key "${name}" was refused (HTTP ${status}); nothing was generated. Check it under Settings › Keys.`;
/** uploadMedia's error text for a refused key ("atlas uploadMedia 401: …") → its status, else null */
export const uploadKeyStatus = (error: string): number | null => {
  const m = /uploadMedia (401|403)\b/.exec(error);
  return m ? Number(m[1]) : null;
};

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/heic": "heic", "image/avif": "avif" };

/** One of OUR storage pictures → uploaded to Atlas (uploadMedia, wanStart's proven path) → the URL
 *  Atlas reads. The file goes as it is (originals are sacred: never re-encoded). Throws with words. */
export async function uploadPicture(
  key: string,
  src: string | { bytes: Buffer; contentType: string },
  what: string,
  name: string,
  timeoutMs = 120_000,
): Promise<{ ok: true; url: string } | { ok: false; error: string; keyStatus: number | null }> {
  const file = typeof src === "string" ? await fetchOwnMedia(src, MAX_PICTURE_BYTES, what) : src;
  const type = file.contentType && file.contentType.startsWith("image/") ? file.contentType : "image/jpeg";
  const up = await uploadMedia(key, file.bytes, `${name}.${EXT[type] ?? "jpg"}`, type, { timeoutMs });
  if (up.ok) return { ok: true, url: up.url };
  return { ok: false, error: `Uploading ${what.toLowerCase()} failed: ${up.error}`, keyStatus: uploadKeyStatus(up.error) };
}

export type RetrySource = "auto" | "manual";
/** `outcome` = what the row is now, for the settle: "inflight" (sent again, or someone else is on
 *  it), "failed" (the retry could not be sent — the row failed with words), "completed" (settled
 *  elsewhere meanwhile), "unchanged" (nothing was written: the caller decides). */
export type RetryOutcome = "inflight" | "failed" | "completed" | "unchanged";
export type RetryCarouselResult =
  | { ok: true; generationId: string; jobRef: string | null; job: Job; outcome: "inflight" }
  | { ok: false; status: number; error: string; outcome: RetryOutcome };

export const RETRY_WORDS = {
  notFound: "That slide was not found.",
  inFlight: "This slide is still being made.",
  done: "This slide is already done.",
  noPrompt: "This slide never got its prompt (the photo wasn't read). Make the carousel again.",
  claimed: "This slide is already being sent again.",
  noKey: "no_atlas_key",
} as const;

type FreshRow = GenRow & { user_id?: string; r2_prefix?: string | null; atlas_key_id?: string | null };

/** Send one slide again (see the header). `row.provider_job_id` (auto) = the prediction the settle
 *  saw fail: the claim only takes the row while it is still on it. `opts.key` = the key to submit on
 *  (auto: the settle's key; manual: the user's active key when absent). `opts.reason` (auto) = Atlas's
 *  failure, kept on the row if the retry cannot be sent. Throws only when a database read fails. */
export async function retryCarouselSlide(
  admin: SupabaseClient,
  userId: string,
  row: { id: string; provider_job_id?: string | null },
  opts: {
    source: RetrySource;
    key?: string;
    reason?: string;
    deadlineMs?: number;
    /** extra keys merged into the row's params at the claim (the MCP server's `via` stamp, so the token's daily
     *  cap counts the resend); the core's own keys win */
    extraParams?: Record<string, unknown>;
    /** OF1 (2026-11-05): the account's owner-id set the slide's photo is checked against (storageOwners — the MCP's ctx);
     *  absent = read here once, before the claim (the auto path from wanSettle has no session) */
    ownerIds?: readonly string[];
  },
): Promise<RetryCarouselResult> {
  const auto = opts.source === "auto";
  const deadline = opts.deadlineMs ?? Date.now() + 120_000;
  const left = () => deadline - Date.now();

  // ── the row, fresh ─────────────────────────────────────────────────────────
  const { data, error } = await admin
    .from("generations")
    .select(`${ROW_COLUMNS}, r2_prefix, atlas_key_id`)
    .eq("id", row.id)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(`generations read (carousel retry): ${error.message}`);
  const fresh = data as FreshRow | null;
  const c = fresh ? readCarouselParams(fresh.params) : null;
  if (!fresh || !c || (fresh.mode && fresh.mode !== CAROUSEL_MODE)) return { ok: false, status: 404, error: RETRY_WORDS.notFound, outcome: "unchanged" };
  if (auto) {
    if (fresh.status === "completed" || fresh.status === "failed") return { ok: false, status: 409, error: RETRY_WORDS.claimed, outcome: fresh.status };
    if (fresh.status !== "processing" || !row.provider_job_id || fresh.provider_job_id !== row.provider_job_id) {
      return { ok: false, status: 409, error: RETRY_WORDS.claimed, outcome: "inflight" };
    }
    if (c.retried >= 1) return { ok: false, status: 409, error: "already retried once", outcome: "unchanged" };
  } else {
    if (fresh.status === "pending" || fresh.status === "processing") return { ok: false, status: 409, error: RETRY_WORDS.inFlight, outcome: "inflight" };
    if (fresh.status === "completed") return { ok: false, status: 400, error: RETRY_WORDS.done, outcome: "completed" };
  }
  const prompt = (fresh.prompt ?? "").trim() ? (fresh.prompt as string) : "";
  if (!prompt) return { ok: false, status: 400, error: RETRY_WORDS.noPrompt, outcome: "unchanged" };

  // ── the key ────────────────────────────────────────────────────────────────
  let key = opts.key ?? null;
  let keyInfo: { id: string; name: string; last4: string } | null = null;
  if (!key) {
    if (auto) return { ok: false, status: 428, error: RETRY_WORDS.noKey, outcome: "unchanged" };
    const active = await getActiveAtlasKey(admin, userId);
    if (!active) return { ok: false, status: 428, error: RETRY_WORDS.noKey, outcome: "unchanged" };
    key = active.key;
    keyInfo = { id: active.id, name: active.name, last4: active.last4 };
  }
  const keyName = keyInfo?.name ?? keyNameOf(fresh.params) ?? "your key";
  // OF1: the account's owner-id set (a re-upload checks the photo against it — a photo moved into the team keeps its
  // former account's id in its key); read once, before the claim — unread throws (nothing claimed, nothing sent)
  const owners = opts.ownerIds ?? (await ownerIdsOf(admin, userId));

  // ── the claim (before anything is paid) ────────────────────────────────────
  const p = isObj(fresh.params) ? fresh.params : {};
  const { settledBy: _sb, settledAt: _sa, progress: _pr, ...rest } = p;
  void _sb;
  void _sa;
  void _pr;
  const rawCarousel = isObj(p.carousel) ? p.carousel : {};
  const params: Obj = {
    ...rest,
    ...(opts.extraParams ?? {}),
    carousel: { ...rawCarousel, retried: c.retried + 1 },
    resubmittedAt: new Date().toISOString(),
    ...(keyInfo ? { atlasKey: keyInfo } : {}),
  };
  let claim = admin
    .from("generations")
    .update({ status: "processing", provider_job_id: null, error: null, completed_at: null, params, ...(keyInfo ? { atlas_key_id: keyInfo.id } : {}) })
    .eq("id", fresh.id)
    .eq("user_id", userId);
  claim = auto ? claim.eq("status", "processing").eq("provider_job_id", row.provider_job_id as string) : claim.eq("status", "failed");
  const { data: claimed, error: claimErr } = await claim.select("id");
  if (claimErr) throw new Error(`generations update (carousel retry claim): ${claimErr.message}`);
  if (!claimed?.length) return { ok: false, status: 409, error: RETRY_WORDS.claimed, outcome: "inflight" };

  // ── the submit (the stored inputs; re-uploaded once if Atlas says no to them) ──
  const failNow = async (words: string): Promise<RetryCarouselResult> => {
    const msg = auto && opts.reason ? `${opts.reason} (the automatic retry could not be sent: ${words})` : words;
    const at = new Date().toISOString();
    const { error: e } = await admin
      .from("generations")
      .update({ status: "failed", error: msg.slice(0, 600), completed_at: at })
      .eq("id", fresh.id)
      .eq("status", "processing")
      .is("provider_job_id", null);
    if (e) console.error(`carousel retry: row ${fresh.id} could not be marked failed: ${e.message}`);
    return { ok: false, status: 502, error: msg, outcome: "failed" };
  };
  const useRef = c.useRef === true;
  let inputs = c.inputs;
  let reuploaded = false;
  const reupload = async (): Promise<string | null> => {
    reuploaded = true;
    const got = await reuploadInputs(admin, userId, c, key!, useRef, left, owners);
    if (!got.ok) return got.error;
    inputs = got.inputs;
    const { error: e } = await admin
      .from("generations")
      .update({ params: { ...params, carousel: { ...(params.carousel as Obj), inputs } } })
      .eq("id", fresh.id)
      .eq("status", "processing")
      .is("provider_job_id", null);
    if (e) console.error(`carousel retry: row ${fresh.id} new inputs not recorded: ${e.message}`);
    return null;
  };
  try {
    if (!inputs || (useRef && !inputs.face)) {
      const why = await reupload();
      if (why) return failNow(why);
    }
    const send = () =>
      submitNanoEdit(key!, {
        prompt,
        images: useRef && inputs!.face ? [inputs!.photo, inputs!.face] : [inputs!.photo],
        webhookUrl: atlasWebhookUrl(),
        timeoutMs: Math.max(5_000, Math.min(60_000, left())),
      });
    let sub = await send();
    const s = !sub.ok ? sub.httpStatus : undefined;
    if (!sub.ok && s !== undefined && s >= 400 && s < 500 && s !== 401 && s !== 403 && s !== 429 && !reuploaded) {
      const why = await reupload();
      if (why) return failNow(why);
      sub = await send();
    }
    if (!sub.ok) {
      return failNow(sub.httpStatus === 401 || sub.httpStatus === 403 ? keyRefusedWords(keyName, sub.httpStatus) : sub.error);
    }

    // ── the stamp ────────────────────────────────────────────────────────────
    const jobRef = JOB_PREFIX + sub.id;
    const stamp = () =>
      admin
        .from("generations")
        .update({ provider_job_id: jobRef, status: "processing" })
        .eq("id", fresh.id)
        .eq("status", "processing")
        .is("provider_job_id", null);
    let { error: stampErr } = await stamp();
    if (stampErr) ({ error: stampErr } = await stamp());
    if (stampErr) console.error(`carousel retry: prediction ${sub.id} submitted, but row ${fresh.id} could not record it: ${stampErr.message}`);
    const job = rowToJob({ ...fresh, params, prompt, status: "processing", error: null, completed_at: null, provider_job_id: stampErr ? null : jobRef });
    return { ok: true, generationId: fresh.id, jobRef: stampErr ? null : jobRef, job, outcome: "inflight" };
  } catch (e) {
    return failNow(e instanceof Error ? e.message : String(e));
  }
}

function keyNameOf(params: unknown): string | null {
  const k = isObj(params) && isObj(params.atlasKey) ? params.atlasKey : null;
  return k && typeof k.name === "string" && k.name ? k.name : null;
}

/** The slide's photo (+ the face reference when it uses one), from OUR storage, uploaded again. */
async function reuploadInputs(
  admin: SupabaseClient,
  userId: string,
  c: CarouselParams,
  key: string,
  useRef: boolean,
  left: () => number,
  owners: readonly string[],
): Promise<{ ok: true; inputs: { photo: string; face?: string } } | { ok: false; error: string }> {
  if (left() < 20_000) return { ok: false, error: "Ran out of time uploading the photo; nothing was generated. Try again." };
  if (!c.photoUrl || ownStoragePathError(c.photoUrl, owners)) return { ok: false, error: "The slide's photo is not one of your files any more." };
  const photo = await uploadPicture(key, c.photoUrl, "The photo", "photo", Math.min(120_000, left() - 10_000));
  if (!photo.ok) return { ok: false, error: photo.keyStatus ? keyRefusedWords("your key", photo.keyStatus) : photo.error };
  if (!useRef) return { ok: true, inputs: { photo: photo.url } };
  const asset = c.faceAssetId ? await getCharacterAssetForUser(admin, userId, c.faceAssetId) : null;
  if (!asset || asset.role !== "face") return { ok: false, error: "The slide's face picture is gone from the character." };
  const face = await uploadPicture(key, asset.url, "The face picture", "face", Math.min(120_000, left() - 10_000));
  if (!face.ok) return { ok: false, error: face.keyStatus ? keyRefusedWords("your key", face.keyStatus) : face.error };
  return { ok: true, inputs: { photo: photo.url, face: face.url } };
}
