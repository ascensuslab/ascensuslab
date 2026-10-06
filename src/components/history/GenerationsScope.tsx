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

import { InputLink, ShippedPrompt, inputWhat } from "@/components/studio/RailBits";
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
import MediaLightbox from "@/components/ui/MediaLightbox";
import { Selbar } from "@/components/ui/unified";
import { toast } from "@/components/ui/feedback";
import { useRangeSelect } from "@/lib/useRangeSelect";
import { parallel } from "@/lib/parallel";
import { BILLING_MODE, fmtUsd, fmtUsdFlat, gpuUsd, rowGpuSeconds } from "@/lib/pricing";
import { isVideoRow, isWanRow, rowUsd, wanAtlasUsd } from "@/lib/useSpend";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import VideoStill from "@/components/ui/VideoStill";
import { downloadUrl } from "@/lib/download";
import { gradedSwapImages, rowToJob, type Job } from "@/lib/jobs";
import { carouselOf, carouselZipFiles, groupCarousels, isCarouselJob, planSummary, slidesUsd, type CarouselGroup } from "@/components/carousel/carouselJobs";
import { SlideTile } from "@/components/carousel/CarouselGroup";
import { CarouselFoot, CarouselRail, CarouselStage, frameOfSlides, pickUrl, useCarouselStage } from "@/components/carousel/CarouselLightbox";
import { engineName, upscaleOf, upscaleTitle, upscaleUsdOf } from "@/components/studio/useUpscale";
import { VIDEO_URL_RE } from "@/lib/media";
import { uploads } from "@/lib/wan/compose";
import type { WanJob } from "@/lib/wan/types";
import { useKeyMeta } from "@/components/rail/AccountPopover";
import { keyRefText, rowAtlasKey } from "@/lib/atlasKeys";
import {
  dayLabel,
  groupByDay,
  type GenFilter,
  type GenRow,
} from "@/components/history/useHistoryData";

/** Why an image row can't be reused (the Studio has no image tabs since 2026-09-26). */
const REMOVED_TITLE = "images were removed 2026-09-26 — this row stays viewable, not reusable";

/** The row as the Studio's feed reads it (GenCard's states, a swap's graded images) — this select has
 *  no provider_job_id. */
const rowJob = (r: GenRow): Job => rowToJob({ ...r, provider_job_id: null });
/** A swap row (Studio › Image, Bulk › Photos) — mode "swap". */
const isSwapRow = (r: GenRow): boolean => r.mode === "swap";
/** Reuse sends the row to the Studio (/?reuse=): videos, and swap images (the Studio's Run again —
 *  Studio › Image with the row's inputs); rows of the removed image pipeline cannot. */
const canReuse = (r: GenRow): boolean => isVideoRow(r) || isSwapRow(r) || !!upscaleOf(r) || isCarouselJob(r);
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
  /** the job's pictures in @ order, the clip last (the design's row) */
  inputs: { url: string; token: string; video: boolean; label?: string; what?: string }[];
  /** what shipped (Wan: params.prompt, the composed/edited prompt) */
  promptText: string | null;
};

function rowFacts(r: GenRow): RowFacts {
  const p = obj(r.params);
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
  const resolution = up?.resolution ?? (str(set.resolution) || null);
  const seconds = up ? up.sourceSeconds : typeof set.duration === "number" && set.duration > 0 ? set.duration : null;
  return {
    wan,
    video,
    url,
    resolution,
    seconds,
    ratio: str(set.ratio) || null,
    silent: set.audio === false,
    character: str(ch0.name) || cr?.characterName || null,
    face: faceUrl || null,
    target: str(ch0.target) || null,
    clipName: clipName || null,
    elapsed: elapsed != null && elapsed > 0 ? elapsed : null,
    inputs,
    promptText: cr ? `A carousel of ${cr.of} slide${cr.of === 1 ? "" : "s"} from one photo · ${planSummary(cr.plan)}` : str(p.prompt) || r.prompt || null,
  };
}

/** "Aria in IMG_3649 · 480p · 10 s" (the lightbox title); image rows: "image · 1288 × 1712" */
function rowTitle(r: GenRow, f: RowFacts = rowFacts(r)): string {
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
    return usd !== null ? { short: fmtUsdFlat(usd), long: `≈ ${fmtUsdFlat(usd)} on your Atlas key` } : null;
  }
  if (isWanRow(r)) {
    const usd = wanAtlasUsd(r);
    return { short: fmtUsdFlat(usd), long: `${fmtUsdFlat(usd)} on your Atlas key` };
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

function matchesGenFilter(r: GenRow, f: GenFilter): boolean {
  if (f === "failed") return r.status === "failed";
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

/** "9 videos · $5.49 on your Atlas key" — Atlas for Wan rows, the app's $ for the rest */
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
  if (atlas > 0) money.push(`${fmtUsdFlat(atlas)} on your Atlas key`);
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
function InputPic({ url, video, flow }: { url: string; video: boolean; flow?: boolean }) {
  return video ? (
    <VideoStill src={url} thumbWidth={200} hoverPlay={false} className={flow ? "flow" : undefined} />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={thumbUrl(url, 200)} onError={thumbFallback} alt="" loading="lazy" />
  );
}

// ── the tile ──

/** One row as the generation card (GenCard): the media once done (▶ length top-right, the cost
 *  bottom-left), the tint while it works, the red tile when it failed. A ×n swap row (pageBatchCount):
 *  the joined group (see the header) — `pieces` its cut in the day's row flow; `k` in the callbacks is
 *  the picture clicked (0 for a single tile). */
function HistTile({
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
  const done = r.status === "completed" && !!f.url;
  const j = rowJob(r);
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
      {k === 0 && money && <span className="st-badge num cost">{money.short}</span>}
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

/** A carousel in History (see the header): its slides as the joined group, the cost badge and the pick disc on
 *  slide 1, the "cur" / "pk" ring round the whole group; a click on any slide is the group's (k = the slide). */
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
        const urls = isSwapRow(r) ? gradedSwapImages(r.image_urls, r.params) : [r.image_urls![0]];
        return urls.map((raw, k) => ({ r, raw, row, part: urls.length > 1 ? `-${k + 1}` : "" }));
      });
      await parallel(files, 4, async ({ r, raw, row, part }, idx) => {
        try {
          // unique param forces an edge MISS so the copy carries CORS headers
          const u = `${raw}${raw.includes("?") ? "&" : "?"}cors=${Date.now()}-${idx}`;
          const res = await fetch(u, { cache: "reload", mode: "cors" });
          if (!res.ok) throw new Error(String(res.status));
          const ext = raw.match(/\.(png|jpe?g|webp|gif|mp4|webm|mov)(\?|$)/i)?.[1]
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
          return sw
            ? { id: r.id, url: stage.urlOf(sw.frame, sw.pick), thumb: sw.frame.results[0], video: false }
            : { id: r.id, url: r.image_urls?.[0], video: isVideoRow(r) };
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
          return sw ? stage.media(sw.frame, sw.pick) : null;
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
          if (r && canReuse(r)) router.push(`/?reuse=${it.id}`);
        }}
        renderRail={(it) => {
          const cg = carouselAt(it.id);
          if (cg) {
            const c = carouselOf(cg.group.lead);
            return <CarouselRail frame={cg.frame} pick={cg.pick} onPick={cstage.setPick} who={{ name: c?.characterName ?? "", face: "" }} faceUrl="" />;
          }
          const sw = swapAt(it.id);
          if (sw) {
            const who = subjectOf(sw.job);
            return <SwapRail job={sw.job} pick={sw.pick} lut={stage.lut} name={who.name} face={who.face} />;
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
              onClick={() => router.push(`/?reuse=${it.id}`)}
              title={sw ? "load this image’s exact inputs into Studio › Image · R" : "load this video’s exact inputs into the Studio · R"}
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

function LightboxRail({ row }: { row: GenRow }) {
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
  if (money) meta.push(["cost", f.wan || up ? `${money.short} · Atlas key` : money.long]);
  if (f.wan || up) meta.push(["key", keyRefText(rowAtlasKey(row, keys))]);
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
              <InputPic url={i.url} video={i.video} flow />
            </InputLink>
          ))}
        </div>
      )}
      {!f.wan && f.promptText && <p className="rs-lb-prompt">{f.promptText}</p>}
      <div className="st-lbr-meta">
        {meta.map(([k, v]) => (
          <div key={k}>
            <span>{k}</span>
            <b>{v}</b>
          </div>
        ))}
      </div>
      {/* R13: the prompt that shipped (the hand edit when there was one), full text + Copy */}
      {f.wan && <ShippedPrompt params={p} />}
    </>
  );
}

// ── the side panel ──

export function GenRail({
  row,
  onOpen,
}: {
  row: GenRow | null;
  /** open the lightbox on this row */
  onOpen: (id: string) => void;
}) {
  const router = useRouter();
  const { meta: keys } = useKeyMeta();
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
  const p = obj(row.params);
  const failed = row.status === "failed";
  const done = row.status === "completed";
  const up = upscaleOf(row);
  const cr = carouselOf(row);
  const specs = cr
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
          {done && f.url && <InputPic url={f.url} video={f.video} />}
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
        </div>
      </div>
      {failed && row.error && <div className="st-hsel-err">{row.error}</div>}
      <span className="st-h">Exact inputs</span>
      {f.inputs.length > 0 ? (
        <div className="st-hin">
          {f.inputs.map((i) => (
            <InputLink key={`${i.token}-${i.url}`} url={i.url} token={i.token} what={i.what ?? i.label} className="i">
              <span className="pic">
                <InputPic url={i.url} video={i.video} flow />
              </span>
              <span className="tok">{i.token}</span>
            </InputLink>
          ))}
        </div>
      ) : (
        <span className="st-hsel-dim">
          {cr ? "The photo isn't stored for this carousel." : f.wan ? "This video predates input storage." : "No input pictures — the prompt and settings are the inputs."}
        </span>
      )}
      <div className="st-hprompt">{up ? "An upscale has no prompt." : f.promptText || "(no prompt)"}</div>
      <div className="st-hsel-acts">
        <button
          type="button"
          className="st-btn primary"
          disabled={!canReuse(row)}
          onClick={() => router.push(`/?reuse=${row.id}`)}
          title={canReuse(row) ? "load this generation’s exact inputs into the Studio" : REMOVED_TITLE}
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
