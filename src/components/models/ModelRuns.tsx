"use client";

// The runs grid under the form (2026-10-07, docs/MODELS.md §5 "As built — F"; CHANGES.md "Models › Runs", the look
// Models.dc.html 1a): "Runs N · this model · newest first", 9:16 tiles (118 px min; 100 on the phone), every state in
// the same box —
//   sending / queued / generating: the first input blurred (the prototype's blur) with the Studio's drifting tint over it
//     (GenTint, its colours read off that input — a video's poster; the stone tones when it cannot be read) and the
//     stage's word top-left; no spinner, no clock;
//   done: the output's still — a video through VideoStill (its poster; hover plays it muted; never the mp4 at rest),
//     a picture through thumbUrl, a sound or another file as FileGlyph — "▶ 0:05" / the aspect top-left, the cost
//     bottom-left;
//   failed: "failed · nothing charged" and the reason verbatim over the red tint (--bad: job state).
// An agent's run carries the plug + its token's name ("mac") top-right. When it started under the tile.
// The empty state: "No runs yet — the agent’s and yours will show here". Presentational.

import { useEffect, useState } from "react";
import type { Job } from "@/lib/jobs";
import GenTint from "@/components/studio/GenTint";
import { NEUTRAL_PALETTE, imagePalette } from "@/components/studio/cardTint";
import VideoStill from "@/components/ui/VideoStill";
import { FileGlyph, extOf, runOutputKindOf } from "@/components/history/GenerationsScope";
import { posterUrlOf } from "@/lib/poster";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { previewKind } from "@/components/models/FieldRow";
import {
  WORDS,
  isWorking,
  runAgent,
  runAspect,
  runCostText,
  runFirstInput,
  runLength,
  runStage,
  runWhen,
} from "@/components/models/modelsView";

/** the least a run helper reads off a row (GenerationsScope's RunRowLike) — from a Job */
export const rowLikeOf = (j: Job) => ({ id: j.dbId ?? j.id, mode: j.mode, params: j.params, image_urls: j.images ?? null });

export function PlugGlyph({ size = 10 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M9 3v5 M15 3v5 M6.5 8h11v3.5a5.5 5.5 0 0 1-11 0z M12 17v4" />
    </svg>
  );
}

/** the tint's colours, read once off the run's first input (a video's poster still); stone tones meanwhile */
function useInputPalette(url: string | null, want: boolean): readonly string[] {
  const src = !want || !url ? "" : previewKind(url) === "video" ? (posterUrlOf(url) ?? "") : previewKind(url) === "image" ? url : "";
  const [read, setRead] = useState<{ src: string; palette: string[] } | null>(null);
  useEffect(() => {
    if (!src) return;
    let alive = true;
    void imagePalette(src).then((p) => {
      if (alive && p) setRead({ src, palette: p });
    });
    return () => {
      alive = false;
    };
  }, [src]);
  return read && read.src === src ? read.palette : NEUTRAL_PALETTE;
}

/** an input or an output in the tile's box */
function Still({ url, className, fit }: { url: string; className?: string; fit?: boolean }) {
  const kind = previewKind(url);
  if (kind === "video") return <VideoStill src={url} thumbWidth={400} hoverPlay={!className} className={className} />;
  if (kind === "audio" || kind === "file") return <FileGlyph kind={kind} label={extOf(url)} z={0} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img className={[className, fit && "fit"].filter(Boolean).join(" ") || undefined} src={thumbUrl(url, 400)} onError={thumbFallback} alt="" loading="lazy" draggable={false} />
  );
}

function noop() {}

export function RunTile({ j, now, onOpen }: { j: Job; now: number; onOpen: () => void }) {
  const stage = runStage(j);
  const work = isWorking(stage);
  const agent = runAgent(j);
  const first = runFirstInput(j);
  const out = j.images?.find((u) => typeof u === "string" && !!u) ?? null;
  const outKind = runOutputKindOf(rowLikeOf(j));
  const palette = useInputPalette(first, work);
  const aspect = runAspect(j);
  const topLeft = work
    ? stage
    : stage === "done"
      ? outKind === "video"
        ? ["▶", runLength(j)].filter(Boolean).join(" ")
        : outKind === "image"
          ? aspect
          : null
      : null;
  return (
    <button type="button" className="md-tile" onClick={onOpen} data-stage={stage} title={j.error && stage === "failed" ? j.error : undefined}>
      <span className={`md-tbox${work ? " work" : ""}`}>
        {stage === "done" && out ? (
          <Still url={out} fit={outKind === "image" && !!aspect && aspect !== "9:16"} />
        ) : first ? (
          <Still url={first} className={work ? "blur" : undefined} />
        ) : null}
        {work && <GenTint palette={palette} stage={stage === "generating" ? 3 : 2} failed={false} leaving={false} seed={j.id} onGone={noop} />}
        {topLeft && <span className={`md-chip tl${work ? "" : " num"}`}>{topLeft}</span>}
        {agent && (
          <span className="md-chip tr" title={`started by the agent · token ${agent}`}>
            <PlugGlyph />
            {agent}
          </span>
        )}
        {stage === "failed" && (
          <span className="md-fail">
            <b>{WORDS.failed}</b>
            {j.error && <span>{j.error}</span>}
          </span>
        )}
        {stage === "done" && <span className="md-chip bl num">{runCostText(j)}</span>}
      </span>
      <span className="md-when num">{runWhen(j.startedAt, now)}</span>
    </button>
  );
}

export default function ModelRuns({ runs, now, onOpen }: { runs: readonly Job[]; now: number; onOpen: (id: string) => void }) {
  return (
    <section className="md-runs" aria-label="Runs">
      <div className="md-runs-h">
        <b>Runs</b>
        <span className="n num">{runs.length}</span>
        <span className="s">{WORDS.runsSub}</span>
      </div>
      {runs.length === 0 ? (
        <div className="md-runs-none">{WORDS.noRuns}</div>
      ) : (
        <div className="md-grid">
          {runs.map((j) => (
            <RunTile key={j.id} j={j} now={now} onOpen={() => onOpen(j.id)} />
          ))}
        </div>
      )}
    </section>
  );
}
