"use client";

// The Feed's Filter and its filter popover (slice U1, 2026-10-12 — Hairline README §1 "Filter popover"; round 7 CHANGES §1
// "Popup glass" (296 wide, padding 14, --m-panel + blur 40 saturate 1.8, the edge, shadow alpha .5); FeedFilter.dc.html's
// inline values).
//   - FeedFilter: "Show" (a 30 px segmented control: track --m-sel, the active segment --m-glass-3 + 0 1px 2px
//     rgba(0,0,0,.15)) · "Character" (32 px rows: 20 px avatar, name, count, ✓; several at once) · "Status" (28 px chips
//     Finished / Running; on = --m-btn). A click outside and Esc close it (the page owns Esc). It renders beside the page,
//     never inside an element with its own backdrop blur (round 7: "A popup never sits inside an element with its own
//     backdrop blur").
// VT2 (2026-10-25 — round 11, design/handoff-view-tools-2026-10-25/CHANGES.md §3): the view tools left the header (they
// float bottom-right — src/components/shell/ViewTools.tsx); Filter moved into the Feed's own 44 px row under the header
// (FeedFilterButton: 28 high, padding 0 10px 0 8px, radius 6, the 14 px three-bar glyph + "Filter", the --m-edge-2 ring;
// open: --m-glass-3, the 1.5 px --m-ink ring, 600) and the popover opens UNDER its button — right-aligned to it, 34 px
// below its top, radius 8 (the popup glass). The Select button is gone (Daniel's change A: the hover box and the hold).
// VT3 (2026-10-26 — opus5-changes/2026-10-26-corner-filter/BRIEF.md; Daniel: "put the filter also in the bottom right like
// the + − sound and view"): the row's Filter (FeedFilterButton, .fd-fbtn) is gone — Filter is the corner control's FIRST
// button on the desktop too (ViewTools FilterTool, with its count badge, as the phone's), and the popover opens ABOVE the
// control: right-aligned to it, 8 px over its top (filterPopStyle from the control's rect; the CSS fallback is the corner's
// place, right 16 / bottom 60), its height capped to the room under the header. Same content, same closing (a click
// outside, Esc).
// The phone (below 700 px — phone CHANGES §1 "Filter sheet"; round 11 §4): Filter floats in the corner control
// (ViewTools FilterTool, with its count badge); FeedFilterSheet is the shell's Sheet ("Filter" + Done, the scrim closes it):
// Show (36 px segmented) · Character (48 px rows: avatar 28 radius 5, name 15, count 13, the tick when on, a hairline under
// each) · Status (36 px toggles, on = --m-btn) · the line "Pinch the grid to make the tiles bigger or smaller." — Rows /
// Squares moved out of the sheet into the corner control (and the sheet's − / + went: no − / + on the phone, open point 2).
// As drawn, every character and status starts ON (all = everything shown; the same state as the desktop's "none picked").
// AR5 (2026-10-24): failed rows never show in the Feed (History keeps them), so Status is Finished · Running.

import type { CSSProperties } from "react";
import Sheet from "@/components/shell/Sheet";
import Segmented from "@/components/shell/Segmented";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import type { FeedOrder, FeedShape, FeedStatus, FilterCharacter } from "@/components/feed/feedItems";

/** Every string of the tools and the popover (CHANGES §1 "Copy (strip)"; FeedFilter.dc.html / Feed.dc.html). */
export const FILTER_COPY = {
  rowsTip: "Rows · switch to squares",
  squaresTip: "Squares · switch to rows",
  smaller: "Smaller",
  bigger: "Bigger",
  filter: "Filter",
  show: "Show",
  character: "Character",
  status: "Status",
  orders: [
    ["all", "Everything"],
    ["run", "By run"],
    ["day", "By day"],
  ] as readonly (readonly [FeedOrder, string])[],
  statuses: [
    ["done", "Finished"],
    ["running", "Running"],
  ] as readonly (readonly [FeedStatus, string])[],
  check: "✓",
  // the phone (phone CHANGES §1 "Copy")
  shape: "Shape",
  shapes: [
    ["rows", "Rows"],
    ["square", "Squares"],
  ] as readonly (readonly [FeedShape, string])[],
  pinch: "Pinch the grid to make the tiles bigger or smaller.",
  // VT2: the Feed's row (round 11 §3) and Select mode's way out (Daniel's change A)
  outputs: (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "output" : "outputs"}`,
  done: "Done",
  doneTip: "Leave Select mode (esc)",
  sheetTitle: "Filter",
  closeFilter: "Close the filter",
} as const;

/** the filters that differ from the defaults (the corner Filter's badge): Show, Character, Status — one each */
export const feedFilterCount = (order: FeedOrder, picked: ReadonlySet<string>, statuses: ReadonlySet<FeedStatus>): number =>
  (order !== "all" ? 1 : 0) + (picked.size > 0 ? 1 : 0) + (statuses.size > 0 ? 1 : 0);

export type FeedFilterProps = {
  order: FeedOrder;
  characters: readonly FilterCharacter[];
  /** the picked names, lower case */
  picked: ReadonlySet<string>;
  statuses: ReadonlySet<FeedStatus>;
  onOrder: (o: FeedOrder) => void;
  onCharacter: (name: string) => void;
  onStatus: (s: FeedStatus) => void;
  onClose: () => void;
};

/** the room the popover keeps under the header (48) + its gap (8) */
const POP_TOP = 56;
/** the popover's gap over the corner control */
const POP_GAP = 8;

/** VT3: where the popover sits — ABOVE the corner control (`anchor` = the control's rect), right-aligned to it, 8 px over
 *  its top; its height capped to the room between the header and that edge (at least 160) */
export function filterPopStyle(anchor: { right: number; top: number } | null, viewportW: number, viewportH: number): CSSProperties {
  if (!anchor) return {};
  return {
    right: Math.max(8, Math.round(viewportW - anchor.right)),
    bottom: Math.round(viewportH - anchor.top + POP_GAP),
    maxHeight: Math.max(160, Math.round(anchor.top - POP_GAP - POP_TOP)),
  };
}

export default function FeedFilter({ order, characters, picked, statuses, onOrder, onCharacter, onStatus, onClose, anchor = null }: FeedFilterProps & { anchor?: { right: number; top: number } | null }) {
  const at = filterPopStyle(anchor, typeof window === "undefined" ? 1440 : window.innerWidth, typeof window === "undefined" ? 900 : window.innerHeight);
  return (
    <div className="fd-filtwrap" onClick={onClose} data-feed-filter>
      <div className="fd-filter" role="dialog" aria-label={FILTER_COPY.filter} style={at} onClick={(e) => e.stopPropagation()}>
        <div className="grp">
          <span className="lab">{FILTER_COPY.show}</span>
          <div className="seg" role="radiogroup" aria-label={FILTER_COPY.show}>
            {FILTER_COPY.orders.map(([key, label]) => (
              <button key={key} type="button" role="radio" aria-checked={order === key} className={order === key ? "on" : ""} onClick={() => onOrder(key)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        {characters.length > 0 && (
          <div className="grp chars">
            <span className="lab">{FILTER_COPY.character}</span>
            {characters.map((c) => {
              const on = picked.has(c.name.toLowerCase());
              return (
                <button key={c.name.toLowerCase()} type="button" className="ch" aria-pressed={on} onClick={() => onCharacter(c.name)}>
                  {c.avatar ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={thumbUrl(c.avatar, 64)} alt="" onError={thumbFallback} />
                  ) : (
                    <i />
                  )}
                  <span className="nm">{c.name}</span>
                  <span className="n">{c.n}</span>
                  <span className="ok">{on ? FILTER_COPY.check : ""}</span>
                </button>
              );
            })}
          </div>
        )}
        <div className="grp">
          <span className="lab">{FILTER_COPY.status}</span>
          <div className="chips">
            {FILTER_COPY.statuses.map(([key, label]) => (
              <button key={key} type="button" aria-pressed={statuses.has(key)} className={statuses.has(key) ? "on" : ""} onClick={() => onStatus(key)}>
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export type FeedFilterSheetProps = FeedFilterProps;

/** The phone's filter sheet (see the header). Display: a character / status is ON when nothing is picked (all shown) or
 *  when it is picked; a tap on one while all are on keeps only the others. */
export function FeedFilterSheet({ order, characters, picked, statuses, onOrder, onCharacter, onStatus, onClose }: FeedFilterSheetProps) {
  return (
    <Sheet title={FILTER_COPY.sheetTitle} closeLabel={FILTER_COPY.closeFilter} onClose={onClose}>
      <div className="fd-sgrp" data-feed-filter>
        <span className="lab">{FILTER_COPY.show}</span>
        <Segmented size={36} fill label={FILTER_COPY.show} value={order} onChange={(k) => onOrder(k as FeedOrder)} items={FILTER_COPY.orders.map(([key, label]) => ({ key, label }))} />
      </div>
      {characters.length > 0 && (
        <div className="fd-sgrp chars">
          <span className="lab">{FILTER_COPY.character}</span>
          {characters.map((c) => {
            const on = picked.size === 0 || picked.has(c.name.toLowerCase());
            return (
              <button key={c.name.toLowerCase()} type="button" className="fd-sch" aria-pressed={on} onClick={() => onCharacter(c.name)}>
                {c.avatar ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={thumbUrl(c.avatar, 64)} alt="" onError={thumbFallback} />
                ) : (
                  <i />
                )}
                <span className="nm">{c.name}</span>
                <span className="n">{c.n}</span>
                <span className="ok">
                  {on && (
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}
      <div className="fd-sgrp">
        <span className="lab">{FILTER_COPY.status}</span>
        <div className="fd-stoggles">
          {FILTER_COPY.statuses.map(([key, label]) => {
            const on = statuses.size === 0 || statuses.has(key);
            return (
              <button key={key} type="button" aria-pressed={on} className={on ? "on" : ""} onClick={() => onStatus(key)}>
                {label}
              </button>
            );
          })}
        </div>
      </div>
      <p className="fd-pinch" data-pinch>
        {FILTER_COPY.pinch}
      </p>
    </Sheet>
  );
}

/** The phone's tap on a character / status (see FeedFilterSheet): all on (none picked) → every other one stays picked;
 *  else a toggle; all picked again → none (everything). Pure. */
export function phoneToggle<T>(picked: ReadonlySet<T>, v: T, every: readonly T[]): Set<T> {
  const base = picked.size === 0 ? new Set(every) : new Set(picked);
  if (base.has(v)) base.delete(v);
  else base.add(v);
  return base.size === every.length ? new Set() : base;
}
