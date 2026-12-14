"use client";

// The "Filters" button, its popover and its sections (FL1, 2026-12-14) — shared by Media's pages (Saved, the Library), in
// the Feed filter's look (feed/FeedFilter.tsx): one button with the count of the filters that are on, a popover on the
// app's popup glass under it (ui/AnchoredPop: a click outside and Esc close it), each section a title and its choices.
//   FiltersButton    the button + the popover (its sections = children), "Clear all" at its top while a filter is on; `phone`
//                    = the same button and sections, in the shell's bottom sheet
//   ChipFilter       one of a few choices; a press on the lit one takes it off (`any` = a first chip for "no filter")
//   DateFilter       ChipFilter over lib/filters/dateWindow (Any time · Today · Last 7 days · Last 30 days)
//   PersonFilter     the people, several at once (lib/filters/people), with a segment over them when a page has two
//                    meanings ("Saved by" | "Made by")
//   RowFilter        rows with a picture, several or one (a Model section); a long list: its search on top, its rows scroll
//   InlinePick       one of many behind a row that unfolds in place (never a popup in the popup)
//   NothingMatches   the empty result with its way out
// The phone's sheet holds the same sections inside <div className="flt ph"> (bigger targets). The page's styles:
// "@/components/ui/filters/filters.css" (imported by the page, as dragGhost.css).

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import AnchoredPop from "@/components/ui/AnchoredPop";
import Sheet from "@/components/shell/Sheet";
import { VT_ICON } from "@/components/shell/ViewTools";
import { ANY_TIME, DATE_WINDOWS, type DateWindow } from "@/lib/filters/dateWindow";
import { UNKNOWN_PERSON } from "@/lib/filters/people";
import { thumbFallback, thumbUrl } from "@/lib/thumb";

export const FILTERS_COPY = {
  filters: "Filters",
  tip: (n: number) => (n ? `Filters · ${n} on` : "Filters"),
  clearAll: "Clear all",
  clear: "Clear filters",
  nothing: "Nothing matches",
  person: "Person",
} as const;

/** the popover is at most this tall (less when the window is: it scrolls inside) */
const TALLEST = 720;

const Svg = ({ d, size, sw }: { d: string; size: number; sw: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);
const Tick = ({ on }: { on: boolean }) => <span className="ok">{on && <Svg d="M5 12.5l4.5 4.5L19 7.5" size={12} sw={2.6} />}</span>;

/** the popover's inside: takes the keyboard as it opens (Tab then walks its choices) and hands it back to the button */
function Panel({ count, onClear, back, children }: { count: number; onClear: () => void; back: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    return () => {
      if (!document.activeElement || document.activeElement === document.body) back();
    };
  }, [back]);
  return (
    <div className="flt" ref={ref} tabIndex={-1} data-filters-panel>
      <div className="flt-head">
        <span className="t">{FILTERS_COPY.filters}</span>
        {count > 0 && (
          <button
            type="button"
            className="flt-clear"
            onClick={() => {
              onClear();
              // the button goes with the last filter: the keyboard stays in the popover
              ref.current?.focus({ preventScroll: true });
            }}
            data-filters-clear
          >
            {FILTERS_COPY.clearAll}
          </button>
        )}
      </div>
      {children}
    </div>
  );
}

export function FiltersButton({ count, onClear, phone = false, children }: { count: number; onClear: () => void; phone?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const back = useCallback(() => ref.current?.focus({ preventScroll: true }), []);
  return (
    <>
      <button ref={ref} type="button" className={`flt-btn${count ? " on" : ""}${phone ? " ph" : ""}`} aria-label={FILTERS_COPY.tip(count)} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)} data-control="filters">
        <Svg d={VT_ICON.filter} size={phone ? 17 : 14} sw={1.9} />
        <span>{FILTERS_COPY.filters}</span>
        {count > 0 && <span className="n">{count}</span>}
      </button>
      {phone ? (
        open &&
        createPortal(
          <Sheet title={FILTERS_COPY.filters} onClose={close} tall>
            <div className="flt ph" data-filters-panel>
              {children}
              {count > 0 && (
                <button type="button" className="flt-clear" onClick={onClear} data-filters-clear>
                  {FILTERS_COPY.clearAll}
                </button>
              )}
            </div>
          </Sheet>,
          document.body,
        )
      ) : (
        <AnchoredPop anchor={ref} open={open} onClose={close} role="dialog" label={FILTERS_COPY.filters} className="flt-pop" fit={TALLEST}>
          <Panel count={count} onClear={onClear} back={back}>
            {children}
          </Panel>
        </AnchoredPop>
      )}
    </>
  );
}

export function FilterGroup({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  const id = useId();
  return (
    <div className="flt-grp" role="group" aria-labelledby={id} data-filter={label}>
      <span className="lab" id={id}>
        {label}
      </span>
      {hint && <span className="hint">{hint}</span>}
      {children}
    </div>
  );
}

export type ChipOpt<T extends string> = readonly [T, string];
export function ChipFilter<T extends string>({ label, hint, opts, value, onPick, any, children }: { label: string; hint?: string; opts: readonly ChipOpt<T>[]; value: T | null; onPick: (v: T | null) => void; /** the chip that stands for no filter */ any?: string; /** under the chips */ children?: ReactNode }) {
  return (
    <FilterGroup label={label} hint={hint}>
      <div className="chips">
        {any && (
          <button type="button" aria-pressed={value === null} className={value === null ? "on" : undefined} onClick={() => onPick(null)} data-key="any">
            {any}
          </button>
        )}
        {opts.map(([key, word]) => (
          <button key={key} type="button" aria-pressed={value === key} className={value === key ? "on" : undefined} onClick={() => onPick(value === key ? null : key)} data-key={key}>
            {word}
          </button>
        ))}
      </div>
      {children}
    </FilterGroup>
  );
}

export const DateFilter = ({ label, value, onPick }: { label: string; value: DateWindow | null; onPick: (v: DateWindow | null) => void }) => <ChipFilter label={label} any={ANY_TIME} opts={DATE_WINDOWS} value={value} onPick={onPick} />;

/** a row's picture: hers, a person's initial, or nothing for "Unknown" / "Any" */
export type FilterRow = { key: string; label: string; avatar?: string | null; /** with no picture: what stands for it (a model's initial) */ letter?: string };
function Face({ row, round }: { row: FilterRow; round?: boolean }) {
  // eslint-disable-next-line @next/next/no-img-element
  if (row.avatar) return <img src={thumbUrl(row.avatar, 64)} alt="" onError={thumbFallback} />;
  return <i className={round ? "who" : undefined}>{round ? (row.key === UNKNOWN_PERSON ? "?" : (row.label.trim()[0] ?? "").toUpperCase()) : row.letter}</i>;
}
function Rows({ rows, picked, onPick, round, long }: { rows: readonly FilterRow[]; picked: readonly string[]; onPick: (key: string) => void; round?: boolean; long?: boolean }) {
  return (
    <div className={long ? "rows long" : "rows"}>
      {rows.map((r) => {
        const on = picked.includes(r.key);
        return (
          <button key={r.key} type="button" className="row" aria-pressed={on} onClick={() => onPick(r.key)} data-key={r.key}>
            <Face row={r} round={round} />
            <span className="nm">{r.label}</span>
            <Tick on={on} />
          </button>
        );
      })}
    </div>
  );
}
export const RowFilter = ({ label, hint, rows, picked, onPick, top, last }: { label: string; hint?: string; rows: readonly FilterRow[]; picked: readonly string[]; onPick: (key: string) => void; /** a long list's search: the rows under it scroll */ top?: ReactNode; /** a row that stays under them ("In no model's folder") */ last?: FilterRow }) => (
  <FilterGroup label={label} hint={hint}>
    {top}
    <Rows rows={rows} picked={picked} onPick={onPick} long={!!top} />
    {last && <Rows rows={[last]} picked={picked} onPick={onPick} />}
  </FilterGroup>
);

export function PersonFilter<S extends string>({ label = FILTERS_COPY.person, sides, side, onSide, people, picked, onToggle }: {
  /** the section's title where the page has one meaning ("Added by") */
  label?: string;
  /** the meanings to pick from; none or one = no segment */
  sides?: readonly ChipOpt<S>[];
  side?: S;
  onSide?: (s: S) => void;
  /** lib/filters/people peopleRowsOf */
  people: readonly FilterRow[];
  picked: readonly string[];
  onToggle: (key: string) => void;
}) {
  return (
    <FilterGroup label={label}>
      {sides && sides.length > 1 && (
        <div className="seg">
          {sides.map(([key, word]) => (
            <button key={key} type="button" aria-pressed={side === key} className={side === key ? "on" : undefined} onClick={() => onSide?.(key)} data-key={key}>
              {word}
            </button>
          ))}
        </div>
      )}
      <Rows rows={people} picked={picked} onPick={onToggle} round />
    </FilterGroup>
  );
}

/** `label` + the choice, unfolding its rows in place (`any` = the first row, null) */
export function InlinePick({ label, any, rows, value, onPick }: { label: string; any: string; rows: readonly FilterRow[]; value: string | null; onPick: (key: string | null) => void }) {
  const [open, setOpen] = useState(false);
  const now = rows.find((r) => r.key === value);
  return (
    <div className="flt-pick" data-pick={label}>
      <button type="button" className={`cur${open ? " open" : ""}`} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="w">{label}</span>
        {now && <Face row={now} />}
        <span className="nm">{now?.label ?? any}</span>
        <span className="cv">
          <Svg d="M6 9l6 6 6-6" size={10} sw={2.6} />
        </span>
      </button>
      {open && (
        <Rows
          rows={[{ key: "", label: any }, ...rows]}
          picked={[now?.key ?? ""]}
          onPick={(k) => {
            onPick(k || null);
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}

/** `text` = other words for it (the page is still reading what a filter asks) */
export function NothingMatches({ onClear, text }: { onClear: () => void; text?: string }) {
  return (
    <div className="flt-none" data-filters-none>
      <span>{text ?? FILTERS_COPY.nothing}</span>
      <button type="button" onClick={onClear}>
        {FILTERS_COPY.clear}
      </button>
    </div>
  );
}
