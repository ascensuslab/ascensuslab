"use client";

// ST1 (2026-12-01 — Bartolic: "the Trending section should have the Accounts page, like the full Accounts, Account Types,
// and Profiles … so I can basically browse the Trending hub there in full capabilities"; "I go to Trending and Carousels,
// and it says like 10 slides. I should be able to see all of the 10 slides here"): the Studio's right side, source
// Trending, is the Trending Hub itself (components/trending/TrendingPage.tsx `TrendingHub`, embedded) — its views
// (Trending · Profiles · Account types · a profile's library), filters, character pick, counts and empty states.
//   · the query lives here, not in the URL, kept with the Studio's view (CSW7's keep, KeptView.trq — per Studio and
//     account); the Image Studio opens on Carousels, the Video Studio on Reels, then each one's last choice
//   · a carousel is its slides, a tile each (trendingModel slideRowsOf — the Trending tab's Carousels, and a library's
//     Posts here); every tile drags into the bar or takes + (hover / focus; always on the phone), a slide as itself
//     (TrendingDrop: its post's id and its index); a click still opens the Hub's lightbox, whose top row gets "Put in the
//     bar" for the slide on show (desktop); Select mode gets "Put N in the bar" (in the grid's order — useBar landAll)
//   · the lightbox's "Do manually in the Studio" is hidden here (you are in it — ./hub.css)

import { memo, useMemo, useRef, useState, type ReactNode } from "react";
import { TrendingHub, type HubEmbed, type TrQuery } from "@/components/trending/TrendingPage";
import type { BarItem } from "@/lib/studio/source";
import type { StudioKind } from "@/lib/studio/play";
import type { KeptView } from "@/lib/studio/keep";
import type { TrendingItem } from "@/lib/trending/types";
import { Icon } from "@/components/blueprints/bits";
import { useBar, useDragItem } from "../useBar";
import { dropOfItem, firstTrq, stillOf } from "./model";
import "./hub.css";

export type TrendingKeep = { start: Pick<KeptView, "trq">; set: (p: Pick<KeptView, "trq">) => void };

const PUT = "Put it in the bar";
/** CSW2's per-Studio kind, read once as the first query when nothing is kept yet */
const oldKindKey = (studio: StudioKind) => `studio-src:v1:${studio}:trending-kind`;

const barItemOf = (item: TrendingItem, slide: number): BarItem | null => {
  const t = dropOfItem(item, slide);
  return t ? { from: "trending", t } : null;
};

/** a tile's media, draggable into the bar. OG1 (2026-12-03, the owner: "instead of this little plus button … an indicator
 *  showing how many times it has been used as reference"): its bottom right is the Hub's use badge now; on the desktop a
 *  tile goes into the bar by a drag, the lightbox's Put in the bar or Select's Put N in the bar. The phone (no drag, no
 *  lightbox button, no Put N) keeps its + at the bottom left. */
function TileDrag({ item, slide, select, children }: { item: TrendingItem; slide: number; select: boolean; children: ReactNode }) {
  const bar = useBar();
  const drop = barItemOf(item, slide);
  // DS1: in Select mode a drag paints the selection (the Hub's), never lifts the tile into the bar
  const d = useDragItem(select ? null : drop, `trh:${item.id}#${slide}`, stillOf(item, slide));
  return (
    <div className={`sth-drag${d.lifted ? " lifted" : ""}`} {...d.props}>
      {children}
      {drop && bar.phone ? (
        <button
          type="button"
          className="sth-use"
          aria-label={PUT}
          title={PUT}
          onClick={(e) => {
            e.stopPropagation();
            void bar.land(drop);
          }}
        >
          {Icon.plus(14)}
        </button>
      ) : null}
    </div>
  );
}

/** the lightbox's top row: the slide on show into the bar (it stays open, for the next one) */
function LbPut({ item, slide }: { item: TrendingItem; slide: number }) {
  const bar = useBar();
  const [put, setPut] = useState(false);
  const drop = barItemOf(item, slide);
  if (!drop) return null;
  return (
    <button
      type="button"
      className="lb-btn sth-lbput"
      title={PUT}
      onClick={(e) => {
        e.stopPropagation();
        void bar.land(drop);
        setPut(true);
      }}
    >
      {Icon.plus(13)}
      {put ? "In the bar" : "Put in the bar"}
    </button>
  );
}

/** OP3 / TR-9: memoized (the Studio redraws often; the Hub only when its own props change); `active` false while the pane
 *  shows another source — the Hub stays mounted (its place, its loaded list) but stops polling and reading ahead */
export default memo(function TrendingSource({ studio, keep, character = null, active = true }: { studio: StudioKind; keep?: TrendingKeep; character?: { id: string; name: string } | null; active?: boolean }) {
  const [qs, setQs] = useState(() => {
    let old: string | null = null;
    try {
      old = window.localStorage.getItem(oldKindKey(studio));
    } catch {
      // none
    }
    return firstTrq(studio, keep?.start.trq, old);
  });
  const box = useRef<HTMLDivElement | null>(null);
  const set = keep?.set;
  const q = useMemo<TrQuery>(
    () => ({
      qs,
      replace: (n) => {
        setQs(n);
        set?.({ trq: n });
      },
      // another view starts at its top
      push: (n) => {
        setQs(n);
        set?.({ trq: n });
        box.current?.closest(".src-pane")?.scrollTo({ top: 0 });
      },
    }),
    [qs, set],
  );
  const { landAll } = useBar();
  const embed = useMemo<HubEmbed>(
    () => ({
      wrap: (item, slide, media, select) => (
        <TileDrag item={item} slide={slide} select={select}>
          {media}
        </TileDrag>
      ),
      lbAction: (item, slide) => <LbPut key={`${item.id}#${slide}`} item={item} slide={slide} />,
      putAll: (picks) => void landAll(picks.map((p) => barItemOf(p.item, p.slide)).filter((x) => x !== null)),
      character,
      active,
    }),
    [landAll, character, active],
  );
  return (
    <div ref={box} className="sth">
      <TrendingHub q={q} embed={embed} />
    </div>
  );
});
