"use client";

// History · Videos (Stone redesign 2026-09 "Screen: History"): day groups of 7-up 9:16 tiles
// (cost badge bottom-left, "▶ 0:09" top-right, the selected tile ringed; every state inside the
// same box — the Studio's generation card without its words, GenCard (tint-everywhere 2026-09-29):
// the drifting tint while a row works, no stage word, no clock; the reveal + green "new" dot when
// it finishes here; the red tile when it failed) + the floating side panel (result, status, specs, cost,
// the EXACT inputs with their @ tokens, a prompt excerpt, Reuse exact inputs, Download).
// Click selects; clicking the selected tile again (or double-click / Enter / the panel's result)
// opens THE lightbox, whose glass rail repeats the facts. ⌘/shift-click picks tiles for a zip of
// the full-quality originals (⌘A all, esc none). Money: a Wan row is billed to the user's own
// Atlas key (wanAtlasUsd) and never counted as app spend; other rows show the app's $.
// Old image rows (the image pipeline was removed 2026-09-26) stay fully readable here — tile,
// lightbox, side panel, download — but have no Reuse: the button is disabled with a title
// (REMOVED_TITLE), and the lightbox's R key does nothing on them.
// 2026-09-26 (several Atlas keys per account): a Wan video's rail and lightbox name the key it ran
// on — "Key: Work key ····99ee", "(deleted)" for a deleted key, "key not recorded" for videos
// from before (rowAtlasKey over the shell's key lists; never guessed from today's key).
// cap3-history (2026-09-29, Daniel: "history tab doesn't show all variations from a batch"): a ×n swap
// row is the Studio's joined group (studio/BatchGroup — n cards spanning n columns, 3 px joins, 4 px
// inner corners, the grid's 12 px outside, a group cut at a row's end carries on at the next row's start),
// each card the generation card on picture k; the cost badge and the pick disc on picture 1; the "cur"
// / "pk" ring around the whole group. A group is ONE row for the selection: a click on any picture
// selects the row (⌘ / shift pick it), a click on the selected row, a double-click or Enter opens the
// lightbox on THAT picture. A failed ×n row stays one red tile. The lightbox of a swap row is the
// Studio's swap stage (studio/useSwapStage: the picture, the strip 1…n then "orig", Compare, the LUT |
// no LUT pill, the keys), its rail SwapRail and its foot SwapFoot's Download / Download all n · zip, then
// History's own Reuse (→ Studio › Image with the row's inputs — the Studio's Run again; images from the
// removed pipeline stay without Reuse). The selection's zip holds every graded picture of a swap row.
// Upscale (2026-09-30): an upscale row (mode "upscale", params.upscale — BytePlus on the user's Atlas key) is a
// video here: "upscale · 720p · 60 fps" as its title and specs, its source video as the exact input, its cost
// (params.atlasUsd, else sourceSeconds × the rate) on the Atlas key like a Wan row's; Reuse = the Studio's Run
// again (Studio › Upscale with its source and resolution).
// Carousel (2026-10-04 — design/handoff-image 4/CAROUSEL.md; opus5-changes/2026-10-04-carousel Slice B): a carousel is
// one row per slide (mode "carousel"); the rows of one carousel are ONE entry here (groupCarousels — at its newest
// slide's place) drawn as the Studio's joined group (components/carousel SlideTile cells in GroupPieces; DayGrid
// counts it as its slide count — the N-row sibling of pageBatchCount). The group is one row for the selection (its
// first slide's id; the zip holds the original + every done slide), its lightbox the Studio's carousel stage, rail
// and foot (Download all · zip, This slide; no Retry here — the Studio has it), Reuse = Make again (/?reuse=). On
// the Atlas key like a Wan row (isWanRow takes carousel rows): the cost = Σ the done slides' atlasUsd.
// INSTANT (2026-10-06, docs/INSTANT.md): a video in the rail (an input clip, the selected output) is its poster
// still — VideoStill, never the mp4 at rest; the tiles' (GenCard) likewise.
// Models (2026-10-06, docs/MODELS.md §3 D — Daniel: "Studio and Bulk are for manual use; anything else goes to the
// agent through the MCP"): a model run (mode "model", params.run) is a row like any other here. Its title is "<the
// product name> · <kind>"; its exact inputs are every file on our storage among params.run.inputs (strings, string
// arrays, { url } objects), each under its field's name; its prompt is inputs.prompt (else inputs.text); the side
// panel's specs line is the name · the task · the estimate's words, then the key it ran on (its note: the Why fold);
// its money rides isWanRow (params.atlasUsd, on the user's own key). Its outputs are all in image_urls: the tile,
// the panel and the lightbox show output 0 (a lightbox over every output is a follow-up) and the rails list "n
// outputs" with links. A sound (mp3 / wav / ogg / m4a) or another file (a 3D model …) has no picture: a Stone glyph
// (FileGlyph) where the picture would be — never a broken <img> — and the side panel / the lightbox stage play it
// with <audio controls preload="none">. Reuse (2026-10-07) sends a run to the Models page —
// /models?run=<id> (modelsView.runHref): its model picked, the form filled from params.run.inputs.
// Sent + notes (2026-10-06, the designer's round 4 "History (small)" + "Job notes"; src/lib/jobNotes.ts — Daniel: "a
// 'what got sent' tag so we can track good generations always"): a row marked sent (params.sent) carries the "↗ sent"
// chip top-left on its tile (a carousel: on its first cell when any slide is sent), titled "sent · agent · mac · 26 Sep
// 18:52" / "sent · you · …" — History's tiles only; the Sent pill (matchesGenFilter / applyGenFilter); the side panel
// says who sent it when, and its "Mark sent" / "Unmark" (done rows; a carousel: every done slide) posts to
// /api/history/sent, the chip following at once (onSent → useGenHistory.setSent; put back when the route refuses).
// Every row's "Why" fold (RailBits WhyFold — the note, its author, the Wan job's Notes · Extra instruction · Outfit) sits
// under the prompt in the side panel and at the foot of the lightbox rail (the swap and carousel rails too); it
// replaces the model run's "Why: <note>" line. A carousel's fold leaves the pose out (its rail shows every slide's).
// RB1 (2026-10-07 — Daniel: "in the end I want the workflows to be raw … our current setups … from raw building
// blocks"): a run about a character (a workflow's Wan video by the raw `model` node; the character_id column since)
// reads like a bespoke row: its title is "<character> · <name> · <kind>" (the name from params.run.characterName — History
// has no character list), the rails' who block names the character, a Wan-shaped run (a { url, type } list and a prompt
// with @Image / @Video tokens) lists its files as @Image1 … @Video1 and shows its prompt in the shipped-prompt box (the
// tokens as chips), and a row a workflow made says "workflow run <short id>" (jobs.ts workflowRunOf; the /runs/<id> page
// comes with the Workflows UI). Its money is the Wan rule's (isWanRow: params.atlasUsd on the key, params.analysisUsd
// the app's), its Reuse still the Models page (the Run sheet comes with the UI; workflows/presets.ts presetFromRow has
// the built-in's values ready).

import {
  InputLink, ShippedPrompt, WAN_TOKEN_RE, WhyFold, extOf, fileKindOf, inputWhat, runInputsOf, runPromptOf, type FileKind,
} from "@/components/studio/RailBits";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import GenCard from "@/components/studio/GenCard";
import { GroupPieces, batchPieces, pageBatchCount, useGridCols } from "@/components/studio/BatchGroup";
import { swapLightboxId } from "@/components/studio/SwapCompare";
import { SwapFoot, SwapRail, slug } from "@/components/studio/SwapRailParts";
import { subjectOf } from "@/components/studio/studioJobs";
import { swapFrameOf, useSwapStage } from "@/components/studio/useSwapStage";
import { useIsPhone } from "@/lib/useIsPhone";
import Button from "@/components/ui/Button";
import MediaLightbox, { type LightboxItem } from "@/components/ui/MediaLightbox";
import { Selbar } from "@/components/ui/unified";
import { toast } from "@/components/ui/feedback";
import { useRangeSelect } from "@/lib/useRangeSelect";
import { parallel } from "@/lib/parallel";
import { BILLING_MODE, fmtUsd, fmtUsdFlat, gpuUsd, rowGpuSeconds } from "@/lib/pricing";
import { isVideoRow, isWanRow, rowUsd, wanAtlasUsd } from "@/lib/useSpend";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import VideoStill from "@/components/ui/VideoStill";
import { downloadUrl } from "@/lib/download";
import { gradedSwapImages, rowToJob, workflowRunOf, type Job } from "@/lib/jobs";
import { carouselOf, carouselZipFiles, groupCarousels, isCarouselJob, planSummary, slidesUsd, type CarouselGroup } from "@/components/carousel/carouselJobs";
import { SlideTile } from "@/components/carousel/CarouselGroup";
import { CarouselFoot, CarouselRail, CarouselStage, frameOfSlides, pickUrl, useCarouselStage } from "@/components/carousel/CarouselLightbox";
import { engineName, upscaleOf, upscaleTitle, upscaleUsdOf } from "@/components/studio/useUpscale";
import { VIDEO_URL_RE } from "@/lib/media";
import { isModelRunRow, readRunParams, type RunParams } from "@/lib/models/types";
import { runHref } from "@/components/models/modelsView";
import { uploads } from "@/lib/wan/compose";
import type { WanJob } from "@/lib/wan/types";
import { useKeyMeta } from "@/components/rail/AccountPopover";
import { keyRefText, rowAtlasKey } from "@/lib/atlasKeys";
import { jobNotes, readSent, sentMark, sentTitle, type SentMark } from "@/lib/jobNotes";
import {
  dayLabel,
  groupByDay,
  type GenFilter,
  type GenRow,
} from "@/components/history/useHistoryData";

// the run readers live in RailBits since RB1 (pure, shared with the Studio's rail); re-exported where they were first
// defined (Costs, the Models page and the goldens import them from here)
export { extOf, fileKindOf, runInputsOf, runPromptOf, type FileKind };

/** Why an image row can't be reused (the Studio has no image tabs since 2026-09-26). */
const REMOVED_TITLE = "images were removed 2026-09-26 — this row stays viewable, not reusable";

/** The row as the Studio's feed reads it (GenCard's states, a swap's graded images) — this select has
 *  no provider_job_id. */
const rowJob = (r: GenRow): Job => rowToJob({ ...r, provider_job_id: null });
/** A swap row (Studio › Image, Bulk › Photos) — mode "swap". */
const isSwapRow = (r: GenRow): boolean => r.mode === "swap";
/** Reuse sends the row to the Studio (/?reuse=): videos, and swap images (the Studio's Run again —
 *  Studio › Image with the row's inputs); rows of the removed image pipeline cannot. A model run goes to the Models
 *  page instead (2026-10-07 — the Studio is for manual use): reuseHref. */
export const canReuse = (r: GenRow): boolean =>
  isModelRunRow(r) || isVideoRow(r) || isSwapRow(r) || !!upscaleOf(r) || isCarouselJob(r);
/** Where Reuse goes: a model run → the Models page with that run (/models?run=<id>), the rest → the Studio. */
export const reuseHref = (r: GenRow): string => (isModelRunRow(r) ? runHref(r.id) : `/?reuse=${r.id}`);
/** A carousel slide row (mode "carousel" / params.carousel). */
const isCarouselRow = (r: GenRow): boolean => isCarouselJob(r);
/** A carousel's done slides' cost on the Atlas key (Σ params.atlasUsd), to the cent up. */
const carouselUsd = (slides: readonly GenRow[]): number => slidesUsd(slides.filter((x) => x.status === "completed").length);

// Defined alongside the query that uses it; re-exported here because this is
// where consumers have always imported it from.
export type { GenFilter };

// ── reading a row ──

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** "IMG_3649.mp4" → "IMG_3649"; a URL → its last path segment */
function baseName(nameOrUrl: string): string {
  const last = nameOrUrl.split("?")[0].split("/").pop() || nameOrUrl;
  try {
    return decodeURIComponent(last).replace(/\.[a-z0-9]{2,4}$/i, "");
  } catch {
    return last.replace(/\.[a-z0-9]{2,4}$/i, "");
  }
}

/** m:ss for a length in seconds ("0:09") */
function fmtClock(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// ── a model run (mode "model", params.run — docs/MODELS.md §3 D) ──

/** One output of a model run, as the page shows it. */
export type RunOutput = { url: string; kind: FileKind; ext: string };
/** Every output of a run, output 0 first: the row's image_urls (the settle mirrors them all), else params.run.outputs. */
function runOutputsOf(r: { image_urls: string[] | null }, run: RunParams): RunOutput[] {
  const types = new Map((run.outputs ?? []).map((o) => [o.url, o.contentType]));
  const urls = (r.image_urls?.length ? r.image_urls : (run.outputs ?? []).map((o) => o.url)).filter(
    (u): u is string => typeof u === "string" && !!u,
  );
  return urls.map((url) => ({ url, kind: fileKindOf(url, types.get(url) ?? "", run.kind), ext: extOf(url) }));
}
/** an input the run was given, else the body it sent (its defaults applied) */
const runSetting = (run: RunParams, key: string): unknown => run.inputs[key] ?? run.sent?.[key];

export type RowFacts = {
  wan: boolean;
  video: boolean;
  url: string | undefined;
  resolution: string | null;
  seconds: number | null;
  ratio: string | null;
  /** Sound switched off (params.settings.audio === false); absent / true = on, said nowhere */
  silent: boolean;
  character: string | null;
  face: string | null;
  target: string | null;
  clipName: string | null;
  /** completed_at − created_at, seconds */
  elapsed: number | null;
  /** the job's pictures in @ order, the clip last (the design's row); a model run's: its files (`kind` set) */
  inputs: { url: string; token: string; video: boolean; label?: string; what?: string; kind?: FileKind }[];
  /** what shipped (Wan: params.prompt, the composed/edited prompt; a model run: inputs.prompt ?? inputs.text) */
  promptText: string | null;
  /** a model run's params.run (mode "model"), else null */
  run: RunParams | null;
  /** a model run's outputs (every file, output 0 first); [] for every other row */
  outputs: RunOutput[];
  /** what output 0 is — a model run's by its file; every other row: video or image (as `video` says) */
  media: FileKind;
};

export function rowFacts(r: GenRow): RowFacts {
  const p = obj(r.params);
  const run = readRunParams(r.params);
  const wan = isWanRow(r);
  const url = r.image_urls?.[0] ?? undefined;
  const video = isVideoRow(r);
  const set = obj(p.settings);
  const job = obj(p.job);
  const ch0 = obj(Array.isArray(job.characters) ? job.characters[0] : null);
  const clip = job.clip;
  const clipUrl = typeof clip === "string" ? clip : str(obj(clip).url);
  const clipName = str(obj(clip).name) || (clipUrl ? baseName(clipUrl) : "");
  const face = ch0.face;
  const faceUrl = typeof face === "string" ? face : str(obj(face).url);
  const done = r.completed_at ? new Date(r.completed_at).getTime() : NaN;
  const elapsed = Number.isFinite(done) ? (done - new Date(r.created_at).getTime()) / 1000 : null;

  let inputs: RowFacts["inputs"] = [];
  if (wan && Array.isArray(job.characters)) {
    try {
      const ups = uploads(job as unknown as WanJob).filter((u) => u.url);
      const pics = ups.filter((u) => u.role !== "video");
      const vid = ups.filter((u) => u.role === "video");
      inputs = [...pics, ...vid].map((u) => ({
        url: u.url,
        token: u.token,
        video: u.role === "video" || VIDEO_URL_RE.test(u.url),
        ...(u.label ? { label: u.label } : {}),
        what: inputWhat(u),
      }));
    } catch {
      inputs = [];
    }
  } else if (typeof p.imageUrl === "string" && p.imageUrl) {
    // old image rows (the image pipeline was removed 2026-09-26): the i2i / faceswap source
    inputs = [{ url: p.imageUrl, token: "source", video: false }];
  } else if (typeof p.videoUrl === "string" && p.videoUrl) {
    // old SKY rows: the driving clip + the reference picture
    inputs = [
      ...(typeof p.imageUrl === "string" && p.imageUrl ? [{ url: p.imageUrl, token: "picture", video: false }] : []),
      { url: p.videoUrl, token: "clip", video: true },
    ];
  }

  // an upscale: its source video is the one input; its length is the source's
  const up = upscaleOf(r);
  if (up?.sourceUrl) inputs = [{ url: up.sourceUrl, token: "source", video: true, what: "the source video" }];
  // a carousel slide: its photo is the one input
  const cr = carouselOf(r);
  if (cr?.photoUrl) inputs = [{ url: cr.photoUrl, token: "photo", video: false, what: "the photo" }];
  // a model run: every file on our storage among its inputs; its outputs; output 0's kind
  if (run) inputs = runInputsOf(run);
  const outputs = run ? runOutputsOf(r, run) : [];
  const media: FileKind = run ? (outputs[0]?.kind ?? run.kind) : video ? "video" : "image";
  const runSec = run ? Number(runSetting(run, "duration")) : NaN;
  const resolution = run ? str(runSetting(run, "resolution")) || null : (up?.resolution ?? (str(set.resolution) || null));
  const seconds = run
    ? Number.isFinite(runSec) && runSec > 0 ? runSec : null
    : up ? up.sourceSeconds : typeof set.duration === "number" && set.duration > 0 ? set.duration : null;
  return {
    wan,
    video: run ? media === "video" : video,
    url,
    resolution,
    seconds,
    ratio: str(set.ratio) || null,
    silent: set.audio === false,
    // a model run about a character (RB1): the name it was made with
    character: str(ch0.name) || cr?.characterName || run?.characterName || null,
    face: faceUrl || null,
    target: str(ch0.target) || null,
    clipName: clipName || null,
    elapsed: elapsed != null && elapsed > 0 ? elapsed : null,
    inputs,
    promptText: run
      ? runPromptOf(run)
      : cr ? `A carousel of ${cr.of} slide${cr.of === 1 ? "" : "s"} from one photo · ${planSummary(cr.plan)}` : str(p.prompt) || r.prompt || null,
    run,
    outputs,
    media,
  };
}

/** "Aria in IMG_3649 · 480p · 10 s" (the lightbox title); image rows: "image · 1288 × 1712"; a model run:
 *  "Kling v3.0 Pro Image-to-Video · video", about a character "Aria · Wan 3.0 Prime Reference-to-Video · video" */
export function rowTitle(r: GenRow, f: RowFacts = rowFacts(r)): string {
  // a model run: "<character> · <its name> · <kind>" ("Kling v3.0 Pro Image-to-Video · video" about nobody)
  if (f.run) return [f.run.characterName || null, f.run.name, f.run.kind].filter(Boolean).join(" · ");
  const cr = carouselOf(r);
  if (cr) return [cr.characterName || null, "carousel", `${cr.of} slide${cr.of === 1 ? "" : "s"}`].filter(Boolean).join(" · ");
  const up = upscaleOf(r);
  if (up) return [upscaleTitle(up), f.seconds != null ? `${fmtClock(f.seconds)}` : null].filter(Boolean).join(" · ");
  if (f.wan) {
    const who = f.character && f.clipName ? `${f.character} in ${f.clipName}` : f.character || f.clipName || "video";
    return [who, f.resolution, f.seconds != null ? `${f.seconds} s` : null].filter(Boolean).join(" · ");
  }
  const p = obj(r.params);
  const dims = typeof p.width === "number" && typeof p.height === "number" ? `${p.width} × ${p.height}` : null;
  return [f.video ? "video" : "image", dims, r.model].filter(Boolean).join(" · ");
}

/** the row's money, as the tile badge and the panel print it */
function rowMoney(r: GenRow): { short: string; long: string } | null {
  if (r.status !== "completed") return null;
  if (upscaleOf(r)) {
    const usd = upscaleUsdOf(r);
    return usd !== null ? { short: fmtUsdFlat(usd), long: `≈ ${fmtUsdFlat(usd)} on your key` } : null;
  }
  if (isWanRow(r)) {
    const usd = wanAtlasUsd(r);
    return { short: fmtUsdFlat(usd), long: `${fmtUsdFlat(usd)} on your key` };
  }
  if (BILLING_MODE !== "usd") {
    const cc = Number(obj(r.params).creditCost);
    return Number.isFinite(cc) && cc > 0 ? { short: `${cc} cr`, long: `${cc} credits` } : null;
  }
  const sec = rowGpuSeconds(r.params);
  const usd = sec != null ? gpuUsd(sec) : rowUsd(r);
  return { short: fmtUsd(usd), long: `${sec != null ? "" : "≈ "}${fmtUsd(usd)} · app` };
}

/** a video for History's pills and counts: isVideoRow, or an upscale (a pending one has no mp4 yet) */
const isVid = (r: GenRow): boolean => isVideoRow(r) || !!upscaleOf(r);

export function matchesGenFilter(r: GenRow, f: GenFilter): boolean {
  if (f === "failed") return r.status === "failed";
  if (f === "sent") return readSent(r.params) !== null;
  if (f === "video") return isVid(r);
  if (f === "images") return !isVid(r) && r.status !== "failed";
  return true;
}

function matchesGenSearch(r: GenRow, q: string): boolean {
  if (!q) return true;
  const needle = q.toLowerCase();
  if (r.prompt?.toLowerCase().includes(needle)) return true;
  if (r.params?.seed != null && String(r.params.seed).includes(needle)) return true;
  // the server also matches the first character's name and the clip's name (params.job)
  const job = obj(obj(r.params).job);
  const ch0 = obj(Array.isArray(job.characters) ? job.characters[0] : null);
  if (str(ch0.name).toLowerCase().includes(needle)) return true;
  if (str(obj(job.clip).name).toLowerCase().includes(needle)) return true;
  return false;
}

/** "9 videos · $5.49 on your key" — Atlas for Wan rows, the app's $ for the rest */
function dayMeta(rows: GenRow[], unit: number): string {
  const vids = rows.filter((r) => isVid(r)).length;
  const imgs = rows.length - vids;
  const count = [
    vids > 0 || imgs === 0 ? `${vids} video${vids === 1 ? "" : "s"}` : null,
    imgs > 0 ? `${imgs} image${imgs === 1 ? "" : "s"}` : null,
  ].filter(Boolean);
  const done = rows.filter((r) => r.status === "completed");
  // Atlas: Wan videos and upscales (the user's own key); the rest is app spend
  const onAtlas = (r: GenRow) => isWanRow(r) || !!upscaleOf(r);
  const atlas = done.filter(onAtlas).reduce((s, r) => s + (upscaleOf(r) ? (upscaleUsdOf(r) ?? 0) : wanAtlasUsd(r)), 0);
  const rest = done.filter((r) => !onAtlas(r));
  const money: string[] = [];
  if (atlas > 0) money.push(`${fmtUsdFlat(atlas)} on your key`);
  if (rest.length > 0) {
    if (BILLING_MODE === "usd") money.push(fmtUsd(rest.reduce((s, r) => s + rowUsd(r), 0)));
    else {
      // what each row actually deducted (retuned units stay frozen), as in Costs · Content
      const cr = rest.reduce((s, r) => {
        const cc = Number(obj(r.params).creditCost);
        return s + (Number.isFinite(cc) && cc > 0 ? cc : unit);
      }, 0);
      money.push(`${cr.toLocaleString()} cr`);
    }
  }
  return [...count, ...money].join(" · ");
}

function hhmm(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

/** one input picture/clip as a still (clips: the poster still, no sound); `flow` = in a chip whose box is not
 *  positioned (the rail's input thumbs), else over its box (the selected output) */
function InputPic({ url, video, kind, flow }: { url: string; video: boolean; kind?: FileKind; flow?: boolean }) {
  // a model run's sound or other file: the glyph (it has no picture)
  if (kind === "audio" || kind === "file") return <FileGlyph kind={kind} label={extOf(url)} flow={flow} />;
  return video ? (
    <VideoStill src={url} thumbWidth={200} hoverPlay={false} className={flow ? "flow" : undefined} />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={thumbUrl(url, 200)} onError={thumbFallback} alt="" loading="lazy" />
  );
}

/** A file with no picture (a model run's sound, a 3D model …): a speaker / box glyph in the Stone tones where the
 *  picture would be, its extension under it — never a broken <img>. Over its box (absolute, the tile and the panel's
 *  result), or `flow` in a chip whose box is not positioned (the rails' input thumbs). */
export function FileGlyph({ kind, label, size = 28, flow, z = 1 }: {
  kind: "audio" | "file";
  label?: string;
  size?: number;
  flow?: boolean;
  /** over its box: its z-index (Costs' tile: 0, so the tile's own badges paint over it) */
  z?: number;
}) {
  return (
    <span
      className="st-fglyph"
      data-glyph={kind}
      aria-label={kind === "audio" ? "a sound" : "a file"}
      style={{
        ...(flow ? { position: "relative", width: "100%", height: "100%" } : { position: "absolute", inset: 0, zIndex: z }),
        display: "grid",
        placeContent: "center",
        justifyItems: "center",
        gap: 4,
        background: "var(--surface-2)",
        color: "var(--text-2)",
      }}
    >
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {kind === "audio" ? (
          <>
            <path d="M4 9.5v5h3.5l4.5 4v-13l-4.5 4H4z" />
            <path d="M15.5 9.2a4 4 0 0 1 0 5.6M18.2 6.6a7.6 7.6 0 0 1 0 10.8" />
          </>
        ) : (
          <>
            <path d="M12 3 4.5 7.2v9.6L12 21l7.5-4.2V7.2L12 3z" />
            <path d="M4.5 7.2 12 11.4l7.5-4.2M12 11.4V21" />
          </>
        )}
      </svg>
      {label && (
        <span style={{ fontFamily: "var(--font-num)", fontSize: 10, letterSpacing: ".04em", textTransform: "uppercase", color: "var(--text-3)" }}>
          {label}
        </span>
      )}
    </span>
  );
}

/** A model run's outputs in a rail: output 0 played when it is a sound (`player` — the side panel; the lightbox's stage
 *  plays it there), and "n outputs" with a link to each when there are several. null when there is nothing to say. */
export function RunOutputs({ outs, player }: { outs: readonly RunOutput[]; player: boolean }) {
  const first = outs[0];
  const play = player && first?.kind === "audio";
  if (!play && outs.length < 2) return null;
  return (
    <div className="st-hrun" data-run-outputs style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {play && <audio controls preload="none" src={first.url} style={{ width: "100%" }} />}
      {outs.length > 1 && (
        <>
          <span className="st-h">{outs.length} outputs</span>
          <span className="num" style={{ display: "flex", flexWrap: "wrap", gap: "4px 10px", fontSize: "var(--t-xs)" }}>
            {outs.map((o, i) => (
              <a key={o.url} href={o.url} target="_blank" rel="noopener noreferrer" style={{ color: "inherit" }} title={`open output ${i + 1} full size`}>
                {i + 1} · {o.ext || o.kind}
              </a>
            ))}
          </span>
        </>
      )}
    </div>
  );
}

/** The least a run helper reads off a row — History's GenRow and Costs' rows both fit. */
type RunRowLike = { id: string; mode?: string | null; params?: unknown; image_urls: string[] | null };

/** What a model run's output 0 is (a pending run: its kind); null = not a model run. Costs' tile reads it too. */
export function runOutputKindOf(r: RunRowLike): FileKind | null {
  if (!isModelRunRow(r)) return null;
  const run = readRunParams(r.params);
  return run ? (runOutputsOf(r, run)[0]?.kind ?? run.kind) : null;
}

/** The lightbox item of a model run (History and Costs): output 0 (a lightbox over every output is a follow-up);
 *  a sound or another file has no strip picture (the strip shows its word). null = not a model run. */
export function runLightboxItem(r: RunRowLike): LightboxItem | null {
  const media = runOutputKindOf(r);
  if (!media) return null;
  const url = r.image_urls?.[0] ?? undefined;
  const bare = media === "audio" || media === "file";
  return {
    id: r.id,
    url,
    video: media === "video",
    ...(bare ? { thumb: "", statusWord: media === "audio" ? "audio" : extOf(url ?? "") || "file" } : {}),
  };
}

/** The lightbox stage of a model run whose output 0 has no picture (History and Costs): the glyph, and a sound's
 *  player (<audio controls preload="none"> — the lightbox is where the app has sound). null = the default stage. */
export function runStageOf(r: RunRowLike): ReactNode | null {
  const media = runOutputKindOf(r);
  const url = r.image_urls?.[0];
  if (!url || (media !== "audio" && media !== "file")) return null;
  return (
    <div className="rs-lb-media" data-run-stage style={{ position: "relative", width: "min(420px, 86vw)", aspectRatio: "1 / 1", overflow: "hidden" }}>
      <FileGlyph kind={media} label={extOf(url)} size={72} />
      {media === "audio" && (
        <audio controls preload="none" src={url} style={{ position: "absolute", left: 16, right: 16, bottom: 16, width: "calc(100% - 32px)", zIndex: 2 }} />
      )}
    </div>
  );
}

/** The side panel's specs line. A model run: its name · its task · the estimate's words ("1080P · Sound disabled ·
 *  $0.0952 /s × 5 s ≈ $0.48"); the key follows on its own line, the note in the Why fold. */
export function specsOf(row: GenRow, f: RowFacts = rowFacts(row)): string {
  if (f.run) return [f.run.name, f.run.task || null, f.run.estimate.text || null].filter(Boolean).join(" · ");
  const p = obj(row.params);
  const up = upscaleOf(row);
  const cr = carouselOf(row);
  return cr
    ? [`carousel · ${cr.of} slide${cr.of === 1 ? "" : "s"}`, cr.shot, "nano banana"].filter(Boolean).join(" · ")
    : up
    ? [upscaleTitle(up), f.seconds != null ? fmtClock(f.seconds) : null, engineName(up.engine)].filter(Boolean).join(" · ")
    : f.wan
    ? [f.resolution, f.seconds != null ? `${f.seconds} s` : null, row.model ?? "wan3"].filter(Boolean).join(" · ")
    : [
        typeof p.width === "number" && typeof p.height === "number" ? `${p.width} × ${p.height}` : null,
        row.model,
        p.seed != null ? `seed ${p.seed}` : null,
      ]
        .filter(Boolean)
        .join(" · ");
}

// ── the tile ──

/** One row as the generation card (GenCard): the media once done (▶ length top-right, the cost
 *  bottom-left), the tint while it works, the red tile when it failed. A ×n swap row (pageBatchCount):
 *  the joined group (see the header) — `pieces` its cut in the day's row flow; `k` in the callbacks is
 *  the picture clicked (0 for a single tile). */
export function HistTile({
  r,
  group,
  pieces,
  cur,
  picked,
  onClick,
  onOpen,
}: {
  r: GenRow;
  /** a carousel: its slides (the row is its first) */
  group?: CarouselGroup<GenRow>;
  pieces?: readonly number[];
  cur: boolean;
  picked: boolean;
  onClick: (e: React.MouseEvent, k: number) => void;
  onOpen: (k: number) => void;
}) {
  if (group) return <CarouselHistTile group={group} pieces={pieces} cur={cur} picked={picked} onClick={onClick} onOpen={onOpen} />;
  const f = rowFacts(r);
  const money = rowMoney(r);
  const sent = readSent(r.params);
  const done = r.status === "completed" && !!f.url;
  // a model run's sound or other file has no picture: the card draws no media, the glyph sits in it
  const glyph = done && (f.media === "audio" || f.media === "file") ? f.media : null;
  const j = glyph ? { ...rowJob(r), images: undefined } : rowJob(r);
  const n = pageBatchCount(j);
  const card = (k: number, box: string, extra?: { pic: number; seed: string; style: React.CSSProperties; label: string }) => (
    <GenCard
      j={j}
      className={box}
      video={f.video}
      thumbWidth={400}
      play={f.video ? { text: f.seconds != null ? fmtClock(f.seconds) : "", className: "len" } : null}
      title={f.wan ? rowTitle(r, f) : (r.prompt ?? undefined)}
      {...(extra ? { pic: extra.pic, seed: extra.seed, style: extra.style, ariaLabel: extra.label } : {})}
      onClick={(e) => onClick(e, k)}
      onDoubleClick={done ? () => onOpen(k) : undefined}
      onKeyDown={(e) => {
        if (e.key === "Enter" && done) {
          e.preventDefault();
          onOpen(k);
        }
      }}
    >
      {k === 0 && glyph && <FileGlyph kind={glyph} label={extOf(f.url ?? "")} />}
      {k === 0 && money && <span className="st-badge num cost">{money.short}</span>}
      {k === 0 && sent && <SentChip mark={sent} />}
      {k === 0 && picked && <span className="st-okdisc pkd">✓</span>}
    </GenCard>
  );
  if (n) {
    return (
      <GroupPieces
        id={r.id}
        count={n}
        pieces={pieces}
        className={[cur && "cur", picked && "pk"].filter(Boolean).join(" ") || undefined}
        cell={(k, at) =>
          card(k, ["st-htile st-gpic", at.edgeL && "l", at.edgeR && "r"].filter(Boolean).join(" "), {
            pic: k,
            seed: `${j.id}:${k}`,
            style: { gridColumn: at.col },
            label: `image ${k + 1} of ${n}`,
          })
        }
      />
    );
  }
  return card(0, ["st-htile", cur && "cur", picked && "pk"].filter(Boolean).join(" "));
}

/** The "↗ sent" chip on a History tile (see the header): its title says who sent it and when. */
export function SentChip({ mark }: { mark: SentMark }) {
  return (
    <span className="st-badge sent" title={sentTitle(mark)} data-sent>
      ↗ sent
    </span>
  );
}

/** A carousel in History (see the header): its slides as the joined group, the cost badge, the sent chip and the pick
 *  disc on slide 1, the "cur" / "pk" ring round the whole group; a click on any slide is the group's (k = the slide). */
function CarouselHistTile({ group, pieces, cur, picked, onClick, onOpen }: {
  group: CarouselGroup<GenRow>;
  pieces?: readonly number[];
  cur: boolean;
  picked: boolean;
  onClick: (e: React.MouseEvent, k: number) => void;
  onOpen: (k: number) => void;
}) {
  const slides = group.slides.map(rowJob);
  const usd = carouselUsd(group.slides);
  const c = carouselOf(group.lead);
  const anyDone = group.slides.some((x) => x.status === "completed" && !!x.image_urls?.[0]);
  const sent = group.slides.map((x) => readSent(x.params)).find((m) => m !== null) ?? null;
  return (
    <GroupPieces
      id={group.lead.id}
      count={slides.length}
      pieces={pieces}
      className={[cur && "cur", picked && "pk"].filter(Boolean).join(" ") || undefined}
      cell={(k, at) => (
        <SlideTile
          j={slides[k]}
          index={k}
          count={slides.length}
          col={at.col}
          edgeL={at.edgeL}
          edgeR={at.edgeR}
          box="st-htile"
          photoUrl={c?.photoUrl ?? ""}
          who={null}
          download={false}
          onClick={(e) => onClick(e, k)}
          onDoubleClick={anyDone ? () => onOpen(k) : undefined}
        >
          {k === 0 && usd > 0 && <span className="st-badge num cost">{fmtUsdFlat(usd)}</span>}
          {k === 0 && sent && <SentChip mark={sent} />}
          {k === 0 && picked && <span className="st-okdisc pkd">✓</span>}
        </SlideTile>
      )}
    />
  );
}

/** One day's grid (7-up; 3 on phone), its rows newest first — a ×n swap row takes n columns and is cut
 *  where a row ends (batchPieces over the grid's own column count); a carousel takes its slide count (`count`). */
function DayGrid({ rows, tile, count = pageBatchCount }: {
  rows: GenRow[];
  tile: (r: GenRow, pieces: number[] | undefined) => ReactNode;
  count?: (j: Job) => number;
}) {
  const phone = useIsPhone();
  const [ref, cols] = useGridCols(phone ? 3 : 7);
  const pieces = batchPieces(rows.map(rowJob), cols, count);
  return (
    <div className="st-grid7" ref={ref}>
      {rows.map((r) => (
        <Fragment key={r.id}>{tile(r, pieces.get(r.id))}</Fragment>
      ))}
    </div>
  );
}

// ── the grid ──

export function GenGrid({
  rows,
  hasMore,
  loadingMore,
  onLoadMore,
  filter,
  search,
  unit,
  selId,
  onSelect,
  onClearSearch,
  lbId,
  setLbId,
}: {
  rows: GenRow[] | null;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  filter: GenFilter;
  search: string;
  unit: number;
  selId: string | null;
  onSelect: (r: GenRow) => void;
  onClearSearch?: () => void;
  /** the lightbox's open item — owned by the page so the side panel can open it too */
  lbId: string | null;
  setLbId: (id: string | null) => void;
}) {
  const router = useRouter();
  const [zipBusy, setZipBusy] = useState(false);
  // a swap row's lightbox: the Studio's swap stage (the pick, Compare, the LUT switch)
  const stage = useSwapStage(lbId);
  // a carousel's slide rows are ONE entry (its group — see the header)
  const { list: visible, groups: carousels } = groupCarousels(
    (rows ?? []).filter((r) => matchesGenFilter(r, filter) && matchesGenSearch(r, search)),
  );
  const doneRow = (r: GenRow) => r.status === "completed" && !!r.image_urls?.[0];
  const eligible = visible.filter((r) => {
    const g = carousels.get(r.id);
    return g ? g.slides.some(doneRow) : doneRow(r);
  });
  // a carousel's lightbox: the pick (0 = the original, k = slide k), its frame
  const cstage = useCarouselStage(lbId);
  const carouselAt = (id: string) => {
    const g = carousels.get(id);
    if (!g) return null;
    const frame = frameOfSlides(g.slides.map(rowJob));
    return { group: g, frame, pick: cstage.pickOf(id, frame) };
  };
  const byId = new Map(eligible.map((r) => [r.id, r]));
  // the swap rows the lightbox can show, as the feed reads them (the graded images, the raw decodes)
  const swapJobs = new Map(eligible.filter(isSwapRow).map((r) => [r.id, rowJob(r)]));
  /** a swap row's frame and its pick in the lightbox (null = not a swap row) */
  const swapAt = (id: string) => {
    const job = swapJobs.get(id);
    if (!job) return null;
    const frame = swapFrameOf(job);
    return { job, frame, pick: stage.pickOf(id, frame) };
  };
  // select mode is not a button — it exists while anything is picked
  const { picked, pick, none, setPicked } = useRangeSelect(eligible.map((r) => r.id));
  const selectMode = picked.size > 0;
  const picks = eligible.filter((r) => picked.has(r.id));
  const pickedVideos = picks.filter((r) => isVideoRow(r) && !isCarouselRow(r)).length;

  // ⌘A picks everything visible; esc leaves select mode (the lightbox owns keys while open).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if (lbId) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a" && eligible.length) {
        e.preventDefault();
        setPicked(new Set(eligible.map((r) => r.id)));
      } else if (e.key === "Escape" && picked.size) {
        none();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Client-side zip of the picked originals — same CORS-dodging fetch as Studio, bounded at 4
  // concurrent for big selections.
  async function downloadSelected() {
    if (!picks.length || zipBusy) return;
    setZipBusy(true);
    try {
      const JSZip = (await import("jszip")).default; // zip code loads on demand
      const zip = new JSZip();
      let failures = 0;
      // one file per row — every graded picture of a swap row (a ×n group is one pick), "-k" after it
      // a carousel: the original first, then every done slide (00-original.<ext>, 01-now_1.jpg …)
      const files = picks.flatMap((r, row) => {
        const g = carousels.get(r.id);
        if (g) {
          const c = carouselOf(g.lead);
          return carouselZipFiles(
            c?.photoUrl ?? "",
            g.slides.map((x) => ({ url: x.status === "completed" ? (x.image_urls?.[0] ?? undefined) : undefined, c: carouselOf(x) })),
          ).map((z) => ({ r, raw: z.url, row, part: `-${z.name.replace(/\.[a-z0-9]+$/i, "")}` }));
        }
        // a model run: every output (output_0 …)
        const urls = isSwapRow(r)
          ? gradedSwapImages(r.image_urls, r.params)
          : isModelRunRow(r)
            ? (r.image_urls ?? []).filter((u): u is string => typeof u === "string" && !!u)
            : [r.image_urls![0]];
        return urls.map((raw, k) => ({ r, raw, row, part: urls.length > 1 ? `-${k + 1}` : "" }));
      });
      await parallel(files, 4, async ({ r, raw, row, part }, idx) => {
        try {
          // unique param forces an edge MISS so the copy carries CORS headers
          const u = `${raw}${raw.includes("?") ? "&" : "?"}cors=${Date.now()}-${idx}`;
          const res = await fetch(u, { cache: "reload", mode: "cors" });
          if (!res.ok) throw new Error(String(res.status));
          const ext = raw.match(/\.(png|jpe?g|webp|gif|mp4|webm|mov|mp3|wav|ogg|m4a|glb)(\?|$)/i)?.[1]
            ?? (isVideoRow(r) ? "mp4" : "png");
          const seed = r.params?.seed;
          zip.file(
            `${String(row + 1).padStart(3, "0")}-${r.id.slice(0, 8)}${seed != null ? `-seed-${seed}` : ""}${part}.${ext}`,
            await res.blob(),
          );
        } catch {
          failures++;
        }
      });
      if (Object.keys(zip.files).length === 0) throw new Error("nothing could be fetched");
      const blob = await zip.generateAsync({ type: "blob" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `history-${new Date().toISOString().slice(0, 10)}.zip`;
      a.click();
      URL.revokeObjectURL(a.href);
      const ok = files.length - failures;
      toast({
        kind: "ok",
        title: "Zip ready",
        detail: `${ok} file${ok === 1 ? "" : "s"}${failures ? ` · ${failures} failed` : ""}`,
      });
    } catch (e) {
      toast({ title: "Download failed", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setZipBusy(false);
    }
  }

  if (rows === null) {
    return <div className="st-hempty"><b>Loading…</b></div>;
  }
  if (visible.length === 0) {
    // a failed search is NOT first-run — say what didn't match, offer the exit
    return (
      <div className="st-hempty">
        <b>
          {rows.length === 0
            ? "No videos yet — head to the Studio and make one."
            : search
              ? `No matches for “${search}”.`
              : "Nothing matches the current filter."}
        </b>
        <span>every video lands here, live</span>
        {search && onClearSearch && (
          <button type="button" className="st-btn" onClick={onClearSearch}>
            Clear search
          </button>
        )}
      </div>
    );
  }
  const groups = groupByDay(visible, (r) => r.created_at);
  return (
    <>
      {groups.map((g) => (
        <section key={g.key} className="st-day">
          <div className="st-dayh">
            <b>{dayLabel(g.key)}</b>
            <span>{dayMeta(g.rows.flatMap((r) => carousels.get(r.id)?.slides ?? [r]), unit)}</span>
          </div>
          <DayGrid
            rows={g.rows}
            count={(j) => carousels.get(j.id)?.slides.length ?? pageBatchCount(j)}
            tile={(r, pieces) => {
              const group = carousels.get(r.id);
              const pickable = group ? group.slides.some(doneRow) : r.status === "completed" && !!r.image_urls?.[0];
              return (
                <HistTile
                  r={r}
                  group={group}
                  pieces={pieces}
                  cur={selId === r.id}
                  picked={picked.has(r.id)}
                  // k = the picture clicked in a group (0 = a single tile): the lightbox opens on it
                  onOpen={(k) => {
                    onSelect(r);
                    if (pickable) setLbId(swapLightboxId(r.id, k));
                  }}
                  onClick={(e, k) => {
                    if (pickable && (e.shiftKey || e.metaKey || e.ctrlKey)) {
                      pick(r.id, e.shiftKey);
                      return;
                    }
                    if (selectMode) {
                      if (pickable) pick(r.id, false);
                      return;
                    }
                    // first click selects (the side panel); a click on the selected tile opens
                    if (selId === r.id && pickable) setLbId(swapLightboxId(r.id, k));
                    else onSelect(r);
                  }}
                />
              );
            }}
          />
        </section>
      ))}
      {selectMode && (
        <div className="st-hselbar">
          <Selbar
            count={picks.length}
            breakdown={`${pickedVideos} video${pickedVideos === 1 ? "" : "s"}${picks.length - pickedVideos ? ` · ${picks.length - pickedVideos} image${picks.length - pickedVideos === 1 ? "" : "s"}` : ""}`}
            onDone={none}
          >
            <Button variant="ghost" size="sm" disabled={!picks.length || zipBusy} onClick={downloadSelected}>
              {zipBusy ? "Zipping…" : "Download (zip)"}
            </Button>
          </Selbar>
        </div>
      )}
      <MediaLightbox
        items={eligible.map((r) => {
          const cg = carouselAt(r.id);
          if (cg) return { id: r.id, url: pickUrl(cg.frame, cg.pick) || undefined, thumb: cg.frame.slides.find((x) => x.status === "done")?.images?.[0], video: false };
          const sw = swapAt(r.id);
          // a swap row: the picked picture as shown (graded / raw / the canvas); the strip keeps output 1
          if (sw) return { id: r.id, url: stage.urlOf(sw.frame, sw.pick), thumb: sw.frame.results[0], video: false };
          // a model run: its output 0
          return runLightboxItem(r) ?? { id: r.id, url: r.image_urls?.[0], video: isVideoRow(r) };
        })}
        openId={stage.shellId((id) => byId.has(id))}
        // (a carousel's "<id>#k" opens through the same shellId: k = the slide)
        onOpen={(id) => {
          setLbId(id);
          const row = id ? byId.get(id) : undefined;
          if (row) onSelect(row); // the panel follows ← →
        }}
        topLeft={(it) => it.id.slice(0, 4)}
        title={(it) => {
          const r = byId.get(it.id);
          return r ? rowTitle(r) : "";
        }}
        renderMedia={(it) => {
          const cg = carouselAt(it.id);
          if (cg) return <CarouselStage frame={cg.frame} pick={cg.pick} onPick={cstage.setPick} />;
          const sw = swapAt(it.id);
          if (sw) return stage.media(sw.frame, sw.pick);
          // a model run's sound / other file: the glyph (and the player)
          const r = byId.get(it.id);
          return r ? runStageOf(r) : null;
        }}
        topExtra={(it) => {
          const cg = carouselAt(it.id);
          if (cg) return <span className="st-lbpos">{cg.pick === 0 ? "original" : `${cg.pick + 1} / ${cg.frame.slides.length + 1}`}</span>;
          const sw = swapAt(it.id);
          return sw ? stage.top(sw.frame, sw.pick) : null;
        }}
        extraKeys={(e, it) => {
          const cg = carouselAt(it.id);
          if (cg) return cstage.keys(e, cg.frame, cg.pick);
          const sw = swapAt(it.id);
          return sw ? stage.keys(e, sw.frame, sw.pick) : false;
        }}
        keysLine={(() => {
          const open = stage.shellId((id) => byId.has(id));
          const cg = open ? carouselAt(open) : null;
          if (cg) return cstage.keysLine(cg.frame);
          const sw = open ? swapAt(open) : null;
          return sw ? stage.keysLine(sw.frame) : undefined;
        })()}
        onReuse={(it) => {
          const r = byId.get(it.id);
          if (r && canReuse(r)) router.push(reuseHref(r));
        }}
        renderRail={(it) => {
          const cg = carouselAt(it.id);
          if (cg) {
            const c = carouselOf(cg.group.lead);
            // the Why fold of the picked slide (slide 1 on the original), its pose left out (the rail shows it)
            const slide = cg.group.slides[Math.max(0, cg.pick - 1)] ?? cg.group.lead;
            return (
              <>
                <CarouselRail frame={cg.frame} pick={cg.pick} onPick={cstage.setPick} who={{ name: c?.characterName ?? "", face: "" }} faceUrl="" />
                <WhyFold notes={jobNotes(slide.params, { pose: false })} />
              </>
            );
          }
          const sw = swapAt(it.id);
          if (sw) {
            const who = subjectOf(sw.job);
            return (
              <>
                <SwapRail job={sw.job} pick={sw.pick} lut={stage.lut} name={who.name} face={who.face} />
                <WhyFold notes={jobNotes(byId.get(it.id)?.params)} />
              </>
            );
          }
          const r = byId.get(it.id);
          return r ? <LightboxRail row={r} /> : null;
        }}
        railFoot={(it) => {
          const r = byId.get(it.id);
          const sw = swapAt(it.id);
          const reuse = r && canReuse(r) ? (
            <button
              type="button"
              className="st-lbr-reuse"
              onClick={() => router.push(reuseHref(r))}
              title={
                isModelRunRow(r)
                  ? "fill the Models page with this run’s inputs · R"
                  : sw
                    ? "load this image’s exact inputs into Studio › Image · R"
                    : "load this video’s exact inputs into the Studio · R"
              }
            >
              Reuse
            </button>
          ) : (
            <button type="button" className="st-lbr-reuse" disabled title={REMOVED_TITLE}>
              Reuse
            </button>
          );
          const cg = carouselAt(it.id);
          if (cg) {
            const c = carouselOf(cg.group.lead);
            // a carousel: Download all · zip, This slide, Make again (the Studio's Carousel tab — /?reuse=)
            return (
              <CarouselFoot
                frame={cg.frame}
                pick={cg.pick}
                zipName={`${slug(c?.characterName ?? "") || "carousel"}-${(c?.id ?? it.id).slice(0, 8)}`}
                onMakeAgain={() => router.push(`/?reuse=${it.id}`)}
              />
            );
          }
          if (!sw) return reuse;
          // a swap row: Download (the picked picture) · Download all n · zip, then History's Reuse
          return (
            <>
              <SwapFoot
                job={sw.job}
                pick={sw.pick}
                lut={stage.lut}
                zipName={`${slug(subjectOf(sw.job).name) || "image"}-${it.id.slice(0, 4)}`}
              />
              {reuse}
            </>
          );
        }}
      />
      {hasMore && (
        <button type="button" className="st-btn st-loadmore" disabled={loadingMore} onClick={onLoadMore}>
          {loadingMore ? "Loading…" : "Load 100 more"}
        </button>
      )}
    </>
  );
}

// ── the lightbox's glass rail ──

export function LightboxRail({ row }: { row: GenRow }) {
  const { meta: keys } = useKeyMeta();
  const f = rowFacts(row);
  const money = rowMoney(row);
  const p = obj(row.params);
  const meta: [string, string][] = [];
  const up = upscaleOf(row);
  if (up) {
    meta.push(["output", `${up.resolution} · ${up.fps} fps`]);
    meta.push(["engine", `${engineName(up.engine)} · ${up.toolVersion}`]);
    if (f.seconds != null) meta.push(["length", fmtClock(f.seconds)]);
    if (up.sourceId) meta.push(["source", up.sourceId.slice(0, 4)]);
  } else if (f.run) {
    // a model run: what ran, what it was asked to do, the estimate, why
    meta.push(["model", f.run.name]);
    if (f.run.task) meta.push(["task", f.run.task]);
    if (f.resolution || f.seconds != null) {
      meta.push(["resolution · length", [f.resolution, f.seconds != null ? `${f.seconds} s` : null].filter(Boolean).join(" · ")]);
    }
    if (f.run.estimate.text) meta.push(["estimate", f.run.estimate.text]);
    if (f.outputs.length > 1) meta.push(["outputs", String(f.outputs.length)]);
  } else if (f.wan) {
    meta.push(["resolution · length", [f.resolution, f.seconds != null ? `${f.seconds} s` : null].filter(Boolean).join(" · ") || "—"]);
    meta.push(["model", row.model ?? "wan3"]);
    if (f.ratio) {
      const dims = typeof p.width === "number" && typeof p.height === "number" ? `${p.width} × ${p.height}` : null;
      meta.push(["ratio", [f.ratio, dims].filter(Boolean).join(" · ")]);
    }
    if (f.silent) meta.push(["sound", "off"]);
    if (p.seed != null) meta.push(["seed", String(p.seed)]);
  } else {
    if (typeof p.width === "number" && typeof p.height === "number") meta.push(["size", `${p.width} × ${p.height}`]);
    if (row.model) meta.push(["model", row.model]);
    if (p.seed != null) meta.push(["seed", String(p.seed)]);
  }
  if (f.elapsed != null) meta.push(["time", `${f.elapsed.toFixed(1)} s`]);
  if (money) meta.push(["cost", f.wan || up ? `${money.short} · your key` : money.long]);
  if (f.wan || up) meta.push(["key", keyRefText(rowAtlasKey(row, keys))]);
  // a workflow made it (RB1 — a raw run, or any row a workflow step stamped): its run's short id; the /runs/<id> page
  // comes with the Workflows UI
  const wf = workflowRunOf(row.params);
  if (wf) meta.push(["workflow run", wf.short]);
  return (
    <>
      {(f.character || f.face) && (
        <div className="st-lbr-who">
          {f.face ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumbUrl(f.face, 64)} onError={thumbFallback} alt="" />
          ) : (
            <span className="av" />
          )}
          <div>
            <b>{f.character || "Subject 1"}</b>
            {f.target && <span>replaced {f.target}</span>}
          </div>
        </div>
      )}
      {f.inputs.length > 0 && (
        <div className="st-lbr-ins">
          {f.inputs.map((i) => (
            <InputLink key={`${i.token}-${i.url}`} url={i.url} token={i.token} what={i.what} className="pic">
              <InputPic url={i.url} video={i.video} kind={i.kind} flow />
            </InputLink>
          ))}
        </div>
      )}
      {(!f.wan || f.run) && f.promptText && !(f.run && WAN_TOKEN_RE.test(f.promptText)) && <p className="rs-lb-prompt">{f.promptText}</p>}
      <div className="st-lbr-meta">
        {meta.map(([k, v]) => (
          <div key={k}>
            <span>{k}</span>
            <b>{v}</b>
          </div>
        ))}
      </div>
      {/* a model run's outputs: "n outputs" with links (the stage plays a sound) */}
      {f.run && <RunOutputs outs={f.outputs} player={false} />}
      {/* R13: the prompt that shipped (the hand edit when there was one), full text + Copy; a Wan-shaped run's (RB1) too */}
      {f.wan && !f.run && <ShippedPrompt params={p} />}
      {f.run && f.promptText && WAN_TOKEN_RE.test(f.promptText) && <ShippedPrompt params={{ prompt: f.promptText }} tags="wan" />}
      {/* why it was made (2026-10-06): the note, its author, the job's notes — under the prompt */}
      <WhyFold notes={jobNotes(row.params)} />
    </>
  );
}

// ── the side panel ──

export function GenRail({
  row,
  group,
  onOpen,
  onSent,
}: {
  row: GenRow | null;
  /** a carousel's slide rows (the row is one of them): "Mark sent" marks every done slide */
  group?: readonly GenRow[];
  /** open the lightbox on this row */
  onOpen: (id: string) => void;
  /** put a sent mark on the loaded rows (null = remove it) — the tiles' chips follow at once */
  onSent?: (ids: readonly string[], mark: SentMark | null) => void;
}) {
  const router = useRouter();
  const { meta: keys } = useKeyMeta();
  const [sending, setSending] = useState(false);
  if (!row) {
    return (
      <div className="st-hsel-none">
        <b>Nothing selected</b>
        <span>Click a video to see its exact inputs — and reuse them.</span>
      </div>
    );
  }
  const f = rowFacts(row);
  const money = rowMoney(row);
  const failed = row.status === "failed";
  const done = row.status === "completed";
  const up = upscaleOf(row);
  const cr = carouselOf(row);
  const specs = specsOf(row, f);
  const wf = workflowRunOf(row.params);
  // sent (see the header): the done rows this panel marks — the row, or a carousel's done slides
  const targets = (group?.length ? group : [row]).filter((r) => r.status === "completed");
  const marks = targets.map((r) => readSent(r.params));
  const shownMark = marks.find((m) => m !== null) ?? null;
  const allSent = targets.length > 0 && marks.every((m) => m !== null);
  const toggleSent = async () => {
    const sent = !allSent;
    const rows = targets.filter((r) => (readSent(r.params) !== null) !== sent);
    if (!rows.length || sending) return;
    const before = new Map(rows.map((r) => [r.id, readSent(r.params)]));
    const putBack = (ids: readonly string[]) => ids.forEach((id) => onSent?.([id], before.get(id) ?? null));
    onSent?.([...before.keys()], sent ? sentMark("user", "") : null);
    setSending(true);
    try {
      const res = await fetch("/api/history/sent", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ids: [...before.keys()], sent }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string; updated?: string[]; skipped?: string[]; sent?: SentMark | null };
      if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
      if (sent && body.sent && body.updated?.length) onSent?.(body.updated, body.sent);
      if (body.skipped?.length) {
        putBack(body.skipped);
        toast({ title: "Not marked", detail: "only a finished job can be marked sent" });
      }
    } catch (e) {
      putBack([...before.keys()]);
      toast({ title: sent ? "Couldn't mark it sent" : "Couldn't unmark it", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setSending(false);
    }
  };
  return (
    <>
      <div className="st-hsel">
        <button
          type="button"
          className="res"
          disabled={!done || !f.url}
          onClick={() => onOpen(row.id)}
          title={done ? "open full size · sound on" : undefined}
        >
          {done && f.url && <InputPic url={f.url} video={f.video} kind={f.media} />}
          {!done && !failed && <span className="st-shimmer" />}
        </button>
        <div className="facts">
          <b className="id">{row.id.slice(0, 4)}</b>
          <span className={failed ? "bad" : done ? "ok" : "run"}>
            ● {failed ? "failed" : done ? "done" : row.status === "pending" || row.status === "queued" ? "queued" : "generating"}
          </span>
          {specs && <span className="num dim">{specs}</span>}
          {f.elapsed != null && <span className="num dim">{f.elapsed.toFixed(1)} s</span>}
          {money && <span className="num">{money.long}</span>}
          {failed && <span className="dim">nothing charged</span>}
          {(f.wan || up) && <span className="dim" data-gen-key>Key: {keyRefText(rowAtlasKey(row, keys))}</span>}
          <span className="dim">{new Date(row.created_at).toLocaleDateString([], { day: "numeric", month: "short" })} · {hhmm(row.created_at)}</span>
          {shownMark && <span className="dim" data-gen-sent>↗ {sentTitle(shownMark)}</span>}
          {wf && <span className="dim num" data-gen-workflow={wf.id}>workflow run {wf.short}</span>}
        </div>
      </div>
      {failed && row.error && <div className="st-hsel-err">{row.error}</div>}
      {f.run && <RunOutputs outs={f.outputs} player />}
      <span className="st-h">Exact inputs</span>
      {f.inputs.length > 0 ? (
        <div className="st-hin">
          {f.inputs.map((i) => (
            <InputLink key={`${i.token}-${i.url}`} url={i.url} token={i.token} what={i.what ?? i.label} className="i">
              <span className="pic">
                <InputPic url={i.url} video={i.video} kind={i.kind} flow />
              </span>
              <span className="tok">{i.token}</span>
            </InputLink>
          ))}
        </div>
      ) : (
        <span className="st-hsel-dim">
          {cr
            ? "The photo isn't stored for this carousel."
            : f.run
              ? "No input files — the prompt and settings are the inputs."
              : f.wan
                ? "This video predates input storage."
                : "No input pictures — the prompt and settings are the inputs."}
        </span>
      )}
      <div className="st-hprompt">{up ? "An upscale has no prompt." : f.promptText || "(no prompt)"}</div>
      <WhyFold notes={jobNotes(row.params, { pose: !cr })} />
      {targets.length > 0 && (
        <div className="st-hsel-acts">
          <button
            type="button"
            className="st-btn st-hsent"
            data-gen-mark-sent
            disabled={sending}
            onClick={() => void toggleSent()}
            title={allSent ? "remove the sent mark" : `mark ${cr ? "this carousel" : "it"} sent — handed off for posting (the Sent filter lists them)`}
          >
            {allSent ? "Unmark" : "↗ Mark sent"}
          </button>
        </div>
      )}
      <div className="st-hsel-acts">
        <button
          type="button"
          className="st-btn primary"
          disabled={!canReuse(row)}
          onClick={() => router.push(reuseHref(row))}
          title={
            !canReuse(row)
              ? REMOVED_TITLE
              : isModelRunRow(row)
                ? "fill the Models page with this run’s exact inputs"
                : "load this generation’s exact inputs into the Studio"
          }
        >
          Reuse exact inputs
        </button>
        <button
          type="button"
          className="st-btn"
          disabled={!f.url}
          title="download the full-quality original"
          onClick={() => f.url && downloadUrl(f.url)}
        >
          Download
        </button>
      </div>
    </>
  );
}
