"use client";

// The run view's rows (slice U3, 2026-10-07 — CHANGES.md "Run view › .st-mrow"; the batch monitor's rows, as built in
// WanMonitor, made generic): one row per item (a batch child; a single run = one row) — the source 54×96 → the
// output 54×96 (▶ on the poster still; working = GenTint in the source's colours; failed = --bad-tint); line 1 the mono
// id "c-008" · the file name in mono --text-3 · the length · its own outfit (22 px) / "own notes"; line 2 the step
// cells; line 3 the failure verbatim in --bad; right "● done" (--ok) / "● running" / "● failed · nothing charged"
// (--bad) and the cost "$0.86 · your key"; Reuse · Retry. A click on the row (not on its controls) shows the item in
// the rail; the output opens the lightbox. Phone (2d): the rows are cards — the 44×78 pair, id · length · status,
// the cells without their model, the reason. A cell is a button (RAW, slice S4a): the item opens with that step's
// "what went in / what came out" unfolded.

import { useEffect, useState, type KeyboardEvent, type MouseEvent } from "react";
import VideoStill from "@/components/ui/VideoStill";
import GenTint from "@/components/studio/GenTint";
import { NEUTRAL_PALETTE, imagePalette, type TintStage } from "@/components/studio/cardTint";
import { StepCells } from "@/components/runs/StepCell";
import {
  cellsOf,
  fileOf,
  itemCostWord,
  itemId,
  itemReason,
  itemStatus,
  lengthOf,
  outputOf,
  ownOf,
  sourceOf,
  type Media,
  type OwnBit,
  type RunItem,
  type RunModel,
} from "@/components/runs/runModel";
import { posterUrlOf } from "@/lib/poster";
import { thumbFallback, thumbUrl } from "@/lib/thumb";

/** a click / key on one of the row's own controls keeps its job and never selects the row (WanMonitor's rule) */
const onControl = (ev: MouseEvent | KeyboardEvent): boolean => {
  const hit = (ev.target as Element).closest("button, a, input, [data-row-stop]");
  return hit != null && hit !== ev.currentTarget;
};

/** a source / output picture: the poster still of a video, the image itself */
export function MediaThumb({ m, hover, playing }: { m: Media; hover?: boolean; playing?: boolean }) {
  if (m.video) return <VideoStill src={m.url} poster={m.poster} thumbWidth={200} hoverPlay={!!hover} playing={playing} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={thumbUrl(m.url, 200)} onError={thumbFallback} alt="" loading="lazy" className="st-rv-img" />;
}

/** what the working tint shows: the LLM reading (0), the paid job (3), waiting (2) */
function stageOf(it: RunItem): TintStage {
  const run = it.steps.find((s) => s.status === "running");
  if (!run) return 2;
  return run.kind === "llm" ? 0 : 3;
}

/** the working output: GenTint in the source's own colours (its poster still), neutral until they are read */
export function WorkingTint({ it, src }: { it: RunItem; src: Media | null }) {
  const [palette, setPalette] = useState<readonly string[]>(NEUTRAL_PALETTE);
  const still = src ? (src.video ? posterUrlOf(src.url) : src.url) : null;
  useEffect(() => {
    if (!still) return;
    let on = true;
    void imagePalette(still).then((p) => on && p && setPalette(p));
    return () => {
      on = false;
    };
  }, [still]);
  return <GenTint palette={palette} stage={stageOf(it)} failed={false} leaving={false} seed={it.runId} onGone={() => {}} />;
}

export type RowCtx = {
  m: RunModel;
  names: Readonly<Record<string, string>>;
  now: number;
  noun: string;
  srcKey: string | null;
  /** the item's own outfit picture (its job's), by item index */
  ownOutfit: (it: RunItem) => string | null;
  selected: number | null;
  onSelect: (index: number) => void;
  onOpen: (index: number) => void;
  onReuse: (it: RunItem) => void;
  onRetry: (it: RunItem) => void;
  /** a step cell: the item opens on that step (null = the item only) */
  onStep?: (index: number, key: string | null) => void;
};

function OwnBits({ bits, outfit }: { bits: OwnBit[]; outfit: string | null }) {
  return (
    <>
      {bits.map((b) =>
        b.outfit && outfit ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={b.key} src={thumbUrl(outfit, 64)} onError={thumbFallback} alt="" title="its own outfit" className="own-pic" />
        ) : (
          <span key={b.key} className="own" title={b.text ?? undefined}>
            own {b.label}
          </span>
        ),
      )}
    </>
  );
}

function Row({ it, x }: { it: RunItem; x: RowCtx }) {
  const [hot, setHot] = useState(false);
  const src = sourceOf(x.m.def, it.values, it.own);
  const out = it.status === "done" ? outputOf(x.m.def, it) : null;
  const st = itemStatus(it);
  const cost = itemCostWord(it, x.m.def);
  const reason = itemReason(it);
  const len = lengthOf(it);
  const working = it.status === "running" || it.status === "queued" || it.status === "paused";
  const failed = it.status === "failed";
  const bits = ownOf(x.m.def, it, x.m.inputs, x.srcKey);
  const sel = x.selected === it.index;
  const id = itemId(it.index, x.noun);
  return (
    <div
      className={`st-mrow st-rv-row${failed ? " bad" : ""}${sel ? " on" : ""}`}
      role="button"
      tabIndex={0}
      aria-pressed={sel}
      aria-label={`${id} · ${st.word} — ${sel ? "back to the run" : "show this item"}`}
      data-item={it.index}
      onClick={(ev) => {
        if (!onControl(ev)) x.onSelect(it.index);
      }}
      onKeyDown={(ev) => {
        if (ev.key === "Enter" && !onControl(ev)) {
          ev.preventDefault();
          x.onSelect(it.index);
        }
      }}
    >
      <div className="src" title={src ? fileOf(src.url) : undefined}>
        {src && <MediaThumb m={src} />}
      </div>
      <svg className="arr" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
        <path d="M4 12h15M14 7l5 5-5 5" />
      </svg>
      <div
        className={`out${out ? " done" : ""}${working ? " run" : ""}`}
        role={out ? "button" : undefined}
        tabIndex={out ? 0 : undefined}
        data-row-stop={out ? "" : undefined}
        title={out ? "Open · ← → · esc" : undefined}
        onClick={() => out && x.onOpen(it.index)}
        onKeyDown={(ev) => {
          if (out && (ev.key === "Enter" || ev.key === " ")) {
            ev.preventDefault();
            x.onOpen(it.index);
          }
        }}
        onMouseEnter={() => setHot(true)}
        onMouseLeave={() => setHot(false)}
      >
        {out ? (
          <>
            <MediaThumb m={out} hover playing={hot} />
            {out.video && <span className="play">▶</span>}
          </>
        ) : failed ? (
          <span className="wash" />
        ) : working ? (
          <WorkingTint it={it} src={src} />
        ) : null}
      </div>
      <div className="meta">
        <div className="l1">
          <span className="id num">{id}</span>
          {src && <span className="fn num">{fileOf(src.url)}</span>}
          {len && <span className="ln num">{len}</span>}
          <OwnBits bits={bits} outfit={x.ownOutfit(it)} />
        </div>
        <StepCells cells={cellsOf(it.steps, x.m.def, { now: x.now, names: x.names, status: it.status })} onPick={x.onStep ? (key) => x.onStep!(it.index, key) : undefined} />
        {reason && (
          <span className="why" title={reason}>
            {reason}
          </span>
        )}
      </div>
      <div className="right">
        <span className={`st ${st.tone}`}>● {st.word}</span>
        {cost && <span className="cost num">{cost}</span>}
      </div>
      <div className="acts">
        <button type="button" className="st-link" title="This item’s inputs in the Run sheet" onClick={() => x.onReuse(it)}>
          Reuse
        </button>
        {failed && (
          <button type="button" className="st-link on" title="Runs this item again — the Run sheet opens with its inputs" onClick={() => x.onRetry(it)}>
            Retry
          </button>
        )}
      </div>
    </div>
  );
}

function Card({ it, x }: { it: RunItem; x: RowCtx }) {
  const src = sourceOf(x.m.def, it.values, it.own);
  const out = it.status === "done" ? outputOf(x.m.def, it) : null;
  const st = itemStatus(it);
  const reason = itemReason(it);
  const len = lengthOf(it);
  const working = it.status === "running" || it.status === "queued" || it.status === "paused";
  return (
    <div
      className={`st-rv-pcard${it.status === "failed" ? " bad" : ""}`}
      role="button"
      tabIndex={0}
      onClick={(ev) => {
        if (!onControl(ev)) x.onSelect(it.index);
      }}
    >
      <div className="pair">
        <span className="t">{src && <MediaThumb m={src} />}</span>
        <span className={`t${working ? " run" : ""}`}>
          {out ? <MediaThumb m={out} /> : it.status === "failed" ? <span className="wash" /> : working ? <WorkingTint it={it} src={src} /> : null}
        </span>
      </div>
      <div className="meta">
        <div className="l1">
          <span className="id num">{itemId(it.index, x.noun)}</span>
          {len && <span className="ln num">{len}</span>}
          <span className="st-spacer" />
          <span className={`st ${st.tone}`}>● {st.short}</span>
        </div>
        <StepCells short cells={cellsOf(it.steps, x.m.def, { now: x.now, names: x.names, status: it.status })} onPick={x.onStep ? (key) => x.onStep!(it.index, key) : undefined} />
        {reason && <span className="why">{reason}</span>}
      </div>
    </div>
  );
}

export default function RunRows({ x, phone }: { x: RowCtx; phone: boolean }) {
  if (phone) {
    return (
      <div className="st-rv-pcards">
        {x.m.items.map((it) => (
          <Card key={it.runId} it={it} x={x} />
        ))}
      </div>
    );
  }
  return (
    <div className="st-mrows st-rv-rows">
      {x.m.items.map((it) => (
        <Row key={it.runId} it={it} x={x} />
      ))}
      {x.m.items.length === 0 && <div className="st-mempty">No items yet.</div>}
    </div>
  );
}
