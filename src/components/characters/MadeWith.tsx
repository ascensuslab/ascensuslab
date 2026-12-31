"use client";

// Her generations (CP2, 2026-12-11 — was "Made with {name}"): ONLY final generations, as All generations shows them —
// the Feed's own rule (feedJobsOf: no failed row, no step on the way such as a depth map, a mask, a cut-out or a tool's
// try) — and no Clean outfit try and no outfit extracted in the Studio (clothing lives in the Clothing tab, not among her generations: finalGenerationsOf).
// The same grid as the Feed (rows / squares and − / +; row heights [110, 140, 180, 230, 290]), plus
// Open in the Feed; the phone a fixed 3-across 9:16 grid, no toggle.
// The Feed's own parts: its model (feedItemsOf over the character's rows — rowToJob — so ids, ratios, states and names
// are the Feed's), its tile (FeedTile: VideoStill, the length, running / failed), its Lightbox (walking the finished
// outputs in this grid's order; the phone one below 700 px) with the Feed's `Save to…` on a finished output (a pointer to
// its row in any Saved folder; a toast after it). The heights are this screen's (CH_ROW_H) — FeedGrid's are the Feed's —
// so the rows are laid out here with the same flex rule.
// A sentinel after the grid (.ch-more, useMoreSentinel: root = the enclosing .ch-scroll, 800 px below its edge) reads
// the next page of older rows (useMadeWith loadMore). "Reading…" while it reads; otherwise empty and 0 px high. The lightbox
// walks everything loaded; the heading's count (the exact one) is untouched.
// SH1 (2026-12-13): her sheet builds (lib/sheetBuilds.ts — the generations made to build her sheet) are left out of this
// grid; "Show sheet builds (N)" in the heading brings them back, faded (N = those among the rows read so far). The
// lightbox's Hide from her page / Show on her page changes one (desktop; the page's `sheet.set`). Only this grid: the
// Feed, the Library and storage keep them.

import { useMemo, useState } from "react";
import Link from "next/link";
import { FeedTile } from "@/components/feed/FeedGrid";
import { useFeedRuns } from "@/components/feed/useFeedRuns";
import { ROW_FILLER, feedItemsOf, feedJobsOf, lightboxItemsOf, type FeedShape } from "@/components/feed/feedItems";
import { useByOf } from "@/components/feed/rowMakers";
import Lightbox from "@/components/lightbox/Lightbox";
import Portal from "./Portal";
import type { CharacterWithAssets } from "@/lib/characters";
import type { Job } from "@/lib/jobs";
import { CH_COPY, CH_ROW_H, CH_SQUARE_N } from "./characterModel";
import { useMoreSentinel } from "@/lib/ui/useMoreSentinel";
import type { MadeWith as MadeWithRows } from "./useCharacterData";
import type { LbSaved } from "@/components/saved/SaveRows";
import { toast } from "@/components/ui/feedback";
import { SAVED_COPY } from "@/lib/saved/model";
import { cleanTryStepOf } from "@/lib/outfitClean/keptTag";
import { isOutfitExtraction } from "@/lib/studio/outfitExtraction";
import { SHEET_COPY } from "@/lib/sheetBuilds";
import { tipAttrs } from "@/components/ui/HoverTips";

/** her final generations: the Feed's rule (feedJobsOf), no Clean outfit try (its stamp's step first / retry) and no
 *  outfit extracted in the Studio (SV5's rule on the row's prompt — a ghost-mannequin product photo is clothing) */
export const finalGenerationsOf = (jobs: readonly Job[]): Job[] =>
  feedJobsOf(jobs).filter((j) => cleanTryStepOf(j.params) === null && !isOutfitExtraction(j.prompt));

/** the older pages (useMadeWith's) — absent: the grid as read, no sentinel */
export type MadeWithMore = Pick<MadeWithRows, "hasMore" | "loadingMore" | "loadMore">;
const NO_MORE = async () => true;
/** the lightbox's Save to… (the output's row; the rail's line + a toast) */
/** SH1: her sheet builds — the ids hidden here, and the lightbox's Hide / Show (absent = none) */
export type MadeWithSheet = { hidden: ReadonlySet<string>; set?: (generationId: string, hide: boolean) => Promise<boolean> };
const NO_SHEET: MadeWithSheet = { hidden: new Set() };
const rowOf = (j: Job): string => (j.dbId ?? j.id).toLowerCase();
const SAVED: LbSaved = { target: "output", onSaved: (_ids, folder) => toast({ kind: "ok", title: SAVED_COPY.savedTo(folder.path) }) };

export default function MadeWith({ c, characters, jobs, shape, size, phone = false, more, sheet = NO_SHEET, showSheet: showStart = false }: {
  c: CharacterWithAssets;
  characters: readonly CharacterWithAssets[];
  jobs: readonly Job[] | null;
  shape: FeedShape;
  size: number;
  phone?: boolean;
  more?: MadeWithMore;
  sheet?: MadeWithSheet;
  /** SH1: the sheet builds shown at first (the dev preview) */
  showSheet?: boolean;
}) {
  const all = useMemo(() => finalGenerationsOf(jobs ?? []), [jobs]);
  const [showSheet, setShowSheet] = useState(showStart);
  const hiddenN = useMemo(() => all.filter((j) => sheet.hidden.has(rowOf(j))).length, [all, sheet.hidden]);
  const finals = useMemo(() => (showSheet || !hiddenN ? all : all.filter((j) => !sheet.hidden.has(rowOf(j)))), [all, showSheet, hiddenN, sheet.hidden]);
  const runs = useFeedRuns(finals);
  const items = useMemo(() => feedItemsOf(finals, runs, characters), [finals, runs, characters]);
  // BY1: an opened output says who made it (the Feed's By row, team mode only)
  const byOf = useByOf(items);
  const walk = useMemo(() => lightboxItemsOf(items.filter((it) => it.status === "done" && it.url), items, byOf), [items, byOf]);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const z = Math.max(0, Math.min(4, Math.round(size)));
  const square = !phone && shape === "square";
  const h = CH_ROW_H[z];
  // SH1: the lightbox's Hide from her page / Show on her page (a finished output on a row the database knows)
  const rowByKey = useMemo(() => new Map(items.flatMap((it) => (it.job.dbId ? [[it.key, rowOf(it.job)] as const] : []))), [items]);
  const setSheet = sheet.set;
  const sheetAction = setSheet
    ? (item: { key: string }) => {
        const row = rowByKey.get(item.key);
        if (!row) return null;
        const on = sheet.hidden.has(row);
        return (
          <button
            type="button"
            className="lb-btn lb-lib"
            data-sheet-build={on ? "hidden" : "shown"}
            {...tipAttrs({ name: on ? SHEET_COPY.showOne : SHEET_COPY.hideOne, say: on ? SHEET_COPY.showOneTip : SHEET_COPY.hideOneTip })}
            onClick={() => {
              void setSheet(row, !on).then((ok) => {
                if (!ok) toast({ kind: "err", title: SHEET_COPY.failed });
              });
            }}
          >
            {on ? SHEET_COPY.showOne : SHEET_COPY.hideOne}
          </button>
        );
      }
    : undefined;
  const sentinel = useMoreSentinel(".ch-scroll", !!more && more.hasMore && !more.loadingMore, more?.loadMore ?? NO_MORE);

  return (
    <section className="ch-made" data-testid="made-with">
      <div className="ch-madeh">
        <span className="t">{CH_COPY.generations}</span>
        <span className="sp" />
        {hiddenN > 0 && (
          <button type="button" className="ch-sheettog" data-testid="sheet-toggle" aria-pressed={showSheet} onClick={() => setShowSheet((v) => !v)} {...tipAttrs({ name: showSheet ? SHEET_COPY.hide(hiddenN) : SHEET_COPY.show(hiddenN), say: SHEET_COPY.toggleTip })}>
            {showSheet ? SHEET_COPY.hide(hiddenN) : SHEET_COPY.show(hiddenN)}
          </button>
        )}
        <Link href={`/feed?character=${c.id}`} className="ch-feedlink">
          {CH_COPY.openInFeed}
        </Link>
      </div>
      <div className="ch-madegrid">
        {phone ? (
          <div className="fd-grid ch-pgrid">
            {items.map((it) => (
              <FeedTile key={it.key} it={it} shape="square" h={0} open={it.key === openKey} onOpen={setOpenKey} dim={showSheet && sheet.hidden.has(rowOf(it.job))} />
            ))}
          </div>
        ) : (
          <div
            className={`fd-grid ${square ? "square" : "rows"}`}
            style={square ? { gridTemplateColumns: `repeat(${CH_SQUARE_N[z]}, minmax(0, 1fr))` } : undefined}
          >
            {items.map((it) => (
              <FeedTile key={it.key} it={it} shape={square ? "square" : "rows"} h={h} open={it.key === openKey} onOpen={setOpenKey} dim={showSheet && sheet.hidden.has(rowOf(it.job))} />
            ))}
            {!square && <div className="fd-filler" style={{ flex: ROW_FILLER, height: 0 }} />}
          </div>
        )}
      </div>
      <div className="ch-more" data-testid="made-with-more" ref={sentinel}>
        {more?.loadingMore ? CH_COPY.reading : null}
      </div>
      <Portal>
        <Lightbox items={walk} openKey={openKey} onOpen={setOpenKey} saved={SAVED} actions={sheetAction} back="made-with" />
      </Portal>
    </section>
  );
}
