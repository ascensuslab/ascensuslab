import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { submitWan, uploadMedia, type WanRefer } from "@/lib/atlas";
import { getAtlasKeyForUser } from "@/lib/atlasKeyStore";
import { atlasWebhookUrl } from "@/lib/atlasWebhook";
import { estWanUsd, WAN_USD_PER_SECOND } from "@/lib/pricing";
import { compose, MAX_PROMPT_CHARS } from "@/lib/wan/compose";
import {
  downloadOwnMedia, dropTempDir, fetchOwnMedia, makeTempDir, MAX_CLIP_BYTES, MAX_PICTURE_BYTES,
  probeClip, WanMediaError, type ClipProbe,
} from "@/lib/wan/media";
import { CLIP_MISSING, clipIsTooLong, clipTooLong, readAnalysisExtras, readWanJob } from "@/lib/wan/request";
import { wanSettings } from "@/lib/wan/settings";
import {
  WanJobError, hasPic, picUrl,
  type ComposeResult, type WanRatio, type WanResolution, type WanSettingsInput, type WanUpload,
} from "@/lib/wan/types";
import { WAN_JOB_PREFIX } from "@/lib/wanSettle";

// Wan 3.0 character replacement on Atlas Cloud, on the USER's own Atlas key (BYOK, like
// carousels: Atlas bills them directly, the app charges no credits — creditCost 0).
//   GET  → { usdPerSecond: Record<WanResolution, number> } — WAN_USD_PER_SECOND, Atlas's price per
//          second of output for each resolution, for the Studio's cost line.
//   POST { id?, job, settings, analysisUsd?, analysis? } → { generationId, jobRef, prompt, settings, usd }
// The SERVER composes the prompt (compose(): the Studio's copy is a preview, this one ships) and
// measures the clip itself (ffmpeg). Refused before anything is written: more than 3 people,
// a file that is not ours, no Atlas key (428 no_atlas_key), a job Wan cannot take (WanJobError,
// its words, 400), a prompt over 20 000 characters, a clip over 15 s, clip + video over 30 s.
// Then, in this order (rule 16 — nothing is lost if the page closes):
//   1. the generations row is inserted: pending, the [video] label, everything Reuse needs —
//      under the Studio's own card id when it sends one (`id`, a UUID), so the Realtime INSERT
//      heard while the files upload lands on that card; that id already taken → 409, nothing written;
//   2. each file is fetched from R2 and uploaded to Atlas — pictures in @Image order, then the clip;
//   3. generateVideo is submitted (webhook_url in prod) → the row becomes "atlas:<id>", processing.
// Any failure after 1. marks the row failed and answers 502. Settling (webhook, reconcile, cron)
// is src/lib/wanSettle.ts. The key is never logged.

export const maxDuration = 300;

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
  outfit: "outfit picture", background: "background picture",
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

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
  u.char === null ? `The ${ROLE_NAME[u.role]}` : `Subject ${u.char + 1}'s ${ROLE_NAME[u.role]}`;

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
    if (left() < 40_000) throw new Error("Ran out of time uploading the files to Atlas; nothing was generated. Try again.");
    const isClip = u.role === "video";
    const file = isClip
      ? { bytes: await readFile(clip.path), contentType: clip.contentType }
      : await fetchOwnMedia(u.url, MAX_PICTURE_BYTES, uploadWhat(u));
    const type = file.contentType || (isClip ? "video/mp4" : "image/jpeg");
    const up = await uploadMedia(key, file.bytes, fileName(u, type), type, { timeoutMs: Math.min(180_000, left() - 30_000) });
    if (!up.ok) throw new Error(`Uploading ${u.token} to Atlas failed: ${up.error}`);
    refers.push({ url: up.url, type: isClip ? "video" : "image" });
  }
  return refers;
}

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  return NextResponse.json({ usdPerSecond: WAN_USD_PER_SECOND });
}

export async function POST(req: NextRequest) {
  const deadline = Date.now() + (maxDuration - 20) * 1000;
  const left = () => deadline - Date.now();
  let admin: SupabaseClient | null = null;
  let rowId: string | null = null;
  let tmp: string | null = null;
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

    const body = (await req.json().catch(() => null)) as Obj | null;
    const read = readWanJob(isObj(body) ? body.job : undefined);
    if (!read.ok) return NextResponse.json({ error: read.error }, { status: 400 });
    const job = read.job;
    if (!hasPic(job.clip)) return NextResponse.json({ error: CLIP_MISSING }, { status: 400 });

    admin = createAdminClient();
    const key = await getAtlasKeyForUser(admin, user.id);
    if (!key) return NextResponse.json({ error: "no_atlas_key" }, { status: 428 });

    let composed: ComposeResult;
    try {
      composed = compose(job);
    } catch (e) {
      if (e instanceof WanJobError) return NextResponse.json({ error: e.message }, { status: 400 });
      throw e;
    }
    if (composed.prompt.length > MAX_PROMPT_CHARS) {
      return NextResponse.json({
        error: `The prompt is ${composed.prompt.length.toLocaleString("en-US")} characters; Wan 3.0 takes at most 20,000 characters.`,
      }, { status: 400 });
    }

    tmp = await makeTempDir();
    const clipPath = join(tmp, "clip");
    const clipFile = await downloadOwnMedia(picUrl(job.clip), clipPath, MAX_CLIP_BYTES, "The clip");
    const probe = await probeClip(clipPath);
    if (clipIsTooLong(probe.seconds)) return NextResponse.json({ error: clipTooLong(probe.seconds) }, { status: 400 });
    const settings = wanSettings((isObj(body?.settings) ? body.settings : {}) as WanSettingsInput, probe.seconds);

    // ── 1. the row ──────────────────────────────────────────────────────────
    if (!UUID_RE.test(user.id)) throw new Error("unexpected non-UUID user id");
    const askedId = body?.id; // the optimistic card's id; anything but a UUID → a fresh one
    const id = typeof askedId === "string" && UUID_RE.test(askedId) ? askedId.toLowerCase() : randomUUID();
    const usd = estWanUsd(settings.duration, settings.resolution);
    const spent = Number(body?.analysisUsd);
    const extras = readAnalysisExtras(body?.analysis);
    const params = {
      wan: true,
      // the job as composed (every file an R2 URL) + the clip's measured length: Reuse reloads it
      job: { ...job, clip: { ...(job.clip as object), seconds: probe.seconds } },
      prompt: composed.prompt,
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
      analysisUsd: Number.isFinite(spent) && spent >= 0 && spent < 5 ? spent : 0, // app spend (OpenRouter)
      creditCost: 0,
      seed: settings.seed ?? null,
      ...nominalSize(settings.resolution, settings.ratio, probe),
    };
    const label = `[video] wan3 · ${settings.duration}s · ${settings.resolution} — ${(job.goal || job.user || "").slice(0, 80)}`;
    const { error: insertErr } = await admin.from("generations").insert({
      id,
      user_id: user.id,
      status: "pending",
      endpoint: "atlas",
      model: "wan3",
      mode: "video",
      sampler_backend: "atlas",
      prompt: label,
      params,
      r2_prefix: `generations/${user.id}/${id}`,
    });
    // the id is the primary key: taken = this same job was sent already (a replayed POST) — the
    // first one owns the row, so nothing is written here and nothing is marked failed
    if (insertErr?.code === "23505") return NextResponse.json({ error: "that job was already sent" }, { status: 409 });
    if (insertErr) throw new Error(`generations insert: ${insertErr.message}`);
    rowId = id;

    // ── 2. the files ────────────────────────────────────────────────────────
    const refers: WanRefer[] = WAN_REFERS_DIRECT_R2
      ? composed.uploads
          .filter((u) => u.role !== "video")
          .map((u): WanRefer => ({ url: u.url, type: "image" }))
          .concat([{ url: picUrl(job.clip), type: "video" }])
      : await uploadRefers(key, composed.uploads, { path: clipPath, contentType: clipFile.contentType }, left);

    // ── 3. the submit ───────────────────────────────────────────────────────
    if (left() < 15_000) throw new Error("Ran out of time before submitting to Atlas; nothing was generated. Try again.");
    const sub = await submitWan(key, {
      prompt: composed.prompt.trim(), // serve.py strips it before atlas.run: no trailing newline
      refers,
      settings,
      webhookUrl: atlasWebhookUrl(),
      timeoutMs: Math.min(60_000, left()),
    });
    if (!sub.ok) throw new Error(sub.error);
    const jobRef = WAN_JOB_PREFIX + sub.id;
    const stamp = () => admin!.from("generations").update({ provider_job_id: jobRef, status: "processing" }).eq("id", id);
    let { error: stampErr } = await stamp();
    if (stampErr) ({ error: stampErr } = await stamp());
    if (stampErr) {
      // the prediction IS running (and billed): never mark this row failed
      rowId = null;
      console.error(`wan: prediction ${sub.id} submitted, but row ${id} could not record it: ${stampErr.message}`);
      return NextResponse.json({
        error: `The video was submitted to Atlas (prediction ${sub.id}) but could not be recorded: ${stampErr.message}`,
      }, { status: 500 });
    }
    return NextResponse.json({ generationId: id, jobRef, prompt: composed.prompt, settings, usd });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (rowId && admin) {
      const { error } = await admin
        .from("generations")
        .update({ status: "failed", error: message.slice(0, 600), completed_at: new Date().toISOString() })
        .eq("id", rowId)
        .in("status", ["pending", "processing"]);
      if (error) console.error(`wan: row ${rowId} could not be marked failed: ${error.message}`);
      return NextResponse.json({ error: message }, { status: 502 });
    }
    if (err instanceof WanMediaError || err instanceof WanJobError) {
      return NextResponse.json({ error: message }, { status: 400 });
    }
    return NextResponse.json({ error: message }, { status: 500 });
  } finally {
    await dropTempDir(tmp);
  }
}
