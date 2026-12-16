"use client";

// PB1 (2026-12-16, docs/changes/2026-12-16-price-breakdown-pb1.md — the owner: "show the price breakdown of the generate
// button if u hover on it"): Generate's price, step by step, on the popup glass above the button (HoverTips' look and
// timing: a mouse after 300 ms, the keyboard at once on a :focus-visible focus; gone on leave, a press, Esc or a scroll;
// it never takes a pointer, a touch never shows it). Each line: the step and its count, the model and who bills it, its
// price; then the total — the very number on the button (lib/studio/priceLines.ts linesTotal). One component for a
// plain model and every engine's Generate: the foot wraps its button in it.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { HOVER_TIP_MS, tipLeftOf } from "@/components/ui/HoverTips";
import { PAYER_WORDS, lineMoney, linesApprox, linesTotal, linesUpTo, markOf, type PriceLine } from "@/lib/studio/priceLines";

const TIP_ID = "st-price-tip";
type At = { x: number; right: number; top: number; bottom: number };

function Card({ lines, price, at }: { lines: readonly PriceLine[]; price?: string | null; at: At }) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const h = el?.offsetHeight ?? 0;
  const w = el?.offsetWidth ?? 0;
  const above = at.top - h - 6 >= 8;
  const total = linesTotal(lines);
  const mark = markOf({ approx: linesApprox(lines), upTo: linesUpTo(lines) });
  return createPortal(
    <div
      ref={setEl}
      id={TIP_ID}
      role="tooltip"
      className="hl-pop pt-pop"
      style={{ left: tipLeftOf(at.x, at.right, w, window.innerWidth), top: above ? at.top - h - 6 : at.bottom + 6, visibility: el ? "visible" : "hidden" }}
    >
      <div className="pt-rows">
        {lines.map((l, i) => (
          <div key={`${l.name}:${l.model ?? ""}:${i}`} className="pt-r">
            <span className="n">
              {l.name}
              {(l.times ?? 1) > 1 ? <span className="x">× {l.times}</span> : null}
            </span>
            <span className="u">{l.usd === null ? "…" : `${markOf(l)}${lineMoney(l.usd)}`}</span>
            <span className="m">{[l.model, PAYER_WORDS[l.payer]].filter(Boolean).join(" · ")}</span>
          </div>
        ))}
      </div>
      <div className="pt-tot">
        <span>Total</span>
        {/* the button's own words for it when it shows one (the same rounding), else the lines' sum */}
        <b>{price ? price : total === null ? "…" : `${mark}${lineMoney(total)}`}</b>
      </div>
    </div>,
    document.body,
  );
}

/** Generate wrapped: its breakdown on hover. `lines` null, empty or not priced yet = nothing to show (the button alone);
 *  `price` = the price as the button writes it (the card's total says the same) */
export default function PriceTip({ lines, price, children }: { lines: readonly PriceLine[] | null | undefined; price?: string | null; children: ReactNode }) {
  const wrap = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [at, setAt] = useState<At | null>(null);
  // nothing priced yet (every line still reading): no card
  const on = !!lines && lines.some((l) => l.usd !== null);
  const hide = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setAt(null);
  };
  const show = () => {
    // the wrapper has no box of its own (display: contents): the button's
    const b = wrap.current?.firstElementChild?.getBoundingClientRect();
    if (!b || (!b.width && !b.height)) return;
    setAt({ x: b.left + b.width / 2, right: b.right, top: b.top, bottom: b.bottom });
  };
  useEffect(() => {
    if (!at) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && hide();
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
      window.removeEventListener("keydown", key, true);
    };
  }, [at]);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  return (
    <span
      ref={wrap}
      className="pt-wrap"
      aria-describedby={on && at ? TIP_ID : undefined}
      onPointerEnter={(e) => {
        if (!on || e.pointerType !== "mouse") return;
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(show, HOVER_TIP_MS);
      }}
      onPointerLeave={hide}
      onPointerDown={hide}
      onFocus={(e) => on && e.target instanceof Element && e.target.matches(":focus-visible") && show()}
      onBlur={hide}
    >
      {children}
      {on && at ? <Card lines={lines} price={price} at={at} /> : null}
    </span>
  );
}
