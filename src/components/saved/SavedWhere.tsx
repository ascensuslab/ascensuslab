"use client";

// SL5 (2026-12-16 — the owner: "instead of where it's saved, show who saved it. And then if you click on that button, it
// will show where it's saved"): the popup a tile's saved tag opens — every folder that holds the item, each with who saved
// it there and the day; a folder opens it. The page hands it the saves it already holds (shown at once) and reads the rest
// (lib/saved/whereRead.ts — a folder outside the open view too). On the popup glass, under the tag (AnchoredPop).

import type { RefObject } from "react";
import AnchoredPop from "@/components/ui/AnchoredPop";
import { Glyph } from "@/components/saved/SavePicker";
import { SAVED_COPY } from "@/lib/saved/model";

/** one row: the folder (its id and path), who saved it there (null = not known) and the day ("" = not known) */
export type WhereRow = { folderId: string; path: string; who: string | null; date: string };

export default function SavedWhere({ anchor, open, rows, reading, onOpen, onClose }: {
  anchor: RefObject<HTMLElement | null>;
  open: boolean;
  rows: readonly WhereRow[];
  /** the full read is on its way (the rows are the view's own so far) */
  reading: boolean;
  onOpen: (folderId: string) => void;
  onClose: () => void;
}) {
  return (
    <AnchoredPop anchor={anchor} open={open} onClose={onClose} className="tr-menu svd-where" label={SAVED_COPY.whereHead} keys>
      <div className="svd-whereh" data-saved-where-head>
        {SAVED_COPY.whereHead}
        {reading && <span className="r">{SAVED_COPY.whereReading}</span>}
      </div>
      {rows.map((r) => (
        <button
          key={r.folderId}
          type="button"
          role="menuitem"
          title={SAVED_COPY.whereOpen(r.path)}
          data-saved-where={r.folderId}
          onClick={() => {
            onClose();
            onOpen(r.folderId);
          }}
        >
          {Glyph.folder(14)}
          <span className="p">{r.path}</span>
          {(r.who || r.date) && <span className="w">{[r.who, r.date].filter(Boolean).join(" · ")}</span>}
        </button>
      ))}
      {!rows.length && !reading && <div className="svd-wherenone">{SAVED_COPY.whereNone}</div>}
    </AnchoredPop>
  );
}
