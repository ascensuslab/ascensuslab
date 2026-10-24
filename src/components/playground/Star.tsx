"use client";

// The ★ (AR4, 2026-10-24 — a favourite model): a button, never inside a link — on a catalogue tile (over the picture's
// top-right corner, beside the tile's link), in the model page's breadcrumb, in the phone's pushed strip. Pressed = the
// model is one of the user's favourites (useFavourites).

import { CAT_COPY, STAR_PATH } from "@/components/playground/catalogView";

export default function Star({ on, onStar, size = 13, className = "pg-star" }: { on: boolean; onStar: () => void; size?: number; className?: string }) {
  const label = on ? CAT_COPY.starRemove : CAT_COPY.starAdd;
  return (
    <button type="button" className={`${className}${on ? " on" : ""}`} aria-pressed={on} aria-label={label} title={label} onClick={onStar}>
      <svg width={size} height={size} viewBox="0 0 24 24" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.9} strokeLinejoin="round" aria-hidden>
        <path d={STAR_PATH} />
      </svg>
    </button>
  );
}
