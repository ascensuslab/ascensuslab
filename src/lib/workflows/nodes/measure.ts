// Workflows node `measure` (docs/WORKFLOWS.md §4 NN, 2026-10-07) — instant, free: one of the user's clips on our
// storage, downloaded to a temp folder and measured by ffmpeg exactly as the cores measure it (probeClip,
// src/lib/wan/media.ts: the demuxer forced from the magic bytes, file protocol only, Duration + the first video
// stream's size, a ±90° rotation turned) → seconds, width, height, fps. `maxSeconds` refuses a longer clip with
// today's words: the Wan cap (14 s) in clipTooLong's, any other cap in the same shape. The folder is always removed.
// fps: probeClip reports none today — null until it does (NOTES §Glue has the one-line diff); read through a loose
// view so the node picks it up the day it lands.

import { join } from "node:path";
import { ownerSetOf } from "@/lib/storageOwners";
import { ownStoragePathError } from "@/lib/upscaleStart";
import { CLIP_MAX_SECONDS } from "@/lib/wan/compose";
import { MAX_CLIP_BYTES, WanMediaError, downloadOwnMedia, dropTempDir, makeTempDir, probeClip } from "@/lib/wan/media";
import { CLIP_MISSING, clipTooLong } from "@/lib/wan/request";
import type { NodeDef, NodeInput, NodeStartResult } from "@/lib/workflows/types";

const F = (name: string, kind: NodeInput["kind"], label: string, description: string, more: Partial<NodeInput> = {}): NodeInput =>
  ({ name, label, description, kind, required: false, ...more });
/** the cores' 0.05 s grace (clipIsTooLong, upscaleStart) */
const GRACE_S = 0.05;

/** The refusal for a clip over `max` seconds: the Wan cap in today's words, any other cap alike. Pure. */
export function tooLongWords(seconds: number, max: number): string {
  if (max === CLIP_MAX_SECONDS) return clipTooLong(seconds);
  return `The clip is ${seconds.toFixed(1)} s. This step takes at most ${max} s — trim it first.`;
}

export const measureNode: NodeDef = {
  kind: "measure",
  title: "Measure",
  description: "Measures one of your clips (ffmpeg): its length, size and frame rate. With a cap, a longer clip is refused.",
  paid: false,
  timeoutS: 60,
  maxTimeoutS: 180,
  retryable: true,
  inputs: [
    F("video", "upload", "Clip", "One of your clips on our storage.", { required: true, accept: "video", widget: "clip" }),
    F("maxSeconds", "number", "Longest", "Refuse a clip longer than this (the Video built-in: 14 s; Upscale: 60 s).", { nullable: true, min: 0.1, widget: "number" }),
  ],
  outputs: [
    { key: "seconds", type: "number", description: "the clip's length" },
    { key: "width", type: "number", description: "the picture's width (rotation applied); null when unknown" },
    { key: "height", type: "number", description: "the picture's height; null when unknown" },
    { key: "fps", type: "number", description: "frames per second; null when unknown" },
  ],
  estimate: () => ({ usd: 0, estimated: false, text: "free", paidBy: "none" }),
  start: async (ctx, w): Promise<NodeStartResult> => {
    const url = typeof w.video === "string" ? w.video.trim() : "";
    if (!url) return { ok: false, status: 400, error: CLIP_MISSING };
    // OF1: the run's account's owner-id set (a clip moved into the team keeps its former account's id in its key)
    if (ownStoragePathError(url, ownerSetOf(ctx))) return { ok: false, status: 400, error: "The clip must be one of your own files on our storage." };
    const max = typeof w.maxSeconds === "number" && Number.isFinite(w.maxSeconds) && w.maxSeconds > 0 ? w.maxSeconds : null;
    let tmp: string | null = null;
    try {
      tmp = await makeTempDir();
      const path = join(tmp, "clip");
      await downloadOwnMedia(url, path, MAX_CLIP_BYTES, "The clip");
      const probe = await probeClip(path);
      if (max !== null && probe.seconds > max + GRACE_S) return { ok: false, status: 400, error: tooLongWords(probe.seconds, max) };
      const fps = (probe as { fps?: unknown }).fps;
      return {
        ok: true,
        outputs: {
          seconds: probe.seconds, // as the cores read it (wanSettings, the clip + video rule)
          width: probe.width,
          height: probe.height,
          fps: typeof fps === "number" && Number.isFinite(fps) ? fps : null,
        },
      };
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      if (e instanceof WanMediaError) return { ok: false, status: 400, error: message };
      return { ok: false, status: 500, error: message, transient: true };
    } finally {
      await dropTempDir(tmp);
    }
  },
};
