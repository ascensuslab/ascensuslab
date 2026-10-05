"use client";

// The slide plan (design/handoff-image 4/CAROUSEL.md "Middle" · "Phone"): the four pose styles as tiles — a
// checkbox and the name, the one-line meaning, a −/+ stepper (poses per style, 1–6; `now` stops at 2 and
// says "max 2"). SHARED: Studio's Carousel bar (variant "bar" — "Slide plan · styles · poses per style", 4
// equal tiles, 8 px apart, 28 px stepper buttons) and its phone sheet (variant "phone" — 60 px rows, 44 px
// steppers), and Bulk › Carousels (Slice C imports it — keep the props stable).
// The plan is the contract's CarouselPlan (src/lib/carousel/types.ts): the chosen styles in the canonical
// order (now, big, moment, pro), `perStyle` (the default) and, since Slice D (2026-10-05), `counts` — one
// number per style, as the designer drew it. A tile shows countFor(plan, style) and its − / + move THAT
// style's count only (`counts[style]`; an entry equal to the default is dropped, so an untouched plan keeps
// the old `{ styles, perStyle }` shape). A style switched off keeps its count for when it comes back.
// An off tile: transparent, a dashed line-strong border, text-3, its stepper at 30 % and inert ("–").
// The plan may hold no style at all (the bar then says "Pick at least one style").
// Its styles are carousel.css's, loaded once by src/app/(app)/layout.tsx (no CSS import here: the goldens import it).

import type { CSSProperties } from "react";
import {
  CAROUSEL_STYLES,
  NOW_MAX,
  PER_STYLE,
  countFor,
  withCount,
  type CarouselPlan,
  type CarouselStyle,
} from "@/lib/carousel/types";

/** The designer's one line per style (CAROUSEL.md "Copy (exact)"). */
export const STYLE_MEANING: Record<CarouselStyle, string> = {
  now: "A small change: a hand moves, a slight head tilt.",
  big: "A clearly visible pose change: arms, head, body angle.",
  moment: "What she does a few seconds later: laughs, fixes her hair.",
  pro: "The next pose a confident model would strike.",
};

/** `styles` in the canonical order, each once. */
const ordered = (styles: readonly CarouselStyle[]): CarouselStyle[] => CAROUSEL_STYLES.filter((s) => styles.includes(s));
/** a style's count in a plan: its own count, else perStyle (`now` capped at 2) — types.ts's countFor */
export const countOf = countFor;
const maxOf = (style: CarouselStyle): number => (style === "now" ? NOW_MAX : PER_STYLE.max);

export default function SlidePlan({
  plan,
  onChange,
  disabled = false,
  variant,
}: {
  plan: CarouselPlan;
  onChange: (next: CarouselPlan) => void;
  /** every control inert (a run in flight, a Bulk batch queued) */
  disabled?: boolean;
  variant: "bar" | "phone";
}) {
  const toggle = (style: CarouselStyle) => {
    const on = plan.styles.includes(style);
    onChange({ ...plan, styles: ordered(on ? plan.styles.filter((s) => s !== style) : [...plan.styles, style]) });
  };
  const step = (style: CarouselStyle, d: number) => onChange(withCount({ ...plan, styles: ordered(plan.styles) }, style, countFor(plan, style) + d));
  const phone = variant === "phone";
  return (
    <div className={`cr-plan ${variant}`} role="group" aria-label="Slide plan · styles · poses per style">
      {phone ? (
        <span className="cr-plan-cap">Slide plan</span>
      ) : (
        <div className="cr-plan-head">
          <span className="st-h">Slide plan</span>
          <span className="s">styles · poses per style</span>
        </div>
      )}
      <div className="cr-plan-tiles">
        {CAROUSEL_STYLES.map((style) => {
          const on = plan.styles.includes(style);
          const n = countOf(plan, style);
          const max = maxOf(style);
          const canDec = on && !disabled && n > PER_STYLE.min;
          // `now`'s + is spent at 2 (the reading has two small changes); the others go to 6
          const canInc = on && !disabled && n < max;
          return (
            <div key={style} className={`cr-tile${on ? " on" : " off"}`} data-style={style}>
              <button
                type="button"
                role="checkbox"
                aria-checked={on}
                className="cr-tile-hd"
                disabled={disabled}
                title={on ? `Leave ${style} out` : `Add ${style} slides`}
                onClick={() => toggle(style)}
              >
                <i className="box" aria-hidden>
                  {on ? <Tick /> : null}
                </i>
                <b>{style}</b>
                {phone && <span className="mean">{STYLE_MEANING[style]}</span>}
              </button>
              {!phone && <span className="mean">{STYLE_MEANING[style]}</span>}
              <div className="cr-step" style={{ "--op": on ? 1 : 0.3 } as CSSProperties}>
                <button
                  type="button"
                  className="b"
                  disabled={!canDec}
                  aria-label={`Fewer ${style} poses`}
                  title={`Fewer ${style} poses`}
                  onClick={() => step(style, -1)}
                >
                  −
                </button>
                <span className="num" aria-label={`${style}: ${on ? n : 0} slides`}>
                  {on ? n : "–"}
                </span>
                <button
                  type="button"
                  className="b"
                  disabled={!canInc}
                  aria-label={`More ${style} poses`}
                  title={style === "now" && n >= NOW_MAX ? "now has two small changes · max 2" : `More ${style} poses (up to ${max})`}
                  onClick={() => step(style, 1)}
                >
                  +
                </button>
                {style === "now" && !phone && <span className="cap">max 2</span>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Tick() {
  return (
    <svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M2.5 6.3 5 8.6 9.6 3.6" />
    </svg>
  );
}
