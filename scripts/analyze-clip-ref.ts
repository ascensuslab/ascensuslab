// The goldens' reference for the Wan who's-who and body-size calls (workflows-nodes-golden, workflows-parity-golden):
// Gemini's analysis of one Wan job's clip as the app made it before the workflow llm node, composed from the libs
// (src/lib/wan/** stays untouched). The clip (one of OUR storage files: media.ts checks before every fetch) is downloaded
// once into a temp folder, measured (over 14 s → refused BEFORE any Gemini call), inlined from there; pictures are
// fetched and shrunk per call; the folder is always removed.

import { join } from "node:path";
import { runAnalysis, type WanMediaLoader } from "@/lib/wan/analyze";
import {
  downloadOwnMedia, dropTempDir, makeTempDir, MAX_CLIP_BYTES,
  prepClipFileForLlm, prepImageForLlm, probeClipSeconds, WanMediaError,
} from "@/lib/wan/media";
import { CLIP_MISSING, clipIsTooLong, clipTooLong } from "@/lib/wan/request";
import { hasPic, picUrl, type WanAnalyzeResult, type WanJob } from "@/lib/wan/types";

export type AnalyzedClip = { result: WanAnalyzeResult; seconds: number };

/** The job's clip measured + Gemini's analysis (runAnalysis), bounded by `deadlineMs`. Throws WanMediaError (a file
 *  to change: not ours, unreadable, over 14 s) or WanAnalysisError (Gemini refused / failed — its status). */
export async function analyzeOwnClip(job: WanJob, deadlineMs: number, key: string): Promise<AnalyzedClip> {
  if (!hasPic(job.clip)) throw new WanMediaError(CLIP_MISSING);
  let tmp: string | null = null;
  try {
    tmp = await makeTempDir();
    const dir = tmp;
    const clipPath = join(dir, "clip");
    await downloadOwnMedia(picUrl(job.clip), clipPath, MAX_CLIP_BYTES, "The clip");
    const seconds = await probeClipSeconds(clipPath);
    if (clipIsTooLong(seconds)) throw new WanMediaError(`${clipTooLong(seconds)}`);
    const media: WanMediaLoader = (it) => (it.kind === "video" ? prepClipFileForLlm(clipPath, dir) : prepImageForLlm(it.src, it.what));
    const result = await runAnalysis(job, seconds, { media, deadline: deadlineMs, key });
    return { result, seconds };
  } finally {
    await dropTempDir(tmp);
  }
}
