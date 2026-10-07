"use client";

// Studio's lightbox — THE MediaLightbox shell (R4 owns it) fed by the studio store; this file
// owns the rail's content (docs/REDESIGN_2026-09.md §5 R1 · App Screens "lightbox").
// Navigation walks the gallery's current set in gallery order (the videos under the character /
// Failed filter), non-done slots included.
// A Wan 3.0 row's rail: the character (face + name) and whom it replaced (Gemini's target,
// "@Video1" dropped), the exact inputs with their tokens (uploads(params.job); each a link to its
// full-res original in a new tab — R13), resolution ·
// length / model / ratio / sound (only "off") / time / cost on the Atlas key, the prompt that shipped (R13), then
// Reuse + Send to Board. Other rows (old SKY videos) keep the parameter table; the Studio shows
// no image rows since the image pipeline was removed (2026-09-26), and an image row never gets a
// Reuse control here.
// Studio › Image (2026-09-29 — IMAGE.md §4): the set is galleryOf (videos + swap images). A swap
// row is one item (Cards-2 below; until then one item per graded image). Its rail (SwapRail): the
// character, the exact inputs with their tokens (canvas @Image1, head / body / expressions
// @Image2–4, clothing and extras after), task · canvas · settings · cost · file, and the written
// prompt folded away;
// the foot (SwapFoot): Download (the original 16-bit PNG + its size), Reuse as canvas, Run again.
// R / the phone's Reuse = Run again.
// Cards-2 (2026-09-29, Daniel): a swap row is ONE item (← → move between rows). The gallery tile
// opens the row on the image it shows ("<id>#k", parseSwapLightboxId). The title drops "image k of
// n" ("elena/valentine · image · 80 steps") — the stage shows the count.
// Lightbox-4a (2026-09-29, Daniel — design/handoff-image 2/LIGHTBOX-BATCH.md): the stage is the
// Stacked strip (SwapCompare: the picked picture, the stack of "orig" + outputs 1…n left of it).
// Click a card, 0–n or ↑ ↓ pick (0 = the original); the top bar reads "↑ ↓ · 0–n · esc", then
// "2 / 4" (or "original") and the Compare pill (C; off on open, disabled on the original; its X
// stays while the lightbox is open). EVERYTHING follows the pick: the item's url (so the top bar's
// ↓, D and the phone footer), the rail's seed ("—" on the original) and file ("2/4 · output_1.png",
// "canvas · original"), the rail's Download ("Download 2" / "Download original"); Reuse as canvas
// takes the picked output (off on the original — the canvas already). Under Download, "Download
// all n · zip" (n > 1: the graded originals, stored as they are, output_0.png…). The rail's rows
// (Daniel: only the display comes from the designer) keep the inputs; "task" reads "notes" (what
// the user typed) and the seed has its own row ("80 steps · ×n" in settings).
// Grid-groups (2026-09-29, Daniel: "just display them regularly, and put the original LAST"): the
// strip is a plain column — outputs 1…n, then "orig"; 1–n pick an output, 0 the original, ↑ ↓ walk
// the column in its visual order (top = 1, the original last; clamped). The gallery opens a batch on
// the picture clicked in its group ("<id>#k"). Hovering an input thumb in the rail lights its tag in
// the prompt, as the bar does (PromptText litTokens): a Wan row's @ImageN / @Video1 in the prompt that
// shipped; a swap row's @ImageN thumb lights <imageN> in the written prompt, opening the fold when it
// is closed (it stays open). Not on phone (no hover).
// bulk-k (2026-09-29): SwapRail / SwapFoot live in SwapRailParts.tsx (unchanged), shared with the Bulk ›
// Photos monitor's lightbox.
// lut-toggle (2026-09-29, Daniel: "add a lut and no lut version in lightbox to display too"): a row with
// its raw decodes (job.rawImages) gets the LUT | no LUT pill (L) before Compare — LUT on each open; off, the
// picked output shows its raw file (the picture, Compare, "2 / 4 · raw", the rail's file, Download n, the
// top bar's ↓ / D, the phone's Download) and the zip holds the raw files. It lasts across outputs and rows
// while the lightbox stays open; disabled on the original; hidden on a row without raws.
// Upscale (2026-09-30 — opus5-changes/2026-09-30-upscale/PLAN.md): the set is studioGalleryOf (the upscales
// too, pending ones included). A finished video (Wan, old, or an upscale) has an "Upscale" action in its
// foot → Studio › Upscale with that video as the clip (upscaleRow). An upscale row's rail is UpscaleRail
// (the source — a click opens that row here when the set has it —, BytePlus, 720p / 1080p, 60 fps, cost,
// file), its foot UpscaleFoot (Download original, Upscale, Run again); R / the phone's Reuse = Run again.
// Carousel (2026-10-04 — design/handoff-image 4/CAROUSEL.md "Lightbox"): a carousel's slides are ONE item ("cg:<key>",
// the gallery's group; ← → move between gallery cards as before) whose pick walks the group, the original first
// (components/carousel/CarouselLightbox: useCarouselStage, CarouselStage — the stacked strip + the 3:4 picture + "n /
// N" —, CarouselRail, CarouselFoot: Download all · zip, This slide, Retry slide, Make again). ↑ ↓ / 0–9 pick; R and
// the phone's Reuse = Make again.
// RB1 (2026-10-07 — Daniel: "in the end I want the workflows to be raw … our current setups … from raw building
// blocks"): a feed run (studioJobs galleryOf: a model run of kind video or image about a character — a workflow's Wan
// video by the raw `model` node) has its own rail, RunRail: the status, the character (the character_id column), its
// files (RailBits runInputsOf — a Wan-shaped run's as @Image1 … @Video1, hovering one lights its tag in the prompt),
// model · task · resolution · length · time · cost on the key (+ the Gemini part, app spend), "workflow run
// <short id>" when a workflow made it, the prompt that shipped and the Why fold (the note). Its title is "<who> · <the
// model's name> · <kind>". Its Reuse (R, the foot) opens the Models page with the run (History's reuseHref — the Run
// sheet comes with the Workflows UI); a finished video still has Upscale.
// The Feed (2026-10-07, slice U5 — design/handoff-workflows-2026-10-07/CHANGES.md "Lightbox rail" + "Lightbox foot";
// Daniel: "the bar AND the Studio go"): `feed` set = the Feed's lightbox; without it the Studio's is exactly as built.
// The walk follows the Feed's drawn order (a run's rows together — studioJobs feedOrderOf). A row a workflow made gets
// RailBits' RailRun block (the run's head, a row per step that costs — a free step never shows, FR — the cost line) — the
// Wan rail and the run rail drop their own cost lines and "workflow run" row for it, the swap / upscale / carousel rails
// get it under theirs. The foot: "Run again" (primary, R — the Run sheet with this item's values: presets.ts
// presetFromRow on the row read whole, the run's own inputs when a workflow made it) and "Run with…" (the popover "Run
// with this video": the library's workflows whose first input takes a video — studioJobs runWithOf — + "All
// workflows"); Upscale and Reuse are gone (a swap row keeps SwapFoot, its Run again / Reuse as canvas opening the Run
// sheet; a carousel keeps CarouselFoot, its Make again = Run again). Phone: one column, Download · Run again pinned
// (feed.css hides the shell's ✕ · Download · Reuse) and ✕ on the media. The model fact reads the model's name ("Wan
// 3.0", never "wan3" — studioJobs modelNameOf) in the Studio too.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { CharacterWithAssets } from "@/lib/characters";
import { useIsPhone } from "@/lib/useIsPhone";
import { useStudio } from "@/components/studio/useStudioState";
import MediaLightbox, { type LightboxItem } from "@/components/ui/MediaLightbox";
import { BILLING_MODE, estImageUsd, estVideoUsd, fmtUsd, fmtUsdFlat } from "@/lib/pricing";
import { isWanRow, wanAnalysisUsd, wanAtlasUsd } from "@/lib/useSpend";
import StatusPill from "@/components/ui/StatusPill";
import Button from "@/components/ui/Button";
import { LoraChip } from "@/components/ui/chips";
import TokenChip from "@/components/bar/TokenChip";
import SwapCompare, { LutPill, parseSwapLightboxId, rawShown } from "@/components/studio/SwapCompare";
import { byNewest, studioGalleryOf } from "@/components/studio/VideoGallery";
import { UpscaleFoot, UpscaleRail } from "@/components/studio/UpscaleRailParts";
import { isUpscaleJob, upscaleOf } from "@/components/studio/useUpscale";
import { InputLink, RailRun, ShippedPrompt, WAN_TOKEN_RE, WhyFold, inputWhat, runInputsOf, runPromptOf } from "@/components/studio/RailBits";
import { runHref } from "@/components/models/modelsView";
import { jobNotes } from "@/lib/jobNotes";
import { isModelRunRow, readRunParams } from "@/lib/models/types";
import { SwapFoot, SwapRail, slug } from "@/components/studio/SwapRailParts";
import {
  feedOrderOf,
  feedRunOf,
  lengthOf,
  matchesVideoFilter,
  modelNameOf,
  replacedOf,
  runWithOf,
  subjectOf,
  subjectsLabel,
  subjectsOf,
  swapOf,
  swapTooltip,
  type RunParents,
  type RunWithRow,
} from "@/components/studio/studioJobs";
import { isSwapJob, isVideoJob, workflowRunOf, type Job } from "@/lib/jobs";
import { carouselOf, groupCarousels, isCarouselJob, type CarouselGroup } from "@/components/carousel/carouselJobs";
import { CarouselFoot, CarouselRail, CarouselStage, frameOfSlides, pickUrl, useCarouselStage, type CarouselFrame } from "@/components/carousel/CarouselLightbox";
import { VIDEO_URL_RE } from "@/lib/media";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { uploads } from "@/lib/wan/compose";
import type { WanJob, WanUpload } from "@/lib/wan/types";
import VideoStill from "@/components/ui/VideoStill";
import { toast } from "@/components/ui/feedback";
import { useRunSheet } from "@/components/run/useRunSheet";
import { useWorkflowLibrary } from "@/components/feed/RunMenu";
import { createClient } from "@/lib/supabase/client";
import { ROW_COLUMNS, type GenRow } from "@/lib/jobs";
import { fetchWardrobe } from "@/lib/wardrobe";
import { downloadUrl } from "@/lib/download";
import { getRun } from "@/lib/workflows/client";

function param(j: Job, key: string): string {
  const v = j.params?.[key];
  return v == null ? "—" : String(v);
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
/** 480×854 → "9:16" (near enough: the frame is rounded to even pixels). */
function aspect(w: number, h: number): string {
  for (const [x, y] of [[9, 16], [16, 9], [1, 1], [4, 3], [3, 4]]) if (Math.abs(w / h - x / y) < 0.02) return `${x}:${y}`;
  const g = gcd(w, h);
  return `${w / g}:${h / g}`;
}

/** The exact inputs of a Wan row, in upload order (the clip last, as it goes to Atlas). */
function inputsOf(j: Job): WanUpload[] {
  const job = j.params?.job as WanJob | undefined;
  let list: WanUpload[] = [];
  try {
    if (job && Array.isArray(job.characters)) list = uploads(job);
  } catch {
    list = [];
  }
  if (!list.length && Array.isArray(j.params?.uploads)) list = j.params!.uploads as WanUpload[];
  const pics = list.filter((u) => u.role !== "video" && u.url);
  const clip = list.find((u) => u.role === "video" && u.url);
  return clip ? [...pics, clip] : pics;
}

const stem = (name: string) => name.replace(/\.[a-z0-9]{2,4}$/i, "");
function clipName(j: Job): string {
  const c = (j.params?.job as { clip?: unknown } | undefined)?.clip;
  const n = c && typeof c === "object" ? (c as { name?: unknown }).name : undefined;
  const u = typeof c === "string" ? c : c && typeof c === "object" ? (c as { url?: unknown }).url : undefined;
  const raw = typeof n === "string" && n ? n : typeof u === "string" ? decodeURIComponent(u.split("?")[0].split("/").pop() ?? "") : "";
  return stem(raw);
}

/** A Wan 3.0 row's rail (see the header): the subject and whom it replaced, the exact inputs, the
 *  settings table, the prompt that shipped — the hovered input's @ImageN / @Video1 lit in it. */
export function WanRail({ job, characters, feed }: { job: Job; characters: readonly CharacterWithAssets[]; feed?: boolean }) {
  const phone = useIsPhone();
  // the Feed: a row a workflow made shows its run (RailRun), the cost fact with it
  const run = feed && feedRunOf(job) !== null;
  const [lit, setLit] = useState<string | null>(null);
  const who = subjectOf(job, characters);
  const replaced = replacedOf(job);
  const set = (job.params?.settings ?? {}) as { resolution?: unknown; ratio?: unknown; audio?: unknown };
  const pw = job.params?.width;
  const ph = job.params?.height;
  const len = lengthOf(job);
  const elapsed = job.completedAt && job.startedAt ? `${((job.completedAt - job.startedAt) / 1000).toFixed(1)} s` : "—";
  const ins = inputsOf(job);
  return (
    <>
      {job.status === "error" && <StatusPill state="failed">failed · nothing charged</StatusPill>}
      {job.status === "generating" && <StatusPill state="running">running</StatusPill>}
      {(job.status === "queued" || job.status === "submitting") && <StatusPill state="queued" />}
      {job.status === "error" && job.error && <p className="rs-lb-prompt">{job.error}</p>}
      <div className="st-lbwho">
        {who.face ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbUrl(who.face, 64)} alt="" onError={thumbFallback} />
        ) : (
          <i />
        )}
        <span>
          <b>{who.name || "Subject 1"}</b>
          {replaced && <span>replaced {replaced}</span>}
        </span>
      </div>
      {ins.length > 0 && (
        <div className="st-lbins">
          {ins.map((u) => (
            <InputLink
              key={u.token}
              url={u.url}
              token={u.token}
              what={inputWhat(u)}
              className="in"
              onHover={phone ? undefined : (on) => setLit(on ? u.token : null)}
            >
              {u.role === "video" ? (
                // the clip's poster still, never the mp4 (INSTANT, 2026-10-06)
                <VideoStill src={u.url} thumbWidth={200} hoverPlay={false} />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumbUrl(u.url, 200)} alt="" onError={thumbFallback} loading="lazy" />
              )}
              <TokenChip token={u.token} media />
            </InputLink>
          ))}
        </div>
      )}
      <table className="rs-lb-params">
        <tbody>
          <tr><td>resolution · length</td><td>{String(set.resolution ?? "—")} · {len ? `${len} s` : "—"}</td></tr>
          <tr><td>model</td><td>{modelNameOf(job) || "Wan 3.0"}</td></tr>
          <tr>
            <td>ratio</td>
            <td>
              {String(set.ratio ?? "adaptive")}
              {typeof pw === "number" && typeof ph === "number" && pw > 0 && ph > 0 ? ` · ${aspect(pw, ph)}` : ""}
            </td>
          </tr>
          {set.audio === false && <tr><td>sound</td><td>off</td></tr>}
          <tr><td>time</td><td>{elapsed}</td></tr>
          {!run && <tr><td>cost</td><td>{job.status === "error" ? "$0 · nothing charged" : `${fmtUsdFlat(wanAtlasUsd(job))} · your key`}</td></tr>}
        </tbody>
      </table>
      {run && <RailRun job={job} />}
      <ShippedPrompt params={job.params} tags="wan" lit={lit} />
    </>
  );
}

/** A model run's rail (RB1 — see the header): who, the files it was given, the facts, the prompt, the Why fold. */
export function RunRail({ job, characters, feed }: { job: Job; characters: readonly CharacterWithAssets[]; feed?: boolean }) {
  const phone = useIsPhone();
  const [lit, setLit] = useState<string | null>(null);
  const run = readRunParams(job.params);
  if (!run) return null;
  const subjects = subjectsOf(job, characters);
  const who = subjectsLabel(subjects);
  const face = subjects[0]?.face ?? "";
  const ins = runInputsOf(run);
  const res = run.inputs.resolution ?? run.sent?.resolution;
  const len = lengthOf(job);
  const elapsed = job.completedAt && job.startedAt ? `${((job.completedAt - job.startedAt) / 1000).toFixed(1)} s` : "—";
  const prompt = runPromptOf(run);
  const wanTags = WAN_TOKEN_RE.test(prompt);
  const enhance = wanAnalysisUsd(job);
  const wf = workflowRunOf(job.params);
  // the Feed: the run's block (RailRun) carries the cost, the Gemini part and the run's link
  const inRun = !!feed && !!wf;
  return (
    <>
      {job.status === "error" && <StatusPill state="failed">failed · nothing charged</StatusPill>}
      {job.status === "generating" && <StatusPill state="running">running</StatusPill>}
      {(job.status === "queued" || job.status === "submitting") && <StatusPill state="queued" />}
      {job.status === "error" && job.error && <p className="rs-lb-prompt">{job.error}</p>}
      {who && (
        <div className="st-lbwho">
          {face ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumbUrl(face, 64)} alt="" onError={thumbFallback} />
          ) : (
            <i />
          )}
          <span>
            <b>{who}</b>
          </span>
        </div>
      )}
      {ins.length > 0 && (
        <div className="st-lbins">
          {ins.map((u) => (
            <InputLink
              key={`${u.token}-${u.url}`}
              url={u.url}
              token={u.token}
              what={u.what}
              className="in"
              onHover={phone || !wanTags ? undefined : (on) => setLit(on ? u.token : null)}
            >
              {u.video ? (
                // the clip's poster still, never the mp4 (INSTANT, 2026-10-06)
                <VideoStill src={u.url} thumbWidth={200} hoverPlay={false} />
              ) : u.kind === "image" ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumbUrl(u.url, 200)} alt="" onError={thumbFallback} loading="lazy" />
              ) : null}
              <TokenChip token={u.token} media />
            </InputLink>
          ))}
        </div>
      )}
      <table className="rs-lb-params">
        <tbody>
          <tr><td>model</td><td>{run.name}</td></tr>
          {run.task && <tr><td>task</td><td>{run.task}</td></tr>}
          {(typeof res === "string" || len > 0) && (
            <tr><td>resolution · length</td><td>{typeof res === "string" ? res : "—"} · {len ? `${len} s` : "—"}</td></tr>
          )}
          <tr><td>time</td><td>{elapsed}</td></tr>
          {!inRun && <tr><td>cost</td><td>{job.status === "error" ? "$0 · nothing charged" : `${fmtUsdFlat(wanAtlasUsd(job))} · your key`}</td></tr>}
          {!inRun && enhance > 0 && <tr><td>Gemini</td><td>{fmtUsd(enhance)} · app</td></tr>}
          {wf && !inRun && (
            <tr>
              <td>workflow run</td>
              <td data-workflow-run={wf.id}>{wf.short}</td>
            </tr>
          )}
        </tbody>
      </table>
      {inRun && <RailRun job={job} />}
      {prompt && <ShippedPrompt params={{ prompt }} tags={wanTags ? "wan" : undefined} lit={lit} />}
      <WhyFold notes={jobNotes(job.params)} />
    </>
  );
}

// ── the Feed's foot (slice U5 — see the header) ──────────────────────────────────────────────────────────────────
/** A row read whole (ROW_COLUMNS) — what presetFromRow maps back to a workflow's values. */
async function readRow(id: string): Promise<GenRow | null> {
  const { data } = await createClient().from("generations").select(ROW_COLUMNS).eq("id", id).maybeSingle();
  return (data as GenRow | null) ?? null;
}

/** "Run again" (the Feed): the Run sheet with this item's values — presets.ts presetFromRow on the row read whole (the
 *  wardrobe and the characters turn its pictures back into ids; a workflow's row: its run's own inputs), else the run's
 *  own workflow and inputs; presets.ts loads on the click (it carries the contract's validators). */
function useRunAgain(characters: readonly CharacterWithAssets[], onOpened: () => void) {
  const sheet = useRunSheet();
  const [busy, setBusy] = useState(false);
  async function run(job: Job) {
    if (busy) return;
    if (!job.dbId) {
      toast({ title: "Nothing to run again yet", detail: "this item has not reached the server" });
      return;
    }
    setBusy(true);
    try {
      const stamp = feedRunOf(job);
      const [{ presetFromRow }, row, view, wardrobe] = await Promise.all([
        import("@/lib/workflows/presets"),
        readRow(job.dbId),
        stamp ? getRun(stamp.runId).catch(() => null) : Promise.resolve(null),
        fetchWardrobe().catch(() => undefined),
      ]);
      const runs = view ? [{ id: view.id, workflow_slug: view.workflow.slug, inputs: view.inputs }] : undefined;
      const draft = row ? presetFromRow(row, { characters, wardrobe, runs }) : null;
      if (draft) {
        sheet.open({ workflow: draft.workflow, values: draft.values, source: "lightbox" });
        if (draft.dropped.length) toast({ title: "Not everything was carried over", detail: draft.dropped.join(" ") });
        onOpened();
        return;
      }
      const ref = view ? (view.workflow.id ?? view.workflow.slug) : null;
      if (view && ref) {
        sheet.open({ workflow: ref, values: view.inputs, source: "lightbox" });
        onOpened();
        return;
      }
      toast({ title: "Nothing to run again", detail: "no workflow knows how this item was made" });
    } catch (e) {
      toast({ title: "Couldn't open the Run sheet", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }
  return { run, busy };
}

/** "Run with this video" (the handoff's popover above the foot): the workflows whose first input takes the media, then
 *  "All workflows". Outside click closes it (Esc: the lightbox's extraKeys). */
function RunWithPop({ kind, onPick, onClose }: { kind: "video" | "image"; onPick: (row: RunWithRow) => void; onClose: () => void }) {
  const lib = useWorkflowLibrary();
  const rows = lib ? runWithOf([...lib.builtins, ...lib.workflows], kind) : null;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const down = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener("mousedown", down);
    return () => document.removeEventListener("mousedown", down);
  }, [onClose]);
  const what = kind === "video" ? "video" : "picture";
  return (
    <div ref={box} className="st-pop fd-menu fd-runwith" role="menu" aria-label={`Run with this ${what}`} data-testid="feed-run-with">
      <span className="fd-menu-h">Run with this {what}</span>
      {rows === null ? (
        <span className="fd-menu-note">…</span>
      ) : rows.length === 0 ? (
        <span className="fd-menu-note">No workflow takes a {what} first.</span>
      ) : (
        rows.map((r) => (
          <button key={r.ref} type="button" role="menuitem" className="fd-menu-row" onClick={() => onPick(r)}>
            <span className="nm">{r.name}</span>
            <span className="mt">{r.meta}</span>
          </button>
        ))
      )}
      <i className="fd-menu-line" aria-hidden />
      <Link className="fd-menu-all" href="/workflows">
        All workflows
      </Link>
    </div>
  );
}

/** The Feed's lightbox options (slice U5); absent = the Studio's lightbox. */
export type LightboxFeed = {
  /** child run id → its batch's run id (FeedNext reads them) — the walk keeps a batch's rows together */
  parents?: RunParents;
};

export default function Lightbox({ feed }: { feed?: LightboxFeed }) {
  const s = useStudio();
  const router = useRouter();
  const phone = useIsPhone();
  // the Feed's "Run again" (the Run sheet) — closes the lightbox once the sheet opens
  const again = useRunAgain(s.video.characters, () => s.setLightboxId(null));
  const sheet = useRunSheet();
  // Video rows, swap images and upscales can be reused (the image pipeline's old rows cannot); a model run (RB1) on the
  // Models page.
  const canReuse = (j: Job) => isVideoJob(j) || isSwapJob(j) || isUpscaleJob(j) || isCarouselJob(j) || isModelRunRow(j);
  /** a model run's Reuse: the Models page with that run (History's reuseHref) — never the Studio's bars */
  const reuseRun = (j: Job): boolean => {
    if (!isModelRunRow(j) || !j.dbId) return false;
    router.push(runHref(j.dbId));
    s.setLightboxId(null);
    return true;
  };
  // the gallery's order (newest first — VideoGallery byNewest), the upscales included; a carousel's slides are ONE
  // entry (its group), as the gallery shows them
  const { list: gallery, groups: carousels } = groupCarousels(
    byNewest(studioGalleryOf(s.jobs).filter((j) => matchesVideoFilter(j, s.videoFilter, s.video.characters))),
  );
  // the Feed walks its drawn order: a run's rows together, by item (VideoGallery's run groups)
  const list = feed ? feedOrderOf(gallery, feed.parents) : gallery;
  // the open carousel's pick (0 = the original, k = slide k)
  const cstage = useCarouselStage(s.lightboxId);
  /** item id → its carousel group and frame */
  const cgById = new Map<string, { group: CarouselGroup<Job>; frame: CarouselFrame; pick: number }>();
  // The open swap row's pick (see the header): 0 = the original, k = output k. The tile's "<id>#k"
  // opens on output k; a pick lasts until the lightbox moves to another item or closes. Compare
  // and its line (X, % from the left) last while the lightbox stays open: off / 50 % on open.
  const want = parseSwapLightboxId(s.lightboxId);
  const [seen, setSeen] = useState(s.lightboxId);
  const [picked, setPicked] = useState<number | null>(null);
  const [compare, setCompare] = useState(false);
  const [split, setSplit] = useState(50);
  // the LUT switch (true = the graded files): LUT on each open, kept across outputs and rows
  const [lut, setLut] = useState(true);
  // the Feed's "Run with…" popover (closed on every move)
  const [withOpen, setWithOpen] = useState(false);
  if (seen !== s.lightboxId) {
    setSeen(s.lightboxId);
    setPicked(null);
    setWithOpen(false);
    if (s.lightboxId === null) {
      setCompare(false);
      setSplit(50);
      setLut(true);
    }
  }
  const clampTo = (n: number, v: number) => Math.min(Math.max(1, n), Math.max(1, v));
  /** A swap row's finished outputs, their raw decodes ([] = none) and its original ("" when it has none). */
  const frameOf = (job: Job) => ({
    results: job.status === "done" ? (job.images ?? []) : [],
    raws: job.status === "done" ? (job.rawImages ?? []) : [],
    original: swapOf(job)?.canvasUrl ?? "",
  });
  // one item per video; one per swap row (its url = the picked picture as shown — graded or raw; the
  // strip keeps output 1)
  const byId = new Map<string, { job: Job; pick: number }>();
  const items: LightboxItem[] = list.flatMap((j): LightboxItem[] => {
    const group = carousels.get(j.id);
    if (group) {
      const id = `cg:${group.key}`;
      const frame = frameOfSlides(group.slides);
      const pick = cstage.pickOf(id, frame);
      cgById.set(id, { group, frame, pick });
      byId.set(id, { job: j, pick });
      const thumb = group.slides.find((x) => x.status === "done")?.images?.[0] ?? frame.photoUrl;
      return [{ id, url: pickUrl(frame, pick) || undefined, thumb, video: false, statusWord: "generating" }];
    }
    if (isSwapJob(j)) {
      const { results, raws, original } = frameOf(j);
      const want1 = want?.id === j.id ? (picked ?? want.result) : 1;
      const pick = want1 === 0 && original && results.length ? 0 : clampTo(results.length, want1);
      byId.set(j.id, { job: j, pick });
      return [
        {
          id: j.id,
          url: pick === 0 ? original : rawShown(raws, pick, lut) || results[pick - 1],
          thumb: results[0],
          video: false,
          statusWord: j.status === "error" ? `failed — ${j.error ?? ""}` : swapTooltip(j) || j.status,
        },
      ];
    }
    byId.set(j.id, { job: j, pick: 0 });
    const url = j.images?.[0];
    const video = isVideoJob(j) || isUpscaleJob(j) || (!!url && VIDEO_URL_RE.test(url));
    return [
      {
        id: j.id,
        url: j.status === "done" ? url : undefined,
        video,
        statusWord: j.status === "error" ? `failed — ${j.error ?? ""}` : j.status,
      },
    ];
  });
  const close = () => s.setLightboxId(null);
  // the open row id as the shell knows it ("<id>#2" → "<id>")
  const openId = want && byId.has(want.id) ? want.id : s.lightboxId;
  const openEntry = openId ? byId.get(openId) : undefined;
  /** Pick a picture of the open swap row (0 = the original). → false when it has no such picture. */
  const select = (job: Job, k: number): boolean => {
    const { results, original } = frameOf(job);
    if (!results.length || k < 0 || k > results.length || (k === 0 && !original)) return false;
    setPicked(k);
    return true;
  };
  const openFrame = openEntry && isSwapJob(openEntry.job) ? frameOf(openEntry.job) : null;

  const title = (j: Job): string => {
    const cr = carouselOf(j);
    if (cr) {
      // "Elena · carousel · 8 slides"
      const who = subjectsLabel(subjectsOf(j, s.video.characters)) || cr.characterName;
      return [who || null, "carousel", `${cr.of} slide${cr.of === 1 ? "" : "s"}`].filter(Boolean).join(" · ");
    }
    const up = upscaleOf(j);
    if (up) {
      // "Aria · upscale · 720p · 60 fps"
      const who = subjectsLabel(subjectsOf(j, s.video.characters));
      return [who || null, "upscale", up.resolution, `${up.fps} fps`].filter(Boolean).join(" · ");
    }
    if (isSwapJob(j)) {
      // "Aria · image · 80 steps" — a batch too (the frame shows the count)
      const who = subjectsLabel(subjectsOf(j, s.video.characters));
      const sw = swapOf(j);
      return [who || null, "image", sw ? `${sw.steps} steps` : null].filter(Boolean).join(" · ");
    }
    // a model run (RB1): "Aria · Wan 3.0 Prime Reference-to-Video · video"
    const run = readRunParams(j.params);
    if (run) return [subjectsLabel(subjectsOf(j, s.video.characters)) || run.characterName || null, run.name, run.kind].filter(Boolean).join(" · ");
    if (!isWanRow(j)) return isVideoJob(j) ? "video" : "image";
    const who = subjectsLabel(subjectsOf(j, s.video.characters)).replace(/ · /g, " and ");
    const clip = clipName(j);
    const set = (j.params?.settings ?? {}) as { resolution?: unknown };
    const len = lengthOf(j);
    return [
      [who, clip].filter(Boolean).join(" in ") || "video",
      typeof set.resolution === "string" ? set.resolution : null,
      len ? `${len} s` : null,
    ]
      .filter(Boolean)
      .join(" · ");
  };

  const railContent = (it: LightboxItem) => {
    const entry = byId.get(it.id);
    if (!entry) return null;
    const job = entry.job;
    const cg = cgById.get(it.id);
    // the Feed: a row a workflow made shows its run under the rail (the Wan and run rails place it themselves)
    const runBlock = feed ? <RailRun job={job} /> : null;
    if (cg) {
      const who = subjectOf(job, s.video.characters);
      const c = carouselOf(job);
      const saved = s.video.characters.find((x) => x.id === job.characterId);
      const face = (c?.faceAssetId && saved?.assets.face.find((a) => a.id.toLowerCase() === c.faceAssetId?.toLowerCase())?.url) || who.face;
      return (
        <>
          <CarouselRail
            frame={cg.frame}
            pick={cg.pick}
            onPick={cstage.setPick}
            who={{ name: who.name || c?.characterName || "", face: who.face }}
            faceUrl={face}
          />
          {runBlock}
        </>
      );
    }
    const up = upscaleOf(job);
    if (up) {
      // the source row: named as this lightbox names it; a click opens it here when the set has it
      const src = up.sourceId ? s.jobs.find((x) => (x.dbId ?? x.id).toLowerCase() === up.sourceId) : undefined;
      const inSet = src && byId.has(src.id) ? src : undefined;
      return (
        <>
          <UpscaleRail job={job} sourceTitle={src ? title(src) : undefined} onSource={inSet ? () => s.setLightboxId(inSet.id) : undefined} />
          {runBlock}
        </>
      );
    }
    if (isSwapJob(job)) {
      const who = subjectOf(job, s.video.characters);
      return (
        <>
          <SwapRail job={job} pick={entry.pick} lut={lut} name={who.name} face={who.face} />
          {runBlock}
        </>
      );
    }
    if (readRunParams(job.params)) return <RunRail job={job} characters={s.video.characters} feed={!!feed} />;
    if (isWanRow(job)) return <WanRail job={job} characters={s.video.characters} feed={!!feed} />;
    const video = isVideoJob(job) || (!!job.images?.[0] && VIDEO_URL_RE.test(job.images[0]));
    const elapsed =
      job.completedAt && job.startedAt ? `${((job.completedAt - job.startedAt) / 1000).toFixed(1)}s` : "—";
    const rowCost =
      BILLING_MODE === "usd" ? `≈ ${fmtUsd(video ? estVideoUsd() : estImageUsd())}` : `${video ? "—" : s.cost} cr`;
    const loras: { name: string; strength: number }[] = Array.isArray(job.params?.loras)
      ? (job.params!.loras as { name: string; strength: number }[])
      : [];
    const customLoraUrl = typeof job.params?.customLoraUrl === "string" ? job.params.customLoraUrl : null;
    return (
      <>
        {job.status === "done" && <StatusPill state="done" />}
        {job.status === "error" && <StatusPill state="failed">{job.dbId ? "failed · refunded" : "failed"}</StatusPill>}
        {job.status === "generating" && <StatusPill state="running">running</StatusPill>}
        {(job.status === "queued" || job.status === "submitting") && <StatusPill state="queued" />}
        <p className="rs-lb-prompt">{job.prompt || "—"}</p>
        {(loras.length > 0 || customLoraUrl) && (
          <div className="rs-lb-loras">
            {loras.map((l) => (
              <LoraChip key={l.name}>
                {l.name.replace(/^.*\//, "")} · {l.strength}
              </LoraChip>
            ))}
            {customLoraUrl && <LoraChip>{customLoraUrl.split("/").pop()}</LoraChip>}
          </div>
        )}
        <table className="rs-lb-params">
          <tbody>
            <tr><td>dimensions</td><td>{job.width}×{job.height}</td></tr>
            <tr><td>model</td><td>{job.model ?? (video ? "video" : "raw")}</td></tr>
            {!video && (
              <>
                <tr><td>sampler</td><td>{param(job, "sampler")} / {param(job, "scheduler")}</td></tr>
                <tr><td>steps / cfg</td><td>{param(job, "steps")} / {param(job, "cfg")}</td></tr>
                <tr><td>denoise</td><td>{param(job, "denoise")}</td></tr>
              </>
            )}
            <tr><td>seed</td><td>{job.seed || "—"}</td></tr>
            <tr><td>elapsed</td><td>{elapsed}</td></tr>
            <tr><td>cost</td><td>{rowCost}</td></tr>
            <tr><td>created</td><td>{new Date(job.startedAt).toLocaleString()}</td></tr>
          </tbody>
        </table>
      </>
    );
  };

  // the Feed's phone: ✕ on the media (feed.css .fd-lbx — the shell's pinned ✕ is hidden there)
  const railBody = (it: LightboxItem) =>
    feed && phone ? (
      <>
        <button type="button" className="fd-lbx" aria-label="Close" title="Close" onClick={close}>
          ✕
        </button>
        {railContent(it)}
      </>
    ) : (
      railContent(it)
    );

  /** "Run with…" picked: the Run sheet of that workflow with this item's media as its first input (+ the item's
   *  character where the workflow takes one character) */
  const runWith = (job: Job, row: RunWithRow, url: string) => {
    const values: Record<string, unknown> = { [row.inputKey]: row.list ? [url] : url };
    if (row.characterKey && job.characterId) values[row.characterKey] = job.characterId;
    sheet.open({ workflow: row.ref, values, source: "lightbox" });
    close();
  };

  /** The Feed's foot (see the header): phone = Download · Run again pinned; a carousel / a swap row keep their feet
   *  (Make again / Run again / Reuse as canvas → the Run sheet); anything else = Run again (R) + Run with…. */
  const feedFoot = (it: LightboxItem) => {
    const entry = byId.get(it.id);
    if (!entry) return null;
    const job = entry.job;
    const cg = cgById.get(it.id);
    const url = it.url ?? undefined;
    if (phone) {
      return (
        <div className="fd-lbpfoot">
          {url && (
            <button type="button" className="dl" onClick={() => void downloadUrl(url)} title="Download the original">
              Download
            </button>
          )}
          <button type="button" className="again" disabled={!job.dbId || again.busy} onClick={() => void again.run(job)}>
            Run again
          </button>
        </div>
      );
    }
    if (cg) {
      const who = subjectOf(job, s.video.characters).name || carouselOf(job)?.characterName || "carousel";
      return (
        <CarouselFoot
          frame={cg.frame}
          pick={cg.pick}
          zipName={`${slug(who) || "carousel"}-${(carouselOf(job)?.id ?? cg.group.key).slice(0, 8)}`}
          onRetry={(slide) => s.carousel.retrySlide(slide, cg.group.slides)}
          onMakeAgain={() => void again.run(job)}
        />
      );
    }
    if (isSwapJob(job)) {
      return (
        <SwapFoot
          job={job}
          pick={entry.pick}
          lut={lut}
          zipName={`${slug(subjectOf(job, s.video.characters).name) || "image"}-${(job.dbId ?? job.id).slice(0, 4)}`}
          onReuseCanvas={() => {
            if (entry.pick > 0 && url) {
              sheet.open({
                workflow: "builtin:image",
                values: { photo: url, ...(job.characterId ? { characterId: job.characterId } : {}) },
                source: "lightbox",
              });
              close();
            }
          }}
          onRunAgain={() => void again.run(job)}
        />
      );
    }
    const kind: "video" | "image" | null = job.status !== "done" || !url ? null : it.video ? "video" : "image";
    return (
      <div className="st-lbfoot fd-lbfoot">
        <Button hint="R" disabled={!job.dbId || again.busy} onClick={() => void again.run(job)}>
          Run again
        </Button>
        {kind && (
          <Button
            variant="ghost"
            aria-haspopup="menu"
            aria-expanded={withOpen}
            data-testid="feed-run-with-btn"
            // the popover closes on an outside mousedown — the trigger is outside it
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => setWithOpen((o) => !o)}
          >
            Run with…
          </Button>
        )}
        {kind && withOpen && url && <RunWithPop kind={kind} onPick={(row) => runWith(job, row, url)} onClose={() => setWithOpen(false)} />}
      </div>
    );
  };

  const railFoot = (it: LightboxItem) => {
    if (feed) return feedFoot(it);
    const entry = byId.get(it.id);
    if (!entry) return null;
    const job = entry.job;
    const cg = cgById.get(it.id);
    if (cg) {
      const who = subjectOf(job, s.video.characters).name || carouselOf(job)?.characterName || "carousel";
      return (
        <CarouselFoot
          frame={cg.frame}
          pick={cg.pick}
          zipName={`${slug(who) || "carousel"}-${(carouselOf(job)?.id ?? cg.group.key).slice(0, 8)}`}
          onRetry={(slide) => s.carousel.retrySlide(slide, cg.group.slides)}
          onMakeAgain={() => {
            if (s.carousel.makeAgain(job)) close();
          }}
        />
      );
    }
    if (isSwapJob(job)) {
      return (
        <SwapFoot
          job={job}
          pick={entry.pick}
          lut={lut}
          zipName={`${slug(subjectOf(job, s.video.characters).name) || "image"}-${(job.dbId ?? job.id).slice(0, 4)}`}
          onReuseCanvas={() => {
            if (entry.pick > 0 && s.reuseAsCanvas(job, entry.pick - 1)) close();
          }}
          onRunAgain={() => {
            if (s.reuseSwap(job)) close();
          }}
        />
      );
    }
    // a finished video → "Upscale": that video in Studio › Upscale (an upscale: this result again)
    const upscaleIt = () => {
      if (s.upscaleRow(job, title(job))) close();
    };
    if (isUpscaleJob(job)) {
      return (
        <UpscaleFoot
          job={job}
          onUpscale={upscaleIt}
          onRunAgain={() => {
            if (s.reuseUpscale(job)) close();
          }}
        />
      );
    }
    const url = job.status === "done" ? job.images?.[0] : undefined;
    const doneVideo = !!url && VIDEO_URL_RE.test(url);
    return (
      <div className="st-lbfoot">
        {canReuse(job) && (
          <Button
            hint="R"
            disabled={!job.dbId}
            onClick={() => {
              if (reuseRun(job)) return;
              s.reuseById(job.dbId!);
              close();
            }}
          >
            Reuse
          </Button>
        )}
        {doneVideo && (
          <Button variant="ghost" title="Upscale this video · BytePlus 720p / 1080p, 60 fps" onClick={upscaleIt}>
            Upscale
          </Button>
        )}
      </div>
    );
  };

  return (
    <MediaLightbox
      items={items}
      openId={openId}
      onOpen={(id) => s.setLightboxId(id)}
      topLeft={(it) => {
        const job = byId.get(it.id)?.job;
        return job?.dbId ? job.dbId.slice(0, 4) : "····";
      }}
      kindLabel={(it) => {
        const entry = byId.get(it.id);
        return entry ? title(entry.job) : "video";
      }}
      renderRail={railBody}
      renderMedia={(it) => {
        const cg = cgById.get(it.id);
        if (cg) return <CarouselStage frame={cg.frame} pick={cg.pick} onPick={cstage.setPick} />;
        const entry = byId.get(it.id);
        if (!entry || !isSwapJob(entry.job)) return null;
        const { results, raws, original } = frameOf(entry.job);
        if (!results.length) return null; // working / failed: the status word, as before
        return (
          <SwapCompare
            original={original}
            results={results}
            raws={raws}
            pick={entry.pick}
            onPick={(k) => select(entry.job, k)}
            lut={lut}
            onLut={() => setLut((v) => !v)}
            compare={compare}
            onCompare={() => setCompare((c) => !c)}
            split={split}
            onSplit={setSplit}
          />
        );
      }}
      topExtra={(it) => {
        const cg = cgById.get(it.id);
        if (cg) return <span className="st-lbpos">{cg.pick === 0 ? "original" : `${cg.pick + 1} / ${cg.frame.slides.length + 1}`}</span>;
        // "2 / 4" ("2 / 4 · raw", or "original"), then LUT | no LUT (L) and Compare (C) — both disabled on
        // the original (Compare off-looking there)
        const entry = byId.get(it.id);
        if (!entry || !isSwapJob(entry.job)) return null;
        const { results, raws, original } = frameOf(entry.job);
        if (!results.length) return null;
        const on = compare && entry.pick > 0;
        const raw = rawShown(raws, entry.pick, lut);
        return (
          <>
            <span className="st-lbpos">{entry.pick === 0 ? "original" : `${entry.pick} / ${results.length}${raw ? " · raw" : ""}`}</span>
            {raws.length > 0 && <LutPill lut={lut} disabled={entry.pick === 0} onToggle={() => setLut((v) => !v)} />}
            {original && (
              <button
                type="button"
                className={`st-lbcmp${on ? " on" : ""}`}
                aria-pressed={on}
                disabled={entry.pick === 0}
                title="Compare with the original · C"
                onClick={() => setCompare((c) => !c)}
              >
                Compare<span className="k">C</span>
              </button>
            )}
          </>
        );
      }}
      extraKeys={(e, it) => {
        // the Feed: Esc closes "Run with…" first (the lightbox stays)
        if (feed && withOpen && e.key === "Escape") {
          e.preventDefault();
          setWithOpen(false);
          return true;
        }
        // a carousel: 0–9 pick (0 = the original), ↑ ↓ walk the strip
        const cg = cgById.get(it.id);
        if (cg) return cstage.keys(e, cg.frame, cg.pick);
        // a swap row: 1–n pick an output, 0 the original, ↑ ↓ walk the strip, C = Compare, L = LUT | no LUT
        if (e.metaKey || e.ctrlKey || e.altKey) return false;
        const entry = byId.get(it.id);
        if (!entry || !isSwapJob(entry.job)) return false;
        const { results, raws, original } = frameOf(entry.job);
        if (!results.length) return false;
        if (e.key === "c" || e.key === "C") {
          e.preventDefault();
          if (entry.pick > 0 && original) setCompare((c) => !c);
          return true;
        }
        if ((e.key === "l" || e.key === "L") && raws.length) {
          e.preventDefault();
          if (entry.pick > 0) setLut((v) => !v);
          return true;
        }
        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          // the strip's visual order: outputs 1…n, the original last; clamped at both ends
          e.preventDefault();
          const order = [...results.map((_, i) => i + 1), ...(original ? [0] : [])];
          const at = Math.max(0, order.indexOf(entry.pick));
          select(entry.job, order[Math.min(order.length - 1, Math.max(0, at + (e.key === "ArrowDown" ? 1 : -1)))]);
          return true;
        }
        if (!/^[0-9]$/.test(e.key) || !select(entry.job, Number(e.key))) return false;
        e.preventDefault();
        return true;
      }}
      railFoot={railFoot}
      railDefaultOpen
      onReuse={(it) => {
        const job = byId.get(it.id)?.job;
        if (job && !canReuse(job)) return; // an old image row: no Reuse (and no notice)
        // the Feed: R = Run again (the Run sheet), whatever the row
        if (feed) {
          if (job) void again.run(job);
          return;
        }
        // a carousel: Make again (its photo, character, face and plan back in the Carousel tab)
        if (job && isCarouselJob(job)) {
          if (s.carousel.makeAgain(job)) close();
          return;
        }
        // a swap: Run again (its inputs back in the Image tab)
        if (job && isSwapJob(job)) {
          if (s.reuseSwap(job)) close();
          return;
        }
        // an upscale: Run again (its source + resolution back in the Upscale tab)
        if (job && isUpscaleJob(job)) {
          if (s.reuseUpscale(job)) close();
          return;
        }
        // a model run (RB1): the Models page
        if (job && reuseRun(job)) return;
        if (job?.dbId) {
          s.reuseById(job.dbId);
          s.setLightboxId(null);
        }
      }}
      keysLine={
        openId && cgById.has(openId)
          ? cstage.keysLine(cgById.get(openId)!.frame)
          : openFrame?.results.length
            ? `↑ ↓ · ${openFrame.original ? 0 : 1}–${openFrame.results.length} · esc`
            : "← → · i · esc"
      }
    />
  );
}
