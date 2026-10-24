"use client";

// The Feed's view tools and its filter popover (slice U1, 2026-10-12 — Hairline README §1 "Filter popover" +
// "App shell: top strip › View tools"; round 7 CHANGES §1 "Popup glass" (the Feed filter's row: top 54 / right 12,
// 296 wide, padding 14, radius 6, --m-panel + blur 40 saturate 1.8, the edge, shadow alpha .5) + "Copy (strip)" (the
// tools' tooltips); FeedFilter.dc.html's inline values).
//   - FeedTools: shape toggle · Smaller · Bigger · a 1 × 16 divider · Filter (--m-sel while open) — 30 × 30, radius 6,
//     hover --m-glass-2. The page hands it to the strip through useStripTools (the shell's slot).
//   - FeedFilter: "Show" (a 30 px segmented control: track --m-sel, the active segment --m-glass-3 + 0 1px 2px
//     rgba(0,0,0,.15)) · "Character" (32 px rows: 20 px avatar, name, count, ✓; several at once) · "Status" (28 px chips
//     Finished / Running / Failed; on = --m-btn). A click outside and Esc close it (the page owns Esc). It renders
//     beside the page, never inside an element with its own backdrop blur (CLAUDE.md round 7: "A popup never sits
//     inside an element with its own backdrop blur").
// The phone (below 700 px — design/handoff-phone-2026-10-12/CHANGES.md §1 "Filter sheet" + "Phone decisions"): the strip
// carries the Filter alone (44 × 44, a 32 × 32 visual, --m-sel while open); FeedFilterSheet is the shell's Sheet
// ("Filter" + Done, the scrim closes it): Show (36 px segmented) · Shape (36 px segmented Rows · Squares — moved off the
// strip) · Character (48 px rows: avatar 28 radius 5, name 15, count 13, the tick when on, a hairline under each) ·
// Status (36 px toggles, on = --m-btn). As drawn, every character and status starts ON (all = everything shown; the
// same state as the desktop's "none picked"). The package makes the size steps a pinch on the grid — not built: the
// sheet keeps − / + beside the shape (the drawn hint line, "Pinch the grid …", is left out until pinch exists).
// AR5 (2026-10-24): failed rows never show in the Feed (Daniel: "failed generations: fine [hidden]" — History keeps them),
// so Status is Finished · Running; the tools end with Trending's `Select` (a divider before it; the phone: Filter ·
// Select / Done) — Select mode's set bar is the page's (FeedNext).

import Sheet from "@/components/shell/Sheet";
import Segmented from "@/components/shell/Segmented";
import { SelectButton } from "@/components/trending/TrendingFilter";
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
  sheetTitle: "Filter",
  closeFilter: "Close the filter",
} as const;

// the icons (Feed.dc.html IC + HairHeader.dc.html, verbatim paths)
const IC_ROWS = "M3 5h5v6H3z M10 5h11v6H10z M3 13h10v6H3z M15 13h6v6h-6z";
const IC_SQ = "M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M13 13h7v7h-7z";

export function FeedTools({ shape, filterOpen, phone = false, onShape, onSmaller, onBigger, onFilter, select = false, onSelect }: {
  shape: FeedShape;
  /** the phone (D2, cheap): the Filter alone (AR5: + Select) */
  phone?: boolean;
  filterOpen: boolean;
  onShape: () => void;
  onSmaller: () => void;
  onBigger: () => void;
  onFilter: () => void;
  /** AR5: Select mode is on; onSelect toggles it (absent = no Select tool) */
  select?: boolean;
  onSelect?: () => void;
}) {
  const sq = shape === "square";
  const tip = sq ? FILTER_COPY.squaresTip : FILTER_COPY.rowsTip;
  const filter = (
    <button
      type="button"
      className={`fd-tool${filterOpen ? " on" : ""}`}
      title={FILTER_COPY.filter}
      aria-label={FILTER_COPY.filter}
      aria-expanded={filterOpen}
      data-tool="filter"
      onClick={onFilter}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
        <path d="M4 6h16 M7 12h10 M10 18h4" />
      </svg>
    </button>
  );
  if (phone)
    return (
      <span className="fd-tools">
        <button
          type="button"
          className={`fd-ptool${filterOpen ? " on" : ""}`}
          aria-label={FILTER_COPY.filter}
          aria-expanded={filterOpen}
          data-tool="filter"
          onClick={onFilter}
        >
          <span className="v">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="M4 6h16 M7 12h10 M10 18h4" />
            </svg>
          </span>
        </button>
        {onSelect && <SelectButton phone on={select} onToggle={onSelect} />}
      </span>
    );
  return (
    <span className="fd-tools">
      <button type="button" className="fd-tool" title={tip} aria-label={tip} data-tool="shape" onClick={onShape}>
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
          <path d={sq ? IC_SQ : IC_ROWS} />
        </svg>
      </button>
      <button type="button" className="fd-tool" title={FILTER_COPY.smaller} aria-label={FILTER_COPY.smaller} data-tool="smaller" onClick={onSmaller}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M5 12h14" />
        </svg>
      </button>
      <button type="button" className="fd-tool" title={FILTER_COPY.bigger} aria-label={FILTER_COPY.bigger} data-tool="bigger" onClick={onBigger}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M12 5v14 M5 12h14" />
        </svg>
      </button>
      <span className="fd-tooldiv" aria-hidden="true" />
      {filter}
      {onSelect && (
        <>
          <span className="fd-tooldiv" aria-hidden="true" />
          <SelectButton on={select} onToggle={onSelect} />
        </>
      )}
    </span>
  );
}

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

export default function FeedFilter({ order, characters, picked, statuses, onOrder, onCharacter, onStatus, onClose }: FeedFilterProps) {
  return (
    <div className="fd-filtwrap" onClick={onClose} data-feed-filter>
      <div className="fd-filter" role="dialog" aria-label={FILTER_COPY.filter} onClick={(e) => e.stopPropagation()}>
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

export type FeedFilterSheetProps = FeedFilterProps & {
  shape: FeedShape;
  onShape: (s: FeedShape) => void;
  onSmaller: () => void;
  onBigger: () => void;
};

/** The phone's filter sheet (see the header). Display: a character / status is ON when nothing is picked (all shown) or
 *  when it is picked; a tap on one while all are on keeps only the others. */
export function FeedFilterSheet({ order, shape, characters, picked, statuses, onOrder, onShape, onSmaller, onBigger, onCharacter, onStatus, onClose }: FeedFilterSheetProps) {
  return (
    <Sheet title={FILTER_COPY.sheetTitle} closeLabel={FILTER_COPY.closeFilter} onClose={onClose}>
      <div className="fd-sgrp" data-feed-filter>
        <span className="lab">{FILTER_COPY.show}</span>
        <Segmented size={36} fill label={FILTER_COPY.show} value={order} onChange={(k) => onOrder(k as FeedOrder)} items={FILTER_COPY.orders.map(([key, label]) => ({ key, label }))} />
      </div>
      <div className="fd-sgrp">
        <span className="lab">{FILTER_COPY.shape}</span>
        <div className="fd-shaperow">
          <Segmented size={36} fill label={FILTER_COPY.shape} value={shape} onChange={(k) => onShape(k as FeedShape)} items={FILTER_COPY.shapes.map(([key, label]) => ({ key, label }))} />
          <button type="button" className="fd-step" aria-label={FILTER_COPY.smaller} title={FILTER_COPY.smaller} onClick={onSmaller}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M5 12h14" />
            </svg>
          </button>
          <button type="button" className="fd-step" aria-label={FILTER_COPY.bigger} title={FILTER_COPY.bigger} onClick={onBigger}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14 M5 12h14" />
            </svg>
          </button>
        </div>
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
