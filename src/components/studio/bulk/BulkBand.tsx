"use client";

// A reel opened from the bulk — the band at the top of the single screen's inputs (round 11, slice SR4, 2026-10-31 —
// design/2026-10-31-saturday-studio-brief/handoff/studio-round-11 CHANGES §6, Wan-Queue.dc.html's values; RULE-actions:
// `Use them for all 7` is a quiet button). `‹ All 7 reels` (back to the table) · `Reel 3 of 7` · ‹ › (28 × 28) · the reels
// as 36 × 64 tiles (the open one ringed in ink, a left-out one at .35, the spec's yellow dot for a reel with its own
// changes) · `Changes here are for this reel only.` · `Use them for all 7`. The words and the states are studioView's
// bulkBandOf (pure); the reel's place is the address's `?open=` (a tile and ‹ › replace it, `‹ All 7 reels` drops it).

import Link from "next/link";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { BULK_COPY, bulkBandOf, bulkOpenHref, type BulkDraft } from "@/components/studio/studioView";
import * as St from "@/components/studio/useStudio";

const Chev = ({ d, size = 12, w = 2.4 }: { d: string; size?: number; w?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
);
const LEFT = "M15 6l-6 6 6 6";
const RIGHT = "M9 6l6 6-6 6";

export default function BulkBand({ bulk, view, path, search }: { bulk: BulkDraft; view: number; path: string; search: string }) {
  const band = bulkBandOf(bulk, view);
  const to = (i: number | null) => bulkOpenHref(path, search, i);
  return (
    <section className="bk-band" aria-label="The bulk" data-bulk-band={view + 1}>
      <div className="r1">
        <Link href={to(null)} className="all" data-bulk-back>
          <Chev d={LEFT} size={15} w={2.2} />
          {band.back}
        </Link>
        <span className="sp" />
        <span className="c">{band.count}</span>
        <Link href={to(band.prev)} replace className="nav" aria-label={BULK_COPY.before} title={BULK_COPY.before} data-bulk-prev>
          <Chev d={LEFT} />
        </Link>
        <Link href={to(band.next)} replace className="nav" aria-label={BULK_COPY.next} title={BULK_COPY.next} data-bulk-next>
          <Chev d={RIGHT} />
        </Link>
      </div>
      <div className="tiles">
        {band.tiles.map((t) => (
          <Link
            key={t.i}
            href={to(t.i)}
            replace
            className={`t${t.on ? " on" : ""}${t.out ? " out" : ""}`}
            aria-label={t.title}
            title={t.title}
            aria-current={t.on ? "true" : undefined}
            data-bulk-tile={t.i + 1}
          >
            {t.poster && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbUrl(t.poster, 200)} alt="" onError={thumbFallback} draggable={false} />
            )}
            {t.own && <span className="dot" aria-hidden />}
          </Link>
        ))}
      </div>
      <div className="r3">
        <span className="l">{BULK_COPY.changesHere}</span>
        {/* RULE-actions (CHANGES §8): a quiet button, never underlined */}
        <button type="button" className="sv-ol q" aria-disabled={!band.canApplyToAll} onClick={() => band.canApplyToAll && St.bulkUseForAll()} data-bulk-use-for-all>
          {band.applyToAll}
        </button>
      </div>
    </section>
  );
}
