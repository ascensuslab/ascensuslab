"use client";

// The status line of a draft opened from a run (slice OS1, 2026-10-19): `Opened from run 4b6e · exactly as sent · Open the
// run` — the sliders glyph, the run id in mono, "edited since" once the prompt, a picture or a setting changed, the History
// link; the muted notes under it (a fact the row does not hold — said, never guessed). Video, Image and Carousel draw it
// inside their status block (`.sv-status`); fromRow.openedLineOf writes every word.
import Link from "next/link";
import { SlidersGlyph } from "@/components/trending/copy/DoManually";
import { STUDIO_COPY } from "@/components/studio/studioView";
import type { OpenedLine } from "@/components/studio/fromRow";

export default function OpenedStatus({ line }: { line: OpenedLine }) {
  return (
    <>
      <div className="l1" data-opened={line.exact ? "exact" : "edited"}>
        <SlidersGlyph size={11} />
        <span className="pl">
          {line.lead}
          <span className="mono">{line.run}</span>
          {line.tail}
          <Link href={line.href} className="ul ink" data-open-run>
            {STUDIO_COPY.openRun}
          </Link>
        </span>
      </div>
      {line.notes.map((n) => (
        <span key={n} className="nt" data-opened-note>
          {n}
        </span>
      ))}
    </>
  );
}
