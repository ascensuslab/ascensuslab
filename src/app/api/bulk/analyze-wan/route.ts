import { NextRequest, NextResponse } from "next/server";
import { join } from "node:path";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { BULK_WAN_MIGRATION, isMissingColumn, loadWanItem, wanItemJob, type WanItemParams } from "@/lib/bulkWan";
import { runAnalysis, WanAnalysisError, type WanMediaLoader } from "@/lib/wan/analyze";
import { compose, mergeAnalysis, MAX_PROMPT_CHARS } from "@/lib/wan/compose";
import {
  downloadOwnMedia, dropTempDir, makeTempDir, MAX_CLIP_BYTES,
  prepClipFileForLlm, prepImageForLlm, probeClip, WanMediaError,
} from "@/lib/wan/media";
import { CLIP_MISSING, clipIsTooLong, clipTooLong, readWanJob, type WanFile } from "@/lib/wan/request";
import { WanJobError, hasPic, picUrl, type WanAnalyzeResult, type WanJob } from "@/lib/wan/types";

// Bulk · Wan 3.0 — POST /api/bulk/analyze-wan { itemId } → { analysis, usd, checks, prompt }
// (docs/CHARACTERS_BULK_WAN.md §8.3): Gemini's analysis of ONE clip of a Wan batch, the same
// runAnalysis the Studio's /api/video/analyze runs (app spend, the app's OpenRouter key; the
// user's Atlas key is not involved). The engine calls it per item, 3 at a time, before any submit.
// Checks: signed in (401) · the item and its batch are the user's and a Wan batch (404) · the
// batch not cancelled (409) · already analyzed → 200 with the stored analysis (idempotent,
// nothing is called again). The job = the clip + the batch's character snapshot and background +
// the clip's own notes / extra instruction (else the batch's) + describe, read like a Studio
// job (readWanJob). The clip is downloaded once into a temp folder (always removed), measured
// (over 14 s → refused) and inlined from there. The answer is merged into a copy of the job
// (mergeAnalysis) and composed; the item then stores params {…, analysis, analysisUsd,
// analyzedAt, seconds, job: the merged job with its clip {url, name, seconds}} — what
// /api/bulk/generate-wan submits as it is — and prompt = the composed prompt (display only).
// Any failure after the lookup marks the item failed with error "analysis: <message>" (a Retry
// re-runs those) and answers the message: 400 (a file, the clip's length, a job Wan cannot take),
// 422 (Gemini refused), 502 (Gemini failed), 500. Both writes are conditional on the item still
// having no prompt, so two tabs analyzing one clip converge on the first stored answer.

export const maxDuration = 300;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** A refusal found after the lookup: the item fails with it. */
class ItemFailure extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** The answer for an analysis the item already holds. `checks` = what mergeAnalysis returns:
 *  Gemini's own problems, then the answer checks. */
function stored(a: WanAnalyzeResult, usd: number | undefined, prompt: string | null) {
  const checks = [...(a.analysis?.problems ?? []), ...(a.checks ?? [])];
  return { analysis: a, usd: typeof usd === "number" ? usd : (a.usd ?? 0), checks, prompt, cached: true };
}

export async function POST(req: NextRequest) {
  const started = Date.now();
  let tmp: string | null = null;
  let failItem: ((message: string) => Promise<void>) | null = null;
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

    const body = await req.json().catch(() => null);
    const admin = createAdminClient();
    const found = await loadWanItem(admin, user.id, isObj(body) ? body.itemId : undefined);
    if (!found.ok) return NextResponse.json({ error: found.error }, { status: found.status });
    const { item, batch } = found;
    const p: WanItemParams = item.params ?? {};
    if (p.analysis) return NextResponse.json(stored(p.analysis, p.analysisUsd, item.prompt));

    // from here on a failure is this item's (never over an answer another call stored meanwhile)
    failItem = async (message) => {
      const { error } = await admin
        .from("bulk_items")
        .update({ status: "failed", error: `analysis: ${message}` })
        .eq("id", item.id)
        .eq("user_id", user.id)
        .is("prompt", null);
      if (error) console.error(`analyze-wan: item ${item.id} could not be marked failed: ${error.message}`);
    };

    const read = readWanJob(wanItemJob(item, batch.params));
    if (!read.ok) throw new ItemFailure(read.error, 400);
    const job = read.job;
    if (!hasPic(job.clip)) throw new ItemFailure(CLIP_MISSING, 400);
    if (job.characters.some((c) => !hasPic(c.face))) throw new ItemFailure("Every person needs a face picture first.", 400);

    tmp = await makeTempDir();
    const dir = tmp;
    const clipPath = join(dir, "clip");
    await downloadOwnMedia(picUrl(job.clip), clipPath, MAX_CLIP_BYTES, "The clip");
    const { seconds } = await probeClip(clipPath);
    if (clipIsTooLong(seconds)) throw new ItemFailure(clipTooLong(seconds), 400);

    // the clip is already here; pictures are fetched (own storage only) and shrunk per call
    const media: WanMediaLoader = (it) =>
      it.kind === "video" ? prepClipFileForLlm(clipPath, dir) : prepImageForLlm(it.src, it.what);
    const result = await runAnalysis(job, seconds, { media, deadline: started + (maxDuration - 15) * 1000 });

    const merged: WanJob = { ...job };
    const checks = mergeAnalysis(merged, result);
    const composed = compose(merged); // a WanJobError → the item fails with its words
    if (composed.prompt.length > MAX_PROMPT_CHARS) {
      throw new ItemFailure(
        `The prompt is ${composed.prompt.length.toLocaleString("en-US")} characters; Wan 3.0 takes at most 20,000 characters.`,
        400,
      );
    }

    const params: WanItemParams = {
      ...p,
      analysis: result,
      analysisUsd: result.usd,
      analyzedAt: new Date().toISOString(),
      seconds,
      job: { ...merged, clip: { ...(job.clip as WanFile), seconds } as WanFile },
    };
    const { data: saved, error } = await admin
      .from("bulk_items")
      .update({ params, prompt: composed.prompt, status: "captioned", error: null })
      .eq("id", item.id)
      .eq("user_id", user.id)
      .is("prompt", null)
      .select("id");
    if (error) throw new Error(isMissingColumn(error.code) ? BULK_WAN_MIGRATION : `bulk_items update: ${error.message}`);
    if (!saved?.length) {
      // another call stored its answer first: converge on that one
      const { data: won } = await admin.from("bulk_items").select("prompt, params").eq("id", item.id).maybeSingle();
      const theirs = (won?.params ?? null) as WanItemParams | null;
      if (theirs?.analysis) return NextResponse.json(stored(theirs.analysis, theirs.analysisUsd, won?.prompt ?? null));
      throw new Error("the item changed while it was being analyzed; try again");
    }
    return NextResponse.json({ analysis: result, usd: result.usd, checks, prompt: composed.prompt });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status =
      err instanceof ItemFailure
        ? err.status
        : err instanceof WanMediaError || err instanceof WanJobError
          ? 400
          : err instanceof WanAnalysisError
            ? err.status
            : 500;
    if (failItem) await failItem(message);
    return NextResponse.json({ error: message }, { status });
  } finally {
    await dropTempDir(tmp);
  }
}
