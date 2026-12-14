// Workflows node `media` (RL1, 2026-11-30) — instant, free: the plain ffmpeg work a reel recipe needs, on the worker
// (Trigger.dev ships ffmpeg), so nothing runs on anyone's computer. One of three `op`s, each reading only our own
// storage (the account's files or a shared trending copy) and writing its result next to the user's uploads:
//   trim    the reel's first `seconds` (whole seconds, ≤ 30) as an MP4 (H.264 CRF 16 + AAC); with `box` {x, y, w, h}
//           (pixels) that area is blurred (the burned-in captions: a box blur sized to the box, as the batch did)
//   frame   one still at `at` seconds, lossless PNG at full size (the swap's input: never scaled)
//   export  the 1×4 review video: [clip | depth | swap | video], each fitted into 480×854, as long as `video`
//   clean   (12-01) a cut-out with the room under its see-through part erased: Bria keeps the picture's room in the
//           colour of the transparent pixels and Wan ignores transparency, so Wan saw the room. The colour laid on white
//           by its own alpha (soft edges blend to white), the alpha kept: the same cut-out to a viewer, plain white to Wan
//   maskcut (12-02) a cut-out from a picture and SAM 3's mask of her (white = her): the mask is the alpha, and under
//           the transparent part the colour is plain white (as `clean` leaves it) — the owner's pick over Bria
//   room    (CSW6) the room-only depth map: `depth` with the woman of `mask` (SAM 3's, white = her) filled from the room
//           around her — src/lib/characterSwap/roomDepth.ts on raw pixels (sharp decodes), a grey PNG
//   split   (CB4, 2026-12-02) the Carousel's 2×2 grids (`grids`, a list; an empty place = a grid not made) each cut into
//           its four panels — a plain crop, nothing else (no resize): src/lib/carousel/grid.ts gridCrops (floor(W/2) ×
//           floor(H/2); TL · TR · BL · BR; 3584×4800 → 4 × 1792×2400), each panel a lossless PNG (its ICC profile kept);
//           the grids themselves are never touched. Outputs `urls` (four per grid, in order; four nulls for a grid not
//           made), `url` the first made, width / height the panel's. CM1 (2026-12-12): each cut panel is an output too —
//           one completed $0 generations row per panel (lib/carousel/cutRows.ts gridCutRow: the character's, the step's
//           stamp, "Grid 1 · 2/4"), ids per (step, grid, panel) and written as one upsert: a retry or a re-entered
//           step never makes a second set. A failed write fails the step (transient) — the outputs and the rows agree
//   points  (HW1, 2026-12-12) SAM 3's click points on her: MediaPipe pose on the clip's first frame (lib/happywan/
//           driver.py) → `points` [{ x, y, label: 1 }] in the clip's pixels ([] = no pose found)
//   driver  (HW1) the HappyWan swap's driver video: `video` (the clip) with her area of `mask` (SAM 3's mask video,
//           white = her) darkened — grown `grow` px with a soft edge — and her pose skeleton drawn inside, the room as
//           it is; H.264 CRF 18 with the clip's sound
//   fit     (HW2) a video made from the clip (Motion control's depth map) brought back to it: scaled to `like`'s size,
//           30 fps, `like`'s sound; H.264 CRF 18 (the HappyWan depth test's ffmpeg line)
//   still   (PC1, 2026-12-14) Pose control's Skeleton: `image` (the picture) with her area of `mask` (SAM 3's image mask,
//           white = her) darkened — grown `grow` px with a soft edge — and her DWPose skeleton drawn inside, the room as
//           it is (lib/happywan/driver.py still); a PNG at the picture's size. Outputs `found`: the body points seen.
//           PC4/PC5: with `base` (the depth map) her area of it is blurred and the skeleton drawn on that, nothing darkened
//   face    (HFD1, 2026-12-13) Motion control's "Depth map + face" driver: `video` (the fitted depth map) with her face
//           marks from `like` (the clip) drawn on it — lib/happywan/driver.py face: red lips (an open mouth black),
//           green eyelids, brows and pupils, nothing where no face is found; H.264 CRF 18 with the depth map's sound (the
//           clip's). Outputs `faces`: the frames that had a face
// trim's `fps` (HW1): at most this many frames a second (SAM 3 video tracks 300 frames: 10 s at 30 fps).
// Outputs: url (the file on our storage), seconds / width / height (a trim's or an export's, measured after).
// The temp folder is always removed. A file that is not ours, or not a video / picture, is refused in plain words.

import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { join } from "node:path";
import { ownerSetOf } from "@/lib/storageOwners";
import { R2_PUBLIC, headR2, putBytesToR2 } from "@/lib/r2";
import { ownStoragePathError } from "@/lib/upscaleStart";
import { roomDepthPng } from "@/lib/characterSwap/roomDepthFile";
import { gridCrops } from "@/lib/carousel/grid";
import { gridCutRow } from "@/lib/carousel/cutRows";
import { driverVideo, faceMarksVideo, herPoints, skeletonPicture } from "@/lib/happywan/driverFile";
import { cutGenerationId } from "@/lib/workflows/ids";
import {
  DEMUXER, MAX_CLIP_BYTES, MAX_PICTURE_BYTES, WanMediaError, clipKind, downloadOwnMedia, dropTempDir, makeTempDir, probeClip, runFfmpeg,
} from "@/lib/wan/media";
import type { NodeDef, NodeInput, NodeStartResult } from "@/lib/workflows/types";

const F = (name: string, kind: NodeInput["kind"], label: string, description: string, more: Partial<NodeInput> = {}): NodeInput =>
  ({ name, label, description, kind, required: false, ...more });

export const MEDIA_OPS = ["trim", "frame", "export", "room", "clean", "split", "maskcut", "points", "driver", "fit", "face", "still"] as const;
export type MediaOp = (typeof MEDIA_OPS)[number];
const FFMPEG_MS = 240_000;
/** CB4: a 4K grid (3584×4800) as a PNG can pass the pictures' 32 MB — its own cap */
const GRID_MAX_BYTES = 96 * 1024 * 1024;
/** at most this many grids in one split (the Carousel's GRID_MAX is 3) */
const GRID_SPLIT_MAX = 6;
const PANEL = { w: 480, h: 854 } as const;

export type Box = { x: number; y: number; w: number; h: number };

/** a box inside a W×H picture, even-sized (x264 wants even crops), or null when it is missing / empty. Pure. */
export function boxIn(v: unknown, W: number, H: number): Box | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const n = (k: string) => (typeof o[k] === "number" && Number.isFinite(o[k]) ? Math.round(o[k] as number) : NaN);
  let x = Math.max(0, n("x")), y = Math.max(0, n("y"));
  const x1 = Math.min(W, x + n("w")), y1 = Math.min(H, y + n("h"));
  if (![x, y, x1, y1].every(Number.isFinite)) return null;
  const w = Math.floor((x1 - x) / 2) * 2, h = Math.floor((y1 - y) / 2) * 2;
  if (w < 8 || h < 8) return null;
  x = Math.min(x, W - w);
  y = Math.min(y, H - h);
  return { x, y, w, h };
}

/** the trim's filter: the box blurred in place (the batch's radii: luma h/4 in 2–16, chroma h/8 in 1–8); with `fps` the
 *  result is brought down to it (HW1). Pure. */
export function blurFilter(b: Box, fps: number | null = null): string {
  const lr = Math.max(2, Math.min(16, Math.floor(b.h / 4)));
  const cr = Math.max(1, Math.min(8, Math.floor(b.h / 8)));
  return `[0:v]split[a][b];[b]crop=${b.w}:${b.h}:${b.x}:${b.y},boxblur=lr=${lr}:lp=3:cr=${cr}:cp=3[bl];[a][bl]overlay=${b.x}:${b.y}${fps ? `,fps=${fps}` : ""}[v]`;
}

/** HW1: the frame rate a trim brings the clip down to — `max` when the clip runs faster (by more than a rounding),
 *  else null (left as it is). Pure. */
export function fpsCapOf(clipFps: number | null | undefined, max: unknown): number | null {
  if (typeof max !== "number" || !Number.isFinite(max) || max <= 0) return null;
  const cap = Math.round(max);
  return typeof clipFps === "number" && Number.isFinite(clipFps) && clipFps > cap + 0.5 ? cap : null;
}

/** the cut-out at `path` with its see-through part's colour made plain white (the colour over white by its alpha), the
 *  alpha kept — as PNG bytes with its size. A picture with no alpha comes back as it is, re-encoded as PNG. */
export async function cleanCutoutPng(path: string): Promise<{ png: Buffer; width: number; height: number }> {
  const meta = await sharp(path, { failOn: "none" }).metadata();
  const width = meta.width ?? 0, height = meta.height ?? 0;
  if (!width || !height) throw new WanMediaError("The cut-out is not a picture.");
  const rgb = await sharp(path, { failOn: "none" }).flatten({ background: "#ffffff" }).removeAlpha().raw().toBuffer();
  const alpha = await sharp(path, { failOn: "none" }).ensureAlpha().extractChannel(3).raw().toBuffer();
  const png = await sharp(rgb, { raw: { width, height, channels: 3 } })
    .joinChannel(alpha, { raw: { width, height, channels: 1 } })
    .png()
    .toBuffer();
  return { png, width, height };
}

/** CB4: the 2×2 grid at `path` → its four panels (gridCrops: TL, TR, BL, BR), each a plain crop saved as a lossless PNG
 *  (the input's ICC profile kept: no colour conversion, no resize), with the panel's size. */
export async function splitGridPngs(path: string): Promise<{ pngs: Buffer[]; width: number; height: number }> {
  const meta = await sharp(path, { failOn: "none" }).metadata();
  const boxes = gridCrops(meta.width ?? 0, meta.height ?? 0);
  if (boxes.length !== 4 || boxes[0].width < 8 || boxes[0].height < 8) throw new WanMediaError("The grid is not a picture.");
  const pngs: Buffer[] = [];
  for (const b of boxes) pngs.push(await sharp(path, { failOn: "none" }).extract(b).keepIccProfile().png().toBuffer());
  return { pngs, width: boxes[0].width, height: boxes[0].height };
}

/** the picture at `path` cut out by the mask at `maskPath` (white = keep; stretched to the picture's size): the mask as
 *  the alpha, the colour laid on white by it — so the hidden part is plain white, as cleanCutoutPng leaves it. */
export async function maskCutoutPng(path: string, maskPath: string): Promise<{ png: Buffer; width: number; height: number }> {
  const meta = await sharp(path, { failOn: "none" }).metadata();
  const width = meta.width ?? 0, height = meta.height ?? 0;
  if (!width || !height) throw new WanMediaError("The picture is not a picture.");
  const rgb = await sharp(path, { failOn: "none" }).flatten({ background: "#ffffff" }).removeAlpha().raw().toBuffer();
  const alpha = await sharp(maskPath, { failOn: "none" }).flatten({ background: "#000000" }).resize(width, height, { fit: "fill" }).greyscale().raw().toBuffer();
  const out = Buffer.alloc(width * height * 4);
  for (let i = 0, j = 0; i < width * height; i++, j += 4) {
    const a = alpha[i];
    out[j] = Math.round((rgb[i * 3] * a + 255 * (255 - a)) / 255);
    out[j + 1] = Math.round((rgb[i * 3 + 1] * a + 255 * (255 - a)) / 255);
    out[j + 2] = Math.round((rgb[i * 3 + 2] * a + 255 * (255 - a)) / 255);
    out[j + 3] = a;
  }
  const png = await sharp(out, { raw: { width, height, channels: 4 } }).png().toBuffer();
  return { png, width, height };
}

const words = (e: unknown) => (e instanceof Error ? e.message : String(e));
const lastLine = (s: string) => s.trim().split("\n").pop() ?? "";

/** RL1b (2026-11-30): the worker's machine is small (0.5 GB on the default small-1x), and ffmpeg's default threads per
 *  core (a decoder, the filters and x264's lookahead) took a 1080×1920 trim to ≈ 630 MB → TASK_PROCESS_OOM_KILLED.
 *  One decoder thread (before each -i), one filter thread, two encoder threads and a 20-frame lookahead: ≈ 330 MB, the
 *  same file size at the same crf (measured on a 14 s 1080×1920 reel). */
const DEC = ["-threads", "1"];
const X264 = ["-threads", "2", "-x264-params", "rc-lookahead=20:sync-lookahead=0"];

async function ff(args: string[], what: string): Promise<void> {
  const r = await runFfmpeg(["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-protocol_whitelist", "file", "-filter_threads", "1", "-filter_complex_threads", "1", ...args], FFMPEG_MS);
  if (r.timedOut) throw new Error(`${what} took more than ${FFMPEG_MS / 60_000} minutes.`);
  if (r.code !== 0) throw new Error(`${what} failed: ${lastLine(r.stderr) || `exit ${r.code}`}`);
}

export const mediaNode: NodeDef = {
  kind: "media",
  title: "Media",
  description: "ffmpeg on the worker: trim a reel (optionally blurring its captions), take one frame, or lay out the 1×4 review video; or the room-only depth map (a depth map with the woman of a mask filled from the room); or a 2×2 grid cut into its four panels.",
  paid: false,
  timeoutS: 300,
  maxTimeoutS: 900,
  retryable: true,
  inputs: [
    F("op", "select", "What", "trim · frame · export · room · clean · split · maskcut · points · driver · fit · face · still", { required: true, options: MEDIA_OPS.map((o) => ({ value: o, label: o })), widget: "select" }),
    F("video", "upload", "Video", "trim / frame: the reel · export: the finished video", { accept: "video", widget: "clip" }),
    F("seconds", "number", "Seconds", "trim: how much of the reel, from 0 s (whole seconds)", { nullable: true, min: 1, max: 30, widget: "number" }),
    F("fps", "number", "Frames a second", "trim: at most this many (a faster reel is brought down to it)", { nullable: true, min: 1, max: 120, widget: "number" }),
    F("grow", "number", "Grow", "driver · still: how far her area reaches past the mask, px", { nullable: true, min: 0, max: 60, widget: "number" }),
    F("at", "number", "At", "frame: the second to take", { nullable: true, min: 0, max: 600, widget: "number" }),
    F("box", "json", "Blur box", "trim: { x, y, w, h } in pixels — this area is blurred", { nullable: true, widget: "json" }),
    F("clip", "upload", "Clip", "export: the clip as sent", { accept: "video", widget: "clip" }),
    F("depth", "upload", "Depth map", "export · room", { accept: "image", widget: "upload" }),
    F("mask", "upload", "Mask", "room · maskcut · still: the woman's mask (white = her) · driver: SAM 3's mask video of her", { widget: "upload" }),
    F("like", "upload", "Like", "fit: the clip whose size and sound it takes · face: the clip her face marks come from", { widget: "upload", accept: "video" }),
    F("swap", "upload", "Swap", "export", { accept: "image", widget: "upload" }),
    F("base", "upload", "Base", "still: the depth map — her area of it blurred, her skeleton drawn on it (PC4/PC5; none = the picture, her area dark)", { accept: "image", widget: "upload" }),
    F("image", "upload", "Picture", "clean: the transparent cut-out · maskcut: the picture to cut her out of · still: the picture to draw her skeleton on", { accept: "image", widget: "upload" }),
    F("grids", "json", "Grids", "split: the 2×2 grids, a list of pictures (an empty place = a grid not made)", { nullable: true, widget: "json" }),
  ],
  outputs: [
    { key: "url", type: "file", description: "the result on our storage" },
    { key: "seconds", type: "number", description: "a video result's length" },
    { key: "width", type: "number", description: "its width" },
    { key: "height", type: "number", description: "its height" },
    { key: "cut", type: "number", description: "trim: the whole seconds kept" },
    { key: "source", type: "number", description: "trim: the reel's own length" },
    { key: "box", type: "json", description: "trim: the area blurred, in pixels (null = none)" },
    { key: "urls", type: "files", description: "split: four panels per grid on our storage, in order (top-left, top-right, bottom-left, bottom-right; four nulls for a grid not made)" },
    { key: "points", type: "json", description: "points: SAM 3's click points on her, [{ x, y, label: 1 }] (pixels of the clip)" },
    { key: "faces", type: "number", description: "face: the frames where her face was found (the others are plain depth)" },
    { key: "found", type: "number", description: "still: the body points DWPose saw (0 = her dark area alone)" },
  ],
  estimate: () => ({ usd: 0, estimated: false, text: "free", paidBy: "none" }),
  start: async (ctx, w): Promise<NodeStartResult> => {
    const op = w.op as MediaOp;
    if (!MEDIA_OPS.includes(op)) return { ok: false, status: 400, error: `op must be one of ${MEDIA_OPS.join(", ")}.` };
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(ctx.userId)) return { ok: false, status: 400, error: "bad user id" };
    const owners = ownerSetOf(ctx);
    const own = (v: unknown, what: string): string => {
      const url = typeof v === "string" ? v.trim() : "";
      if (!url) throw new WanMediaError(`${what} is missing.`);
      if (ownStoragePathError(url, owners)) throw new WanMediaError(`${what} must be one of your files on our storage.`);
      return url;
    };
    const key = (ext: string) => `uploads/${ctx.userId}/reel-${ctx.runId.slice(0, 8)}-${ctx.stepKey}-${ctx.attempt}.${ext}`;
    let tmp: string | null = null;
    try {
      tmp = await makeTempDir();
      if (op === "frame") {
        const src = join(tmp, "in");
        await downloadOwnMedia(own(w.video, "The reel"), src, MAX_CLIP_BYTES, "The reel");
        const at = typeof w.at === "number" && w.at >= 0 ? w.at : 0;
        const out = join(tmp, "frame.png");
        await ff(["-ss", at.toFixed(3), ...DEC, "-f", DEMUXER[await clipKind(src)], "-i", src, "-frames:v", "1", "-c:v", "png", out], "Taking the frame");
        const put = await putBytesToR2(key("png"), await readFile(out), "image/png");
        return { ok: true, outputs: { url: put.url, seconds: null, width: null, height: null } };
      }
      if (op === "clean") {
        const src = join(tmp, "cutout");
        await downloadOwnMedia(own(w.image, "The cut-out"), src, MAX_PICTURE_BYTES, "The cut-out");
        const clean = await cleanCutoutPng(src);
        const put = await putBytesToR2(key("png"), clean.png, "image/png");
        return { ok: true, outputs: { url: put.url, seconds: null, width: clean.width, height: clean.height } };
      }
      if (op === "split") {
        // one grid at a time (the worker's memory); the step (its full id: per run, key and map item, the same on every
        // attempt — the rows' ids use it too), the grid and the panel name each file — not the attempt (wave 4 A11, 12-12):
        // a retry finds its panels stored and uses them, and no attempt leaves a file no row points at (forward only:
        // nothing overwritten, nothing deleted). Not the run id's first 8 hex: two runs sharing them would share files.
        const grids = Array.isArray(w.grids) ? w.grids : [];
        if (!grids.length || grids.length > GRID_SPLIT_MAX) throw new WanMediaError(`Give 1–${GRID_SPLIT_MAX} grids to cut.`);
        const urls: (string | null)[] = [];
        const rows: Record<string, unknown>[] = [];
        let size: { width: number; height: number } | null = null;
        const stepPart = ctx.stepId.replace(/[^A-Za-z0-9_-]/g, "_"); // a uuid (rows.ts stepId); sanitized for the path
        for (const [g, v] of grids.entries()) {
          if (v === null || v === undefined || v === "") {
            urls.push(null, null, null, null);
            continue;
          }
          const src = join(tmp, `grid-${g}`);
          const gridUrl = own(v, `Grid ${g + 1}`);
          await downloadOwnMedia(gridUrl, src, GRID_MAX_BYTES, `Grid ${g + 1}`);
          const cut = await splitGridPngs(src);
          size ??= { width: cut.width, height: cut.height };
          for (const [i, png] of cut.pngs.entries()) {
            const panelKey = `uploads/${ctx.userId}/grid-${stepPart}-${g + 1}-${i + 1}.png`;
            const stored = await headR2(panelKey);
            const url = stored?.size ? `${R2_PUBLIC()}/${panelKey}` : (await putBytesToR2(panelKey, png, "image/png")).url;
            urls.push(url);
            rows.push(gridCutRow({
              id: cutGenerationId(ctx.stepId, g + 1, i + 1), userId: ctx.userId, characterId: ctx.characterId, url,
              grid: g + 1, panel: i + 1, of: gridUrl, width: cut.width, height: cut.height, now: new Date(ctx.now()).toISOString(), extraParams: ctx.extraParams,
            }));
          }
        }
        if (!size) throw new WanMediaError("No grid was made.");
        // CM1: the cut slides as the run's outputs (one row each; the same ids on a retry → the rows updated, never doubled)
        const { error: rowsError } = await ctx.admin.from("generations").upsert(rows, { onConflict: "id" });
        if (rowsError) {
          console.error(`[media split] the cut slides' rows: ${rowsError.message}`);
          return { ok: false, status: 500, error: "The cut slides could not be saved.", transient: true };
        }
        return { ok: true, outputs: { url: urls.find((u) => u) ?? null, urls, seconds: null, width: size.width, height: size.height } };
      }
      if (op === "maskcut") {
        const src = join(tmp, "picture"), mask = join(tmp, "mask");
        await downloadOwnMedia(own(w.image, "The picture"), src, MAX_PICTURE_BYTES, "The picture");
        await downloadOwnMedia(own(w.mask, "The mask"), mask, MAX_PICTURE_BYTES, "The mask");
        const cut = await maskCutoutPng(src, mask);
        const put = await putBytesToR2(key("png"), cut.png, "image/png");
        return { ok: true, outputs: { url: put.url, seconds: null, width: cut.width, height: cut.height } };
      }
      if (op === "room") {
        const depth = join(tmp, "depth"), mask = join(tmp, "mask");
        await downloadOwnMedia(own(w.depth, "The depth map"), depth, MAX_PICTURE_BYTES, "The depth map");
        await downloadOwnMedia(own(w.mask, "The mask"), mask, MAX_PICTURE_BYTES, "The mask");
        const room = await roomDepthPng(depth, mask);
        const put = await putBytesToR2(key("png"), room.png, "image/png");
        return { ok: true, outputs: { url: put.url, seconds: null, width: room.width, height: room.height } };
      }
      if (op === "still") {
        // PC1: Pose control's Skeleton — both pictures decoded by sharp into PNGs first (OpenCV only reads those)
        const src = join(tmp, "picture"), mask = join(tmp, "mask"), srcPng = join(tmp, "picture.png"), maskPng = join(tmp, "mask.png"), out = join(tmp, "skeleton.png");
        await downloadOwnMedia(own(w.image, "The picture"), src, MAX_PICTURE_BYTES, "The picture");
        await downloadOwnMedia(own(w.mask, "Her mask"), mask, MAX_PICTURE_BYTES, "Her mask");
        await sharp(src, { failOn: "none" }).rotate().png().toFile(srcPng);
        await sharp(mask, { failOn: "none" }).png().toFile(maskPng);
        // PC4/PC5: the depth map to blur her area of and draw on, when the run gives one
        let basePng: string | null = null;
        if (typeof w.base === "string" && w.base) {
          const base = join(tmp, "base");
          basePng = join(tmp, "base.png");
          await downloadOwnMedia(own(w.base, "The depth map"), base, MAX_PICTURE_BYTES, "The depth map");
          await sharp(base, { failOn: "none" }).png().toFile(basePng);
        }
        const made = await skeletonPicture(srcPng, maskPng, out, typeof w.grow === "number" ? w.grow : 10, basePng);
        const put = await putBytesToR2(key("png"), await readFile(out), "image/png");
        return { ok: true, outputs: { url: put.url, found: made.found, seconds: null, width: made.width || null, height: made.height || null } };
      }
      if (op === "points") {
        const src = join(tmp, "clip");
        await downloadOwnMedia(own(w.video, "The clip"), src, MAX_CLIP_BYTES, "The clip");
        const points = await herPoints(src);
        return { ok: true, outputs: { url: null, points, seconds: null, width: null, height: null } };
      }
      if (op === "driver") {
        const src = join(tmp, "clip"), mask = join(tmp, "mask"), raw = join(tmp, "driver-raw.mp4"), out = join(tmp, "driver.mp4");
        await downloadOwnMedia(own(w.video, "The clip"), src, MAX_CLIP_BYTES, "The clip");
        await downloadOwnMedia(own(w.mask, "Her mask"), mask, MAX_CLIP_BYTES, "Her mask");
        // both are read by OpenCV only after they pass as videos here (a named demuxer, never a guessed one)
        await clipKind(src);
        await clipKind(mask);
        await driverVideo(src, mask, raw, typeof w.grow === "number" ? w.grow : 10);
        await ff([
          ...DEC, "-f", DEMUXER[await clipKind(raw)], "-i", raw, ...DEC, "-f", DEMUXER[await clipKind(src)], "-i", src,
          "-map", "0:v", "-map", "1:a?", "-c:v", "libx264", "-crf", "18", ...X264, "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", "-movflags", "+faststart", out,
        ], "Encoding the driver");
        const after = await probeClip(out);
        const put = await putBytesToR2(key("mp4"), await readFile(out), "video/mp4");
        return { ok: true, outputs: { url: put.url, seconds: after.seconds, width: after.width, height: after.height } };
      }
      if (op === "fit") {
        const src = join(tmp, "video"), like = join(tmp, "like"), out = join(tmp, "fit.mp4");
        await downloadOwnMedia(own(w.video, "The video"), src, MAX_CLIP_BYTES, "The video");
        await downloadOwnMedia(own(w.like, "The clip"), like, MAX_CLIP_BYTES, "The clip");
        const size = await probeClip(like);
        if (!size.width || !size.height) throw new WanMediaError("The clip's size could not be read.");
        await ff([
          ...DEC, "-f", DEMUXER[await clipKind(src)], "-i", src, ...DEC, "-f", DEMUXER[await clipKind(like)], "-i", like,
          "-map", "0:v", "-map", "1:a?", "-vf", `scale=${size.width}:${size.height},fps=30`,
          "-c:v", "libx264", "-crf", "18", ...X264, "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", "-movflags", "+faststart", out,
        ], "Fitting the video to the clip");
        const after = await probeClip(out);
        const put = await putBytesToR2(key("mp4"), await readFile(out), "video/mp4");
        return { ok: true, outputs: { url: put.url, seconds: after.seconds, width: after.width, height: after.height } };
      }
      if (op === "face") {
        const depth = join(tmp, "depth"), src = join(tmp, "clip"), raw = join(tmp, "face-raw.mp4"), out = join(tmp, "face.mp4");
        await downloadOwnMedia(own(w.video, "The depth map"), depth, MAX_CLIP_BYTES, "The depth map");
        await downloadOwnMedia(own(w.like, "The clip"), src, MAX_CLIP_BYTES, "The clip");
        // both are read by OpenCV only after they pass as videos here (a named demuxer, never a guessed one)
        await clipKind(depth);
        await clipKind(src);
        const marks = await faceMarksVideo(src, depth, raw);
        await ff([
          ...DEC, "-f", DEMUXER[await clipKind(raw)], "-i", raw, ...DEC, "-f", DEMUXER[await clipKind(depth)], "-i", depth,
          "-map", "0:v", "-map", "1:a?", "-c:v", "libx264", "-crf", "18", ...X264, "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", "-movflags", "+faststart", out,
        ], "Encoding her face marks");
        const after = await probeClip(out);
        const put = await putBytesToR2(key("mp4"), await readFile(out), "video/mp4");
        return { ok: true, outputs: { url: put.url, faces: marks.faces, seconds: after.seconds, width: after.width, height: after.height } };
      }
      if (op === "trim") {
        const src = join(tmp, "in");
        await downloadOwnMedia(own(w.video, "The reel"), src, MAX_CLIP_BYTES, "The reel");
        const probe = await probeClip(src);
        const want = typeof w.seconds === "number" && w.seconds > 0 ? Math.floor(w.seconds) : 30;
        const n = Math.max(1, Math.min(want, Math.floor(probe.seconds) || 1));
        const box = probe.width && probe.height ? boxIn(w.box, probe.width, probe.height) : null;
        const fps = fpsCapOf(probe.fps, w.fps);
        const out = join(tmp, "clip.mp4");
        const enc = ["-c:v", "libx264", "-crf", "16", ...X264, "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart"];
        const input = [...DEC, "-f", DEMUXER[await clipKind(src)], "-i", src, "-t", String(n)];
        const plain = fps ? ["-vf", `fps=${fps}`] : [];
        await ff(box ? [...input, "-filter_complex", blurFilter(box, fps), "-map", "[v]", "-map", "0:a?", ...enc, out] : [...input, ...plain, ...enc, out], "Trimming the reel");
        const after = await probeClip(out);
        const put = await putBytesToR2(key("mp4"), await readFile(out), "video/mp4");
        return { ok: true, outputs: { url: put.url, seconds: after.seconds, width: after.width, height: after.height, cut: n, source: probe.seconds, box } };
      }
      // export: [clip | depth | swap | video]
      const files = { clip: join(tmp, "clip"), depth: join(tmp, "depth"), swap: join(tmp, "swap"), video: join(tmp, "video") };
      await downloadOwnMedia(own(w.clip, "The clip"), files.clip, MAX_CLIP_BYTES, "The clip");
      await downloadOwnMedia(own(w.depth, "The depth map"), files.depth, MAX_PICTURE_BYTES, "The depth map");
      await downloadOwnMedia(own(w.swap, "The swap"), files.swap, MAX_PICTURE_BYTES, "The swap");
      await downloadOwnMedia(own(w.video, "The video"), files.video, MAX_CLIP_BYTES, "The video");
      // the pictures as plain PNGs, so ffmpeg reads them with a named demuxer (never one guessed from the content)
      const depthPng = join(tmp, "depth.png"), swapPng = join(tmp, "swap.png");
      await sharp(files.depth).png().toFile(depthPng);
      await sharp(files.swap).png().toFile(swapPng);
      const len = (await probeClip(files.video)).seconds;
      const fit = `scale=${PANEL.w}:${PANEL.h}:force_original_aspect_ratio=decrease,pad=${PANEL.w}:${PANEL.h}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=30`;
      const fc = `[0:v]${fit}[a];[1:v]${fit}[b];[2:v]${fit}[c];[3:v]${fit}[d];[a][b][c][d]hstack=inputs=4[v]`;
      const out = join(tmp, "export.mp4");
      await ff([
        ...DEC, "-f", DEMUXER[await clipKind(files.clip)], "-i", files.clip,
        ...DEC, "-f", "image2", "-loop", "1", "-i", depthPng, ...DEC, "-f", "image2", "-loop", "1", "-i", swapPng,
        ...DEC, "-f", DEMUXER[await clipKind(files.video)], "-i", files.video,
        "-filter_complex", fc, "-map", "[v]", "-map", "3:a?", "-t", len.toFixed(3),
        "-c:v", "libx264", "-crf", "23", "-preset", "medium", ...X264, "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", out,
      ], "The 1×4 export");
      const after = await probeClip(out);
      const put = await putBytesToR2(key("mp4"), await readFile(out), "video/mp4");
      return { ok: true, outputs: { url: put.url, seconds: after.seconds, width: after.width, height: after.height } };
    } catch (e) {
      if (e instanceof WanMediaError) return { ok: false, status: 400, error: e.message };
      return { ok: false, status: 500, error: words(e), transient: true };
    } finally {
      await dropTempDir(tmp);
    }
  },
};
