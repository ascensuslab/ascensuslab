"use client";

// Compare (CP1, 12-03 — the owner: "when we select stuff … another option … compare or side by side … lightbox opens and
// it displays all our content, organized … we can also change the sizes"; then "the compare should be a native lightbox").
// Opened from any set bar's Compare (saved/SetButtons.tsx SetCompareButton): THE Lightbox (Lightbox.tsx) over the
// selected items, in its compare mode — its own top bar, Details, Download and strip, the grid on the stage
// (CompareGrid.tsx). A click on a tile shows that item alone in the same Lightbox (Side by side, ← → among the compared
// ones); g / Compare / esc go back to the grid; esc on the grid closes. Here: the current item, grid on / off, the
// shapes read from the files, and (Saved's mixed set) each kind's own Lightbox props.

import { useCallback, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Lightbox from "@/components/lightbox/Lightbox";
import type { LbDownload, LbItem, LbVariant } from "@/components/lightbox/lightboxModel";
import type { LbSaved } from "@/components/saved/SaveRows";
import "@/components/lightbox/lightbox.css";
import "@/components/videoEditor/retouch.css"; // the lightbox's video retouch (LE2)
// the Lightbox can show Save to… (its picker): styled on every page that opens compare
import "@/components/saved/saved.css";

/** an item's kind and its Lightbox props (CompareLightbox's kindOf) */
export type CompareKind = {
  kind: string;
  props: { variant?: LbVariant; onDownload?: LbDownload; saved?: LbSaved; actions?: (item: LbItem) => ReactNode; characterHint?: string | null };
};

export default function CompareLightbox({
  items,
  onClose,
  variant = "feed",
  onDownload,
  saved,
  actions,
  characterHint = null,
  kindOf,
}: {
  /** the selected items, in the page's order */
  items: readonly LbItem[];
  onClose: () => void;
  /** the page's own Lightbox props */
  variant?: LbVariant;
  onDownload?: LbDownload;
  saved?: LbSaved;
  actions?: (item: LbItem) => ReactNode;
  characterHint?: string | null;
  /** a set of two kinds (Saved: reels and outputs) — an item's own Lightbox props; one shown alone walks the compared
   *  items of its kind. Absent = every item takes the props above. */
  kindOf?: (item: LbItem) => CompareKind;
}) {
  const [current, setCurrent] = useState<string | null>(null);
  const [grid, setGrid] = useState(true);
  // a shape the page did not know (ar 0), read from the file as it loads
  const [shapes, setShapes] = useState<ReadonlyMap<string, number>>(() => new Map());
  const onShape = useCallback((key: string, a: number) => {
    if (Number.isFinite(a) && a > 0) setShapes((m) => (m.get(key) === a ? m : new Map(m).set(key, a)));
  }, []);
  const sized = useMemo(() => items.map((x) => (x.ar > 0 || !shapes.get(x.key) ? x : { ...x, ar: shapes.get(x.key) ?? 0 })), [items, shapes]);
  const cur = sized.find((x) => x.key === current) ?? sized[0];
  // the walk: every compared item on the grid; alone, those of its kind
  const walk = useMemo(() => (!grid && kindOf && cur ? sized.filter((x) => kindOf(x).kind === kindOf(cur).kind) : sized), [grid, kindOf, cur, sized]);
  if (!cur || typeof document === "undefined") return null;
  const own = kindOf ? kindOf(cur).props : {};
  return createPortal(
    <Lightbox
      items={walk}
      openKey={cur.key}
      // null = the Lightbox's close: alone → back to the grid; on the grid → compare ends
      onOpen={(k) => (k ? setCurrent(k) : grid ? onClose() : setGrid(true))}
      variant={variant}
      onDownload={onDownload}
      saved={saved}
      actions={actions}
      characterHint={characterHint}
      {...own}
      compare={{ grid, onGrid: setGrid, onClose, onShape }}
    />,
    document.body,
  );
}
