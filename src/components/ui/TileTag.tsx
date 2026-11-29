// The small white "who · when" tag on a media tile ("Daniel · 28 Nov"): Saved's tag (trending.css .tr-sv — 16 high,
// radius 3, 10 / 700 on white .94, the date 600 grey; a long name gives way, the date stays). Saved draws it with its
// bookmark glyph (who saved it); the Feed without (who made it — FT1, 2026-11-29). The tooltip is the full words.

import type { ReactNode } from "react";

/** a tag's words: the name, the day ("28 Nov"; "" = not known) and the tooltip */
export type TileTagValue = { name: string; date: string; tip: string };

export default function TileTag({ tag, className, icon }: { tag: TileTagValue; className: string; icon?: ReactNode }) {
  return (
    <span className={className} title={tag.tip} aria-label={tag.tip}>
      {icon}
      <span className="nm">{tag.name}</span>
      {tag.date && <span className="dt">· {tag.date}</span>}
    </span>
  );
}
