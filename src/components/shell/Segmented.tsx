"use client";

// The segmented control (the phone package's README "Segmented control"; also the strip's tab switches "Feed | Trending",
// "Workflows | Models", "Thread | Reviews 8"): track 32 px (36 inside content), padding 2, radius 6, --m-sel; segments
// radius 4, padding 0 12px, 13 px (13.5 in content); on = --m-glass-3 + 0 1px 2px rgba(0,0,0,.15), 600; off =
// transparent, 500, --m-mute. The drawn 32 / 36 px keep their size; a 44 px hit area is added around them (BRIEF-COMMON
// "The phone": "the 32–36 px controls keep their drawn size with a 44 px hit area").
// Two kinds: links (a switch between routes — <nav>, aria-current on the lit one) or buttons (local state —
// role="group", aria-pressed). A segment's count (e.g. "Reviews 8") is tabular after the label.

import Link from "next/link";

export type Segment = {
  key: string;
  label: string;
  /** a number after the label ("Reviews 8"); none at 0 */
  count?: number;
  /** a link segment (a route switch) */
  href?: string;
};

export default function Segmented({ items, value, onChange, label, size = 32, fill = false }: {
  items: Segment[];
  /** the lit segment's key */
  value: string | null;
  onChange?: (key: string) => void;
  /** the control's accessible name ("Feed or Trending", "Range", "Theme") */
  label: string;
  /** 32 in a strip or a popover, 36 inside content */
  size?: 32 | 36;
  /** equal segments over the full width (in sheets and content) */
  fill?: boolean;
}) {
  const cls = `hl-segc s${size}${fill ? " fill" : ""}`;
  const body = (it: Segment) => (
    <>
      {it.label}
      {it.count ? <span className="n">{it.count}</span> : null}
    </>
  );
  if (items.every((it) => it.href)) {
    return (
      <nav className={cls} aria-label={label}>
        {items.map((it) => {
          const on = it.key === value;
          return (
            <Link key={it.key} href={it.href!} className={on ? "on" : undefined} aria-current={on ? "page" : undefined}>
              {body(it)}
            </Link>
          );
        })}
      </nav>
    );
  }
  return (
    <div className={cls} role="group" aria-label={label}>
      {items.map((it) => {
        const on = it.key === value;
        return (
          <button key={it.key} type="button" className={on ? "on" : undefined} aria-pressed={on} onClick={() => onChange?.(it.key)}>
            {body(it)}
          </button>
        );
      })}
    </div>
  );
}
