"use client";

// MK1 (2026-12-21) — her Market row, under Agency names: the label · her market as a chip (her flag + the country, a
// press opens the list) or "none yet" + the 22 × 22 +. The list (the Agency names picker's glass and rows): every market
// with its flag, a tick on hers, then "No market" when she has one. One pick saves it and closes the list.
//   Desktop: the list hangs under the row (Esc and a click outside close it). Phone: the Agency names sheet (Done / the
//   scrim close it), rows 48 px.
// The write is the page's (onPick → PATCH settings.market); this file is markup + the list's open state.

import { useEffect, useRef, useState } from "react";
import Flag from "@/components/ui/Flag";
import { MARKETS, MARKET_COPY, marketName, type MarketKey } from "@/lib/markets";
import Portal from "./Portal";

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
const Chevron = () => (
  <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M7 10l5 5 5-5" />
  </svg>
);

export default function MarketRow({ market, phone = false, onPick }: { market: MarketKey | null; phone?: boolean; onPick: (next: MarketKey | null) => void }) {
  const [open, setOpen] = useState(false);
  const rowRef = useRef<HTMLDivElement>(null);

  // desktop: Esc and a click outside close the list; the phone's sheet closes on Esc too
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    const onDown = (e: MouseEvent) => {
      if (!phone && rowRef.current && !rowRef.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("mousedown", onDown);
    };
  }, [open, phone]);

  const pick = (next: MarketKey | null) => {
    setOpen(false);
    if (next !== market) onPick(next);
  };

  const rows = (
    <>
      {MARKETS.map((m) => (
        <button key={m.key} type="button" className="ag-row free mk-opt" data-market={m.key} aria-pressed={m.key === market} onClick={() => pick(m.key)}>
          <Flag market={m.key} size={phone ? 14 : 11} />
          <span className="nm">{m.name}</span>
          {m.key === market && (phone ? <span className="tk"><Tick size={15} w={2.6} /></span> : <Tick size={11} w={3} />)}
        </button>
      ))}
      {market && (
        <button type="button" className="ag-row free mk-opt mk-clear" data-market="" onClick={() => pick(null)}>
          <span className="nm">{MARKET_COPY.clear}</span>
        </button>
      )}
    </>
  );

  return (
    <div className={phone ? "ag-row-wrap mk-row phone" : "ag-row-wrap mk-row"} ref={rowRef} data-testid="market">
      <span className="lbl">{MARKET_COPY.label}</span>
      {market ? (
        <button type="button" className={open ? "ag-chip mk-chip on" : "ag-chip mk-chip"} title={MARKET_COPY.pick} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <Flag market={market} size={phone ? 14 : 11} />
          <span className="nm">{marketName(market)}</span>
          <Chevron />
        </button>
      ) : (
        <>
          <span className="none">{MARKET_COPY.none}</span>
          <button type="button" className={open ? "ag-add on" : "ag-add"} title={MARKET_COPY.pick} aria-label={MARKET_COPY.pick} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            <Plus size={phone ? 14 : 10} w={phone ? 2.2 : 2.6} />
          </button>
        </>
      )}
      {open && !phone && (
        <div className="ag-pop mk-pop hl-pop" role="dialog" aria-label={MARKET_COPY.pick}>
          <div className="ag-list">{rows}</div>
        </div>
      )}
      {open && phone && (
        <Portal>
          <button type="button" className="hl-sheet-scrim" aria-label="Close" onClick={() => setOpen(false)} />
          <section className="hl-sheet ag-sheet" aria-label={MARKET_COPY.pick}>
            <span className="grab" aria-hidden="true" />
            <div className="head">
              <span className="t">{MARKET_COPY.pick}</span>
              <button type="button" className="done" onClick={() => setOpen(false)}>
                Done
              </button>
            </div>
            <div className="ag-plist">{rows}</div>
          </section>
        </Portal>
      )}
    </div>
  );
}
