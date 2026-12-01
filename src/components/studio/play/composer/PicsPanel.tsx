"use client";

// A plain model's pictures in the old bar (CSW3, 2026-12-01 — the Character swap handoff, section 7, screen 08; this
// morning's composer grid of 8fbb355 stood up in it): a panel with a grid 4 across (3:4), 8 apart. Each picture: its tag
// top left (img1…, vid1… — places among the ticked ones, pictures and reels apart; Prompt (Neon) numbers 1, 2…), Remove
// top right, the use / leave-out box bottom right; drag to reorder (the tags follow live); an unticked one stays dimmed
// without a tag; one the model can never take is greyed with the reason. The last row: the dashed place ("Drop
// pictures here, or add") with the count at its right end and Clear beside it — when the last row has room, the place
// fills the rest of that row instead. A click on the place shows the right side's last source; a drag the bar takes lights it.

import { useMemo, type CSSProperties } from "react";
import type { StudioPic } from "@/lib/studio/play";
import { tagsOf } from "@/lib/studio/tags";
import { moved, useReorder } from "@/components/ui/useReorder";
import { DropHere } from "../source/useBar";
import { dragPicProps } from "@/lib/mediaDrop";
import { Icon } from "@/components/blueprints/bits";
import { fmtClock } from "@/components/feed/feedItems";
import { Media } from "../shared";

const COLS = 4;

/** a reel's small ▶ (drawn, not a character: some fonts paint ▶ as an emoji) */
export function PlayMark() {
  return (
    <svg width={6} height={7} viewBox="0 0 6 7" aria-hidden>
      <path d="M0 0l6 3.5L0 7z" fill="currentColor" />
    </svg>
  );
}

export default function PicsPanel({ pics, label, place, count, refused, seconds, ready, onTick, onRemove, onMove, onAdd, onOpen, onClear, numbering = tagsOf }: {
  pics: readonly StudioPic[];
  /** the block's name for screen readers ("Pictures", "Pictures or a reel") */
  label: string;
  /** the dashed place's words ("Drop pictures here, or add") */
  place: string;
  /** "4 of 10" (null: none shown) */
  count: string | null;
  /** a kind the model never takes: greyed, the reason in its tooltip */
  refused: (p: StudioPic) => string | null;
  /** a reel's length (its tag shows it) */
  seconds: (url: string) => number | null;
  /** CSW2: a drag the bar's place takes is on ("Drop it here") */
  ready: boolean;
  onTick: (url: string) => void;
  onRemove: (url: string) => void;
  onMove: (from: number, to: number) => void;
  /** a click on the dashed place */
  onAdd: () => void;
  onOpen?: (url: string) => void;
  onClear: (() => void) | null;
  numbering?: (pics: readonly { kind: "image" | "video"; off?: boolean }[]) => string[];
}) {
  const reorder = useReorder(onMove);
  // the tags while a tile is dragged: as if it were dropped where it hovers
  const order = useMemo(() => (reorder.dragging !== null && reorder.target !== null ? moved(pics, reorder.dragging, reorder.target) : pics), [pics, reorder.dragging, reorder.target]);
  const tags = useMemo(() => {
    const t = numbering(order);
    return new Map(order.map((p, i) => [p.url, t[i]] as const));
  }, [order, numbering]);
  const rest = pics.length % COLS;
  // the place fills the last row's room, else it is a row of its own
  const inRow = rest !== 0;
  const style = (inRow ? { gridColumn: `span ${COLS - rest}` } : undefined) as CSSProperties | undefined;
  return (
    <section className={`bp-sec st-step cp-panel src-place${ready ? " over" : ""}`} aria-label={label}>
      <DropHere on={ready} />
      <div className="cp-grid">
        {pics.map((p, i) => {
          const tag = tags.get(p.url) ?? "";
          const why = refused(p);
          const s = p.kind === "video" ? seconds(p.url) : null;
          return (
            <div
              key={p.url}
              className={`cp-cell${p.off ? " off" : ""}${why ? " no" : ""}${reorder.dragging === i ? " lift" : ""}${reorder.target === i && reorder.dragging !== i ? " target" : ""}`}
              title={why ?? `${p.label || "Picture"}${p.from ? ` · ${p.from}` : ""}${p.off ? " · left out" : ""} · drag to move it`}
              {...reorder.itemProps(i, dragPicProps(p).onDragStart)}
            >
              <button type="button" className="m" onClick={() => onOpen?.(p.url)} aria-label={`See ${p.label || tag || "it"} bigger`} tabIndex={-1}>
                <Media url={p.url} kind={p.kind} />
              </button>
              {tag || s ? (
                <span className="at">
                  {tag}
                  {s ? (
                    <span className="len">
                      <PlayMark />
                      {fmtClock(s)}
                    </span>
                  ) : null}
                </span>
              ) : null}
              <button type="button" className="rx" onClick={() => onRemove(p.url)} aria-label={`Remove ${p.label || "it"}`} title="Remove">
                {Icon.x(9)}
              </button>
              <button
                type="button"
                className={`ck${p.off ? "" : " on"}`}
                onClick={() => onTick(p.url)}
                aria-pressed={!p.off}
                aria-label={p.off ? "Left out: tick to use it" : `${tag}: used, untick to leave it out`}
                title={why ?? (p.off ? "Use it" : "Leave it out")}
              >
                {p.off ? null : Icon.check(10)}
              </button>
            </div>
          );
        })}
        <div className={`cp-last${inRow ? " in" : ""}`} style={style}>
          <button type="button" className="cp-place" onClick={onAdd} title="Trending, Saved, her photos and templates on the right: drag one in, or press + on it">
            <span className="w">
              {Icon.plus(14)} {place}
            </span>
            {count ? <span className="c">{count}</span> : null}
          </button>
          {onClear && !inRow ? (
            <button type="button" className="lnk cp-clear" onClick={onClear}>
              Clear
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
