// The small white "who · when" tag on a media tile ("Daniel · 28 Nov"): Saved's tag (trending.css .tr-sv — 16 high,
// radius 3, 10 / 700 on white .94, the date 600 grey; a long name gives way, the date stays). Saved draws it with its
// bookmark glyph (who saved it); the Feed without (who made it — FT1, 2026-11-29). The tooltip is the full words.
// SV1 (2026-12-03): `onPress` makes it a button (the Feed's saved tag opens the folder picker) — the same look; a press
// never reaches the tile under it (its click, its hold / paint, Enter / Space).
// SL5 (2026-12-16): `inside` — the tag sits inside the tile's own <button> (a Trending / Saved reel tile): a pressable
// tag is then a span with role="button" (a button never nests in a button), the same keys and the same stops.

import type { KeyboardEvent, ReactNode } from "react";

/** a tag's words: the name, the day ("28 Nov"; "" = not known) and the tooltip */
export type TileTagValue = { name: string; date: string; tip: string };

const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

export default function TileTag({ tag, className, icon, onPress, inside = false }: { tag: TileTagValue; className: string; icon?: ReactNode; onPress?: (e: { currentTarget: HTMLElement }) => void; inside?: boolean }) {
  const words = (
    <>
      {icon}
      <span className="nm">{tag.name}</span>
      {tag.date && <span className="dt">· {tag.date}</span>}
    </>
  );
  if (onPress && inside)
    return (
      <span
        role="button"
        tabIndex={0}
        className={className}
        title={tag.tip}
        aria-label={tag.tip}
        onPointerDown={stop}
        onKeyDown={(e: KeyboardEvent<HTMLSpanElement>) => {
          e.stopPropagation();
          if (e.key !== "Enter" && e.key !== " ") return;
          e.preventDefault();
          onPress(e);
        }}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onPress(e);
        }}
      >
        {words}
      </span>
    );
  if (onPress)
    return (
      <button
        type="button"
        className={className}
        title={tag.tip}
        aria-label={tag.tip}
        onPointerDown={stop}
        onKeyDown={stop}
        onClick={(e) => {
          e.stopPropagation();
          onPress(e);
        }}
      >
        {words}
      </button>
    );
  return (
    <span className={className} title={tag.tip} aria-label={tag.tip}>
      {words}
    </span>
  );
}
