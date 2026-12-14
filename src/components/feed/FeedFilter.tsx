"use client";

// The Feed's filter popover and the phone's filter sheet.
//   - TY1 (2026-12-03): "Type" (Images · Videos) sits under Show — chips like Status on the desktop, toggles on the phone.
//   - UF1 (2026-12-14): "Made by" under Character — who made the output, one person at a time: Saved's people dropdown
//     (ui/filters InlinePick over lib/filters/people peopleRowsOf: Everyone, then the team's people; no shared login),
//     unfolding in place; team mode only (FeedNext hands no people otherwise). Its styles: ui/filters/filters.css (the
//     page loads it), inside a `.flt` box (the phone: `.flt.ph`).
//   - FeedFilter (desktop): "Show" (a 30 px segmented control, its four options each as wide as its words: track --m-sel, the active segment --m-glass-3 + 0 1px 2px
//     rgba(0,0,0,.15)) · "Character" (32 px rows: 20 px avatar, name, count, ✓; several at once) · "Status" (28 px chips
//     Finished / Running; on = --m-btn). It opens from the corner control's Filter (ViewTools FilterTool, with its count
//     badge), ABOVE the control (filterPopStyle). A click outside and Esc close it (the page owns Esc). It renders beside
//     the page, never inside an element with its own backdrop blur.
//   - FeedFilterSheet (below 700 px): the shell's Sheet ("Filter" + Done, the scrim closes it): Show (36 px segmented) ·
//     Character (48 px rows: avatar 28 radius 5, name 15, count 13, the tick when on, a hairline under each) · Status (36 px
//     toggles, on = --m-btn) · the line "Pinch the grid to make the tiles bigger or smaller." Rows / Squares are in the
//     corner control (no − / + on the phone). Every character and status starts ON (all = everything shown; the same
//     state as the desktop's "none picked").
// Failed rows never show in the Feed (History keeps them), so Status is Finished · Running.

import type { CSSProperties } from "react";
import Sheet from "@/components/shell/Sheet";
import Segmented from "@/components/shell/Segmented";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { FILTERS_COPY, InlinePick, type FilterRow } from "@/components/ui/filters/Filters";
import type { FeedKind, FeedOrder, FeedShape, FeedStatus, FilterCharacter } from "@/components/feed/feedItems";

/** Every string of the tools and the popover. */
export const FILTER_COPY = {
  rowsTip: "Rows · switch to squares",
  squaresTip: "Squares · switch to rows",
  smaller: "Smaller",
  bigger: "Bigger",
  filter: "Filter",
  show: "Show",
  character: "Character",
  madeBy: "Made by",
  status: "Status",
  type: "Type",
  kinds: [
    ["image", "Images"],
    ["video", "Videos"],
  ] as readonly (readonly [FeedKind, string])[],
  orders: [
    ["all", "Everything"],
    ["run", "By run"],
    ["day", "By day"],
    ["original", "By original"],
  ] as readonly (readonly [FeedOrder, string])[],
  statuses: [
    ["done", "Finished"],
    ["running", "Running"],
  ] as readonly (readonly [FeedStatus, string])[],
  check: "✓",
  // the phone
  shape: "Shape",
  shapes: [
    ["rows", "Rows"],
    ["square", "Squares"],
  ] as readonly (readonly [FeedShape, string])[],
  pinch: "Pinch the grid to make the tiles bigger or smaller.",
  // the Feed's row and Select mode's way out
  outputs: (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "output" : "outputs"}`,
  done: "Done",
  doneTip: "Leave Select mode (esc)",
  sheetTitle: "Filter",
  closeFilter: "Close the filter",
} as const;

/** the filters that differ from the defaults (the corner Filter's badge): Show, Type, Character, Made by, Status — one each */
export const feedFilterCount = (
  order: FeedOrder,
  picked: ReadonlySet<string>,
  statuses: ReadonlySet<FeedStatus>,
  kinds: ReadonlySet<FeedKind> = new Set(),
  maker: string | null = null,
): number => (order !== "all" ? 1 : 0) + (kinds.size > 0 ? 1 : 0) + (picked.size > 0 ? 1 : 0) + (maker ? 1 : 0) + (statuses.size > 0 ? 1 : 0);

export type FeedFilterProps = {
  order: FeedOrder;
  characters: readonly FilterCharacter[];
  /** the picked names, lower case */
  picked: ReadonlySet<string>;
  statuses: ReadonlySet<FeedStatus>;
  kinds: ReadonlySet<FeedKind>;
  /** UF1: the Made by rows (lib/filters/people peopleRowsOf — none outside team mode = no group) and the picked person */
  people?: readonly FilterRow[];
  maker?: string | null;
  onOrder: (o: FeedOrder) => void;
  onKind: (k: FeedKind) => void;
  onCharacter: (name: string) => void;
  onMaker?: (id: string | null) => void;
  onStatus: (s: FeedStatus) => void;
  onClose: () => void;
};

const NO_PEOPLE: readonly FilterRow[] = [];
const noop = () => {};

/** UF1: Made by — Saved's people dropdown (Everyone, then one person), unfolding in place; `phone` = the sheet's size */
function MadeBy({ people, maker, onMaker, phone }: { people: readonly FilterRow[]; maker: string | null; onMaker: (id: string | null) => void; phone?: boolean }) {
  return (
    <div className={phone ? "flt ph" : "flt"}>
      <InlinePick any={FILTERS_COPY.everyone} rows={people} value={maker} onPick={onMaker} round />
    </div>
  );
}

/** the room the popover keeps under the header (48) + its gap (8) */
const POP_TOP = 56;
/** the popover's gap over the corner control */
const POP_GAP = 8;

/** where the popover sits — ABOVE the corner control (`anchor` = the control's rect), right-aligned to it, 8 px over
 *  its top; its height capped to the room between the header and that edge (at least 160) */
export function filterPopStyle(anchor: { right: number; top: number } | null, viewportW: number, viewportH: number): CSSProperties {
  if (!anchor) return {};
  return {
    right: Math.max(8, Math.round(viewportW - anchor.right)),
    bottom: Math.round(viewportH - anchor.top + POP_GAP),
    maxHeight: Math.max(160, Math.round(anchor.top - POP_GAP - POP_TOP)),
  };
}

export default function FeedFilter({
  order,
  characters,
  picked,
  statuses,
  kinds,
  people = NO_PEOPLE,
  maker = null,
  onOrder,
  onKind,
  onCharacter,
  onMaker = noop,
  onStatus,
  onClose,
  anchor = null,
}: FeedFilterProps & { anchor?: { right: number; top: number } | null }) {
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
        <div className="grp">
          <span className="lab">{FILTER_COPY.type}</span>
          <div className="chips">
            {FILTER_COPY.kinds.map(([key, label]) => (
              <button key={key} type="button" aria-pressed={kinds.has(key)} className={kinds.has(key) ? "on" : ""} onClick={() => onKind(key)}>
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
        {people.length > 0 && (
          <div className="grp" data-feed-made-by>
            <span className="lab">{FILTER_COPY.madeBy}</span>
            <MadeBy people={people} maker={maker} onMaker={onMaker} />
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
export function FeedFilterSheet({
  order,
  characters,
  picked,
  statuses,
  kinds,
  people = NO_PEOPLE,
  maker = null,
  onOrder,
  onKind,
  onCharacter,
  onMaker = noop,
  onStatus,
  onClose,
}: FeedFilterSheetProps) {
  return (
    <Sheet title={FILTER_COPY.sheetTitle} closeLabel={FILTER_COPY.closeFilter} onClose={onClose}>
      <div className="fd-sgrp" data-feed-filter>
        <span className="lab">{FILTER_COPY.show}</span>
        <Segmented size={36} fill label={FILTER_COPY.show} value={order} onChange={(k) => onOrder(k as FeedOrder)} items={FILTER_COPY.orders.map(([key, label]) => ({ key, label }))} />
      </div>
      <div className="fd-sgrp">
        <span className="lab">{FILTER_COPY.type}</span>
        <div className="fd-stoggles">
          {FILTER_COPY.kinds.map(([key, label]) => {
            const on = kinds.size === 0 || kinds.has(key);
            return (
              <button key={key} type="button" aria-pressed={on} className={on ? "on" : ""} onClick={() => onKind(key)}>
                {label}
              </button>
            );
          })}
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
      {people.length > 0 && (
        <div className="fd-sgrp" data-feed-made-by>
          <span className="lab">{FILTER_COPY.madeBy}</span>
          <MadeBy people={people} maker={maker} onMaker={onMaker} phone />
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
