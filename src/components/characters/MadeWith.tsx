"use client";

// Made with {name} (Hairline U5, 2026-10-12 — README §6 "Made with {name}: the same grid as the Feed (rows / squares
// toggle and − / + in the top strip; row heights [110, 140, 180, 230, 290]), plus Open in the Feed"; Characters.dc.html
// RH / SQN; the phone package CHANGES §6 "Made with heading" / "Made with tile" + "Phone decisions": a fixed 3-across
// 9:16 grid, no toggle).
// The Feed's own parts (slice U1): its model (feedItemsOf over the character's rows — rowToJob — so ids, ratios,
// states and names are the Feed's), its tile (FeedTile: VideoStill, the length, running / failed), its Lightbox
// (walking the finished outputs in this grid's order; the phone one below 700 px). The heights are this screen's
// (CH_ROW_H) — FeedGrid's are the Feed's — so the rows are laid out here with the same flex rule.

import { useMemo, useState } from "react";
import Link from "next/link";
import { FeedTile } from "@/components/feed/FeedGrid";
import { useFeedRuns } from "@/components/feed/FeedNext";
import { ROW_FILLER, feedItemsOf, lightboxItemsOf, type FeedShape } from "@/components/feed/feedItems";
import Lightbox from "@/components/lightbox/Lightbox";
import Portal from "./Portal";
import type { CharacterWithAssets } from "@/lib/characters";
import type { Job } from "@/lib/jobs";
import { CH_COPY, CH_ROW_H, CH_SQUARE_N } from "./characterModel";

export default function MadeWith({ c, characters, jobs, count, shape, size, phone = false }: {
  c: CharacterWithAssets;
  characters: readonly CharacterWithAssets[];
  jobs: readonly Job[] | null;
  /** the card's count (the same match), shown beside the heading */
  count: number | null;
  shape: FeedShape;
  size: number;
  phone?: boolean;
}) {
  const runs = useFeedRuns(jobs ?? []);
  const items = useMemo(() => feedItemsOf(jobs ?? [], runs, characters), [jobs, runs, characters]);
  const walk = useMemo(() => lightboxItemsOf(items.filter((it) => it.status === "done" && it.url), items), [items]);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const z = Math.max(0, Math.min(4, Math.round(size)));
  const square = !phone && shape === "square";
  const h = CH_ROW_H[z];

  return (
    <section className="ch-made" data-testid="made-with">
      <div className="ch-madeh">
        <span className="t">{CH_COPY.madeWith(c.name)}</span>
        {count != null && <span className="s tnum">{count}</span>}
        <span className="sp" />
        <Link href={`/feed?character=${c.id}`} className="ch-feedlink">
          {CH_COPY.openInFeed}
        </Link>
      </div>
      <div className="ch-madegrid">
        {phone ? (
          <div className="fd-grid ch-pgrid">
            {items.map((it) => (
              <FeedTile key={it.key} it={it} shape="square" h={0} open={it.key === openKey} onOpen={setOpenKey} />
            ))}
          </div>
        ) : (
          <div
            className={`fd-grid ${square ? "square" : "rows"}`}
            style={square ? { gridTemplateColumns: `repeat(${CH_SQUARE_N[z]}, minmax(0, 1fr))` } : undefined}
          >
            {items.map((it) => (
              <FeedTile key={it.key} it={it} shape={square ? "square" : "rows"} h={h} open={it.key === openKey} onOpen={setOpenKey} />
            ))}
            {!square && <div className="fd-filler" style={{ flex: ROW_FILLER, height: 0 }} />}
          </div>
        )}
      </div>
      <Portal>
        <Lightbox items={walk} openKey={openKey} onOpen={setOpenKey} />
      </Portal>
    </section>
  );
}
