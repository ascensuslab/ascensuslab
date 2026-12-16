"use client";

// SL2 (2026-12-16 — the owner: "the saved in studio must be exactly the same as the saved there"): the Studio's right
// side, source Saved, is the Saved page itself (components/saved/SavedPage.tsx `SavedView`, embedded) — as its Trending
// is the Trending Hub (ST1, ../trending/TrendingSource.tsx): the same pane of folders, the folder cards, Kind · From ·
// Sort · search · Filters, the folder tags, the lightbox, Select mode, the Trash.
//   · the query lives here, not in the URL, kept with the Studio's view (CSW7's keep, KeptView.svq — per Studio and
//     account); a view kept before SL2 opens on its folder (KeptView.folder)
//   · every reel, picture and output drags into the bar by its media (the desktop) or takes + (the phone); the lightbox's
//     top row gets "Put in the bar" for the item on show; Select mode gets "Put N in the bar" (in the grid's order)
//   · no "Do in the Studio" and no drag onto a folder here (you are in the Studio; the media drags into the bar)

import { memo, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { SavedView, type SavedEmbed, type SavedNav } from "@/components/saved/SavedPage";
import type { FeedItem } from "@/components/feed/feedItems";
import { entryMedia, readSavedUrl, savedSearch, type SavedEntry } from "@/lib/saved/model";
import type { BarItem } from "@/lib/studio/source";
import type { KeptView } from "@/lib/studio/keep";
import { thumbUrl } from "@/lib/thumb";
import { tileStillOf } from "@/lib/tileStill";
import { Icon } from "@/components/blueprints/bits";
import { useBar, useDragItem } from "../useBar";
import { dropOfEntry } from "../trending/model";
// the stylesheets /saved's route adds to the page (app/(app)/saved/page.tsx)
import "@/components/trending/copy/copySheet.css";
import "@/components/blueprints/blueprints.css";
import "@/components/ctExport/ctExport.css";
import "@/components/ui/hoverTip.css";
import "./savedSource.css";

export type SavedKeep = { start: Pick<KeptView, "svq" | "folder">; set: (p: Pick<KeptView, "svq">) => void };

const PUT = "Put it in the bar";
/** where a saved output says it came from, in the bar */
const SAVED_FROM = "Saved";

/** the first query: the kept one, else a view kept before SL2 = its folder alone, else All saved */
export const firstSvq = (kept: Pick<KeptView, "svq" | "folder"> | undefined): string =>
  kept?.svq ? kept.svq : kept?.folder ? savedSearch({ ...readSavedUrl(new URLSearchParams()), folder: kept.folder }) : "";

/** a reel, a post or one picture of it → the bar (SV2b: a picture's own stored file first — dropOfEntry) */
const barOfEntry = (e: SavedEntry): BarItem | null => {
  const t = dropOfEntry(e);
  return t ? { from: "trending", t } : null;
};
const stillOfEntry = (e: SavedEntry): string | null => {
  const m = entryMedia(e);
  return !m ? null : m.kind === "video" ? (m.poster_url ? thumbUrl(m.poster_url, 400) : null) : thumbUrl(m.url, 400);
};
/** a finished output → the bar, as a picture or a video `from: "Saved"` */
const barOfOutput = (it: FeedItem): BarItem | null => {
  if (it.status !== "done" || !it.url) return null;
  const kind = it.video ? "video" : "image";
  return { from: "pic", pic: { url: it.url, kind, label: it.name || (it.video ? "Video" : "Picture"), from: SAVED_FROM } };
};
const stillOfOutput = (it: FeedItem): string | null => (it.url ? tileStillOf({ kind: it.video ? "video" : "image", url: it.url }) : null);

/** a tile's media, draggable into the bar (the desktop); + at its bottom left on the phone. In Select mode a drag paints
 *  the selection (the view's), never lifts the tile. `contents`: the wrapper takes no box (an output's media fills its
 *  tile — the drag listens to it all the same) */
function BarDrag({ drop, dkey, still, select, contents = false, children }: { drop: BarItem | null; dkey: string; still: string | null; select: boolean; contents?: boolean; children: ReactNode }) {
  const bar = useBar();
  const d = useDragItem(select ? null : drop, dkey, still);
  return (
    <div className={`sts-drag${contents ? " c" : ""}${d.lifted ? " lifted" : ""}`} {...d.props}>
      {children}
      {drop && bar.phone && !select ? (
        <button
          type="button"
          className="sts-use"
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

/** the lightbox's top row: the item on show into the bar (it stays open, for the next one) */
function LbPut({ drop }: { drop: BarItem | null }) {
  const bar = useBar();
  const [put, setPut] = useState(false);
  if (!drop) return null;
  return (
    <button
      type="button"
      className="lb-btn sts-lbput"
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

/** memoized (the Studio redraws often; the view only when its own props change) */
export default memo(function SavedSource({ keep, character = null }: { keep?: SavedKeep; character?: { id: string; name: string } | null }) {
  const [qs, setQs] = useState(() => firstSvq(keep?.start));
  const box = useRef<HTMLDivElement | null>(null);
  const set = keep?.set;
  const nav = useMemo<SavedNav>(
    () => ({
      qs,
      replace: (n) => {
        setQs(n);
        set?.({ svq: n });
      },
      // another folder starts at its top
      push: (n) => {
        setQs(n);
        set?.({ svq: n });
        box.current?.closest(".src-pane")?.scrollTo({ top: 0 });
      },
    }),
    [qs, set],
  );
  // the folder pane stays beside the grid under the sticky header rows: the pane's height and the rows' are handed to the
  // stylesheet (savedSource.css --sts-ph / --sts-top)
  useLayoutEffect(() => {
    const el = box.current;
    const pane = el?.closest<HTMLElement>(".src-pane");
    if (!el || !pane) return;
    const fit = () => {
      const heads = el.querySelector<HTMLElement>(".tr-heads");
      el.style.setProperty("--sts-ph", `${pane.clientHeight}px`);
      el.style.setProperty("--sts-top", `${heads?.offsetHeight ?? 0}px`);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(pane);
    const heads = el.querySelector<HTMLElement>(".tr-heads");
    if (heads) ro.observe(heads);
    return () => ro.disconnect();
  }, []);
  const { landAll } = useBar();
  const embed = useMemo<SavedEmbed>(
    () => ({
      wrapEntry: (e, media, select) => (
        <BarDrag drop={barOfEntry(e)} dkey={`svd:${e.item.id}:${e.slide ?? ""}`} still={stillOfEntry(e)} select={select}>
          {media}
        </BarDrag>
      ),
      wrapOutput: (it, media, select) => (
        <BarDrag drop={barOfOutput(it)} dkey={`svo:${it.key}`} still={stillOfOutput(it)} select={select} contents>
          {media}
        </BarDrag>
      ),
      lbEntry: (e) => <LbPut key={`${e.item.id}:${e.slide ?? ""}`} drop={barOfEntry(e)} />,
      lbOutput: (it) => <LbPut key={it.key} drop={barOfOutput(it)} />,
      putAll: (entries, outputs) => void landAll([...entries.map(barOfEntry), ...outputs.map(barOfOutput)].filter((x): x is BarItem => x !== null)),
      character,
    }),
    [landAll, character],
  );
  return (
    <div ref={box} className="sts">
      <SavedView nav={nav} embed={embed} />
    </div>
  );
});
