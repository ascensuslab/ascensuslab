"use client";

// The "Filters" button, its popover and its sections (FL1, 2026-12-14) — Saved's, in the
// Feed filter's look (feed/FeedFilter.tsx): one button with the count of the filters that are on, a popover on the
// app's popup glass under it (ui/AnchoredPop: a click outside and Esc close it), each section a title and its choices.
//   FiltersButton    the button + the popover (its sections = children), "Clear all" at its top while a filter is on
//   ChipFilter       one of a few choices; a press on the lit one takes it off (`any` = a first chip for "no filter")
//   DateFilter       ChipFilter over lib/filters/dateWindow (Any time · Today · Last 7 days · Last 30 days)
//   PersonFilter     whose ("Saved by" | "Made by"), then one of the people (lib/filters/people) in an InlinePick
//   InlinePick       one of many behind a row that unfolds in place (never a popup in the popup); a long list scrolls
//   NothingMatches   the empty result with its way out (the Library's too)
// The phone's sheet holds the same sections inside <div className="flt ph"> (bigger targets). The page's styles:
// "@/components/ui/filters/filters.css" (imported by the page, as dragGhost.css).

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import AnchoredPop from "@/components/ui/AnchoredPop";
import { VT_ICON } from "@/components/shell/ViewTools";
import { ANY_TIME, DATE_WINDOWS, type DateWindow } from "@/lib/filters/dateWindow";
import { thumbFallback, thumbUrl } from "@/lib/thumb";

export const FILTERS_COPY = {
  filters: "Filters",
  tip: (n: number) => (n ? `Filters · ${n} on` : "Filters"),
  clearAll: "Clear all",
  clear: "Clear filters",
  nothing: "Nothing matches",
  person: "Person",
  everyone: "Everyone",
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

export function FiltersButton({ count, onClear, children }: { count: number; onClear: () => void; children: ReactNode }) {
  const ref = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const back = useCallback(() => ref.current?.focus({ preventScroll: true }), []);
  return (
    <>
      <button ref={ref} type="button" className={`flt-btn${count ? " on" : ""}`} aria-label={FILTERS_COPY.tip(count)} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)} data-control="filters">
        <Svg d={VT_ICON.filter} size={14} sw={1.9} />
        <span>{FILTERS_COPY.filters}</span>
        {count > 0 && <span className="n">{count}</span>}
      </button>
      <AnchoredPop anchor={ref} open={open} onClose={close} role="dialog" label={FILTERS_COPY.filters} className="flt-pop" fit={TALLEST}>
        <Panel count={count} onClear={onClear} back={back}>
          {children}
        </Panel>
      </AnchoredPop>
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

/** a row's picture: hers, a person's initial (`round`), or an empty place ("Any character") */
export type FilterRow = { key: string; label: string; avatar?: string | null };
function Face({ row, round }: { row: FilterRow; round?: boolean }) {
  // eslint-disable-next-line @next/next/no-img-element
  if (row.avatar) return <img src={thumbUrl(row.avatar, 64)} alt="" onError={thumbFallback} />;
  return <i className={round ? "who" : undefined}>{round ? (row.label.trim()[0] ?? "").toUpperCase() : ""}</i>;
}

export function PersonFilter<S extends string>({ sides, side, onSide, people, value, onPick }: {
  /** the two meanings */
  sides: readonly ChipOpt<S>[];
  side: S;
  onSide: (s: S) => void;
  /** lib/filters/people peopleRowsOf */
  people: readonly FilterRow[];
  value: string | null;
  onPick: (id: string | null) => void;
}) {
  return (
    <FilterGroup label={FILTERS_COPY.person}>
      <div className="seg">
        {sides.map(([key, word]) => (
          <button key={key} type="button" aria-pressed={side === key} className={side === key ? "on" : undefined} onClick={() => onSide(key)} data-key={key}>
            {word}
          </button>
        ))}
      </div>
      <InlinePick any={FILTERS_COPY.everyone} rows={people} value={value} onPick={onPick} round />
    </FilterGroup>
  );
}

/** the choice (after its `label`, when it has one), unfolding its rows in place (`any` = the first row, null) */
export function InlinePick({ label, any, rows, value, onPick, round }: { label?: string; any: string; rows: readonly FilterRow[]; value: string | null; onPick: (key: string | null) => void; /** people: round pictures, their initials */ round?: boolean }) {
  const cur = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const now = rows.find((r) => r.key === value);
  return (
    <div className="flt-pick">
      <button ref={cur} type="button" className={`cur${open ? " open" : ""}`} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {label && <span className="w">{label}</span>}
        {now && <Face row={now} round={round} />}
        <span className="nm">{now?.label ?? any}</span>
        <span className="cv">
          <Svg d="M6 9l6 6 6-6" size={10} sw={2.6} />
        </span>
      </button>
      {open && (
        <div className="rows">
          {[{ key: "", label: any }, ...rows].map((r: FilterRow) => {
            const on = r.key === (now?.key ?? "");
            return (
              <button
                key={r.key}
                type="button"
                className="row"
                aria-pressed={on}
                onClick={() => {
                  onPick(r.key || null);
                  setOpen(false);
                  // the rows go: the keyboard stays on the choice
                  cur.current?.focus({ preventScroll: true });
                }}
                data-key={r.key}
              >
                {(r.key || !round) && <Face row={r} round={round} />}
                <span className="nm">{r.label}</span>
                <Tick on={on} />
              </button>
            );
          })}
        </div>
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
