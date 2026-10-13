"use client";

// The Agency names row + picker (Hairline U5, 2026-10-12 — round 7 CHANGES §9 "Agency names row + picker" (all of
// it); docs/HAIRLINE_PLAN.md D14; the phone package CHANGES §6 "Agency names row" / "Agency sheet").
//   Desktop: the label 12 --m-mute · the chips (22 px, padding 0 3 0 8, radius 4, --m-glass-2 + the edge, 12/500, the
//   16 × 16 ×) · "none yet" (--m-faint) · the 22 × 22 + (--m-sel while open). The picker: absolute at left 92 / top 30
//   of the row, 270 wide, padding 6, gap 2, the popup glass radius 8, z 9: the 30 px search, "From the agency’s list"
//   (11/600 --m-faint), the 32 px rows (free · "added" + tick · "on {character}" at .5). The designer's open points,
//   answered by the brief: Esc and a click outside close it, the list is alphabetical with the taken names last, a
//   max height with an inner scroll, "Nothing matches" when nothing does. A free row adds the name at the end, closes
//   the picker and clears the search; × removes at once (no confirm). A chip whose name the agency no longer lists
//   carries a --m-faint dot and the tooltip "not on the agency’s list" (D14: a dropped name stays).
//   Phone: the label 13/600, chips 36 tall (14/500, the × 44 × 36), the + 36 × 36; the picker is a sheet at a fixed
//   top 240 ("Add an agency name" + Done, the 44 px search, 48 px rows with a hairline, the tick slot); a pick keeps it
//   open (the chip shows behind the scrim); Done / the scrim close it and keep the search.
// The writes are the page's (onChange → PATCH agency_names); this file is markup + the picker's local state.

import { useEffect, useRef, useState } from "react";
import Portal from "./Portal";
import { CH_COPY, agencyRows, notListed, type AgencyOwner } from "./characterModel";

const XIcon = ({ size, w }: { size: number; w: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" aria-hidden="true">
    <path d="M6 6l12 12 M18 6L6 18" />
  </svg>
);
const Tick = ({ size, w }: { size: number; w: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);
const Plus = ({ size, w }: { size: number; w: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" aria-hidden="true">
    <path d="M12 5v14 M5 12h14" />
  </svg>
);
const Mag = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="mag">
    <path d="M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13z M15.5 15.5L20 20" />
  </svg>
);

export type AgencyNamesProps = {
  /** this character */
  me: string;
  names: readonly string[];
  /** every character of the user, with its names (who carries what) */
  characters: readonly AgencyOwner[];
  /** the agency's list (null = not known: no free rows, no dots) */
  list: readonly string[] | null;
  phone?: boolean;
  /** start with the picker open (the golden renders the open state) */
  defaultOpen?: boolean;
  onAdd: (name: string) => void;
  onRemove: (name: string) => void;
};

export default function AgencyNames({ me, names, characters, list, phone = false, defaultOpen = false, onAdd, onRemove }: AgencyNamesProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [q, setQ] = useState("");
  const rowRef = useRef<HTMLDivElement>(null);

  // (the page keys this row by the character: switching character closes the picker — CHANGES §9)

  // desktop: Esc and a click outside close it (the brief's answer to the designer's open point)
  useEffect(() => {
    if (!open || phone) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    const onDown = (e: MouseEvent) => {
      if (rowRef.current && !rowRef.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("mousedown", onDown);
    };
  }, [open, phone]);
  useEffect(() => {
    if (!open || !phone) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, phone]);

  // until the agency's list answers (or when it cannot), the names our characters carry stand in (brief U5: "until
  // then the names found on profiles and items") — they show added / on {character}, never a free one
  const rows = agencyRows(list ?? characters.flatMap((c) => c.agency_names ?? []), me, characters, q);
  const pick = (name: string) => {
    onAdd(name);
    setQ("");
    if (!phone) setOpen(false); // the phone keeps the sheet open (phone CHANGES §6 "Phone decisions")
  };

  const chips = names.map((n) => {
    const off = notListed(n, list);
    return (
      <span key={n} className="ag-chip" title={off ? CH_COPY.agencyNotListed : CH_COPY.agencyChipTip(n)} data-name={n}>
        {off && <span className="dot" aria-label={CH_COPY.agencyNotListed} role="img" />}
        <span className="nm">{n}</span>
        <button type="button" className="x" aria-label={CH_COPY.agencyRemove(n)} onClick={() => onRemove(n)}>
          <XIcon size={phone ? 11 : 8} w={phone ? 2.2 : 3} />
        </button>
      </span>
    );
  });

  const rowEls = rows.map((r) => (
    <button
      key={r.name}
      type="button"
      className={`ag-row ${r.state}`}
      aria-disabled={r.state !== "free" ? "true" : undefined}
      data-state={r.state}
      onClick={() => r.state === "free" && pick(r.name)}
    >
      <span className="nm">{r.name}</span>
      {r.note && <span className="note">{r.note}</span>}
      {phone ? <span className="tk">{r.state === "added" && <Tick size={15} w={2.6} />}</span> : r.state === "added" && <Tick size={11} w={3} />}
    </button>
  ));

  return (
    <div className={phone ? "ag-row-wrap phone" : "ag-row-wrap"} ref={rowRef} data-testid="agency-names">
      <span className="lbl">{CH_COPY.agencyLabel}</span>
      {chips}
      {names.length === 0 && <span className="none">{CH_COPY.agencyNone}</span>}
      <button
        type="button"
        className={open ? "ag-add on" : "ag-add"}
        title={CH_COPY.agencyAddTip}
        aria-label={CH_COPY.agencyAdd}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Plus size={phone ? 14 : 10} w={phone ? 2.2 : 2.6} />
      </button>
      {open && !phone && (
        <div className="ag-pop hl-pop" role="dialog" aria-label={CH_COPY.agencyAdd}>
          <label className="ag-search">
            <Mag size={13} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={CH_COPY.agencySearch} aria-label={CH_COPY.agencySearch} autoFocus />
          </label>
          <span className="ag-sec">{CH_COPY.agencyFrom}</span>
          <div className="ag-list">{rowEls.length ? rowEls : <span className="ag-nomatch">{CH_COPY.agencyNoMatch}</span>}</div>
        </div>
      )}
      {open && phone && (
        <Portal>
          <button type="button" className="hl-sheet-scrim" aria-label={CH_COPY.sheetScrim} onClick={() => setOpen(false)} />
          <section className="hl-sheet ag-sheet" aria-label={CH_COPY.sheetTitle}>
            <span className="grab" aria-hidden="true" />
            <div className="head">
              <span className="t">{CH_COPY.sheetTitle}</span>
              <button type="button" className="done" onClick={() => setOpen(false)}>
                {CH_COPY.sheetDone}
              </button>
            </div>
            <label className="ag-psearch">
              <Mag size={16} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={CH_COPY.agencySearch} aria-label={CH_COPY.agencySearch} />
            </label>
            <span className="ag-psec">{CH_COPY.agencyFrom}</span>
            <div className="ag-plist">{rowEls.length ? rowEls : <span className="ag-nomatch">{CH_COPY.agencyNoMatch}</span>}</div>
          </section>
        </Portal>
      )}
    </div>
  );
}
