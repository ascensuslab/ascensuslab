import { NextRequest, NextResponse } from "next/server";
import { join } from "node:path";
import { createClient } from "@/lib/supabase/server";
import { runAnalysis, WanAnalysisError, type WanMediaLoader } from "@/lib/wan/analyze";
import {
  downloadOwnMedia, dropTempDir, makeTempDir, MAX_CLIP_BYTES,
  prepClipFileForLlm, prepImageForLlm, probeClipSeconds, WanMediaError,
} from "@/lib/wan/media";
import { CLIP_MISSING, clipIsTooLong, clipTooLong, readWanJob } from "@/lib/wan/request";
import { hasPic, picUrl } from "@/lib/wan/types";

// Wan 3.0 — POST /api/video/analyze { job } → WanAnalyzeResult (docs/WAN30_PORT.md, handoff §5).
// Gemini 3.8 Flash watches the clip and works out who each character replaces, who stays, a few
// clip facts, the changes the user's notes ask for and a short description; a second call, at the
// same time, sizes each woman's body picture (src/lib/wan/analyze.ts). Runs on the app's
// OpenRouter key (like the carousel planner) — the user's Atlas key is not involved.
// Nothing is persisted: the Studio merges the answer into the job (mergeAnalysis) and sends its
// cost back with the generate call (params.analysisUsd).
// Every file must be one of OUR storage URLs (400 otherwise). The clip is downloaded once into a
// temp folder — measured there (a clip over 15 s is refused before any Gemini call) and inlined
// from there — and the folder is always removed.

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const started = Date.now();
  let tmp: string | null = null;
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

    const body = (await req.json().catch(() => null)) as { job?: unknown } | null;
    const read = readWanJob(body?.job);
    if (!read.ok) return NextResponse.json({ error: read.error }, { status: 400 });
    const job = read.job;
    if (!job.characters.length) return NextResponse.json({ error: "The job has no characters." }, { status: 400 });
    if (!hasPic(job.clip)) return NextResponse.json({ error: CLIP_MISSING }, { status: 400 });
    // the page's rule: Gemini is told about every person, so every person needs a face first
    if (job.characters.some((c) => !hasPic(c.face))) {
      return NextResponse.json({ error: "Every person needs a face picture first." }, { status: 400 });
    }

    tmp = await makeTempDir();
    const dir = tmp;
    const clipPath = join(dir, "clip");
    await downloadOwnMedia(picUrl(job.clip), clipPath, MAX_CLIP_BYTES, "The clip");
    const seconds = await probeClipSeconds(clipPath);
    if (clipIsTooLong(seconds)) return NextResponse.json({ error: clipTooLong(seconds) }, { status: 400 });

    // the clip is already here; pictures are fetched (own storage only) and shrunk per call
    const media: WanMediaLoader = (it) =>
      it.kind === "video" ? prepClipFileForLlm(clipPath, dir) : prepImageForLlm(it.src, it.what);
    const result = await runAnalysis(job, seconds, { media, deadline: started + (maxDuration - 15) * 1000 });
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof WanMediaError) return NextResponse.json({ error: err.message }, { status: 400 });
    if (err instanceof WanAnalysisError) return NextResponse.json({ error: err.message }, { status: err.status });
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  } finally {
    await dropTempDir(tmp);
  }
}
