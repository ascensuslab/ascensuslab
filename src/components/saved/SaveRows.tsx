"use client";

// The lightbox's Saved rows (slice SV1, 2026-10-19; BRIEF §2 §3). Trending's rail (and the Saved tab's — its items ARE
// trending items) gets `Save to…` (outline, the bookmark glyph) under Do manually in the Studio; the phone's details
// sheet the same. After a save: one line in the rail — `Saved to Anna / walking reels · Open` — and no navigation.
// The Saved tab's context adds, above it: `In: Anna / walking reels`, `Move to…` (the same picker) and `Remove from
// folder` (the pointer only — the reel stays on Trending).
// SO1 (2026-10-28 — opus5-changes/2026-10-28-save-outputs/BRIEF.md §C): `target: "output"` — the Feed's and Made with's
// lightbox (and the Saved tab's outputs) save the user's OWN output: the picker's `outputs` (the row id), the tip "Save
// this output into one of your folders — a pointer, nothing is copied"; the rest (the words, the bookmark, the line,
// Open) as for a reel. The Saved context's Move to… / Remove carry the output the same way.
// PI1 (2026-10-28 — opus5-changes/2026-10-28-saved-pictures/BRIEF.md §C): on a post's slide (`picture` — the item's
// `post`) the picker opens with the switch This picture (default) · Whole post — `<id>#<n>` or `<id>`. The Saved
// context's rows act on the entry's id as given (`<id>#<n>` for a picture entry — that pointer).
// TM1 (2026-11-04 — docs/TEAM.md): in team mode the Saved context adds `Saved by | <name> · <date>` under In: (byOf — the
// newest save's person and day; an individual account never has the row). Never on a tile.

import { useState } from "react";
import Link from "next/link";
import { SAVED_COPY } from "@/lib/saved/model";
import SavePicker, { Glyph, type PickerDone } from "@/components/saved/SavePicker";
import { TEAM_COPY } from "@/lib/team";

/** what a page tells the lightbox about Saved (absent = no Saved rows at all) */
export type LbSaved = {
  /** SO1: what the lightbox's item is — a trending reel (default) or one of the user's own outputs (its row id) */
  target?: "reel" | "output";
  /** after a save from the lightbox (Trending patches the tile's bookmark at once) */
  onSaved?: (ids: string[], folder: { id: string; path: string }) => void;
  /** the Saved tab: where the open reel sits in this view (null = not in this view) */
  inOf?: (itemId: string) => { folderId: string; path: string } | null;
  /** the Saved tab: after a move or a remove (it re-reads) */
  onChanged?: (itemId: string) => void;
  /** the Saved tab: remove the open reel from where it sits in this view */
  onRemove?: (itemId: string) => Promise<void> | void;
  /** the Remove row's words (All saved: "Remove from Saved" — every folder) */
  removeLabel?: string;
  /** TM1: who saved the open reel / output and when — "Daniel · 4 Nov" (team mode only — null / absent = no row) */
  byOf?: (itemId: string) => string | null;
};

export const savedHref = (folderId: string | null) => (folderId ? `/saved?folder=${encodeURIComponent(folderId)}` : "/saved");

/** Save to… + its confirmation line. Remount it per reel (key = the reel's id): the line belongs to that reel. SO1:
 *  `target` "output" = `itemId` is one of the user's generation rows (the picker's `outputs`; its own character). PI1:
 *  `picture` = the post's slide on show (`itemId` = the post) — the picker's This picture · Whole post switch; remount it
 *  per slide (key = the item's key): the line belongs to that slide. */
export function SaveToRow({ itemId, characterId, phone = false, onSaved, target = "reel", picture = null }: { itemId: string; characterId: string | null; phone?: boolean; onSaved?: LbSaved["onSaved"]; target?: LbSaved["target"]; picture?: { index: number } | null }) {
  const out = target === "output";
  const [anchor, setAnchor] = useState<DOMRect | null | undefined>(undefined);
  const [done, setDone] = useState<PickerDone | null>(null);
  return (
    <>
      <button
        type="button"
        className={phone ? "ol big svd-save" : "dl ol svd-save"}
        title={phone ? undefined : out ? SAVED_COPY.saveToTipOutput : SAVED_COPY.saveToTip}
        onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}
        data-save-to
      >
        {Glyph.bookmark(phone ? 16 : 13)}
        {SAVED_COPY.saveTo}
      </button>
      {done && (
        <span className={`svd-done${phone ? " ph" : ""}`} role="status" data-saved-line>
          {SAVED_COPY.savedTo(done.folder.path)}
          {" · "}
          <Link href={savedHref(done.folder.id)}>{SAVED_COPY.open}</Link>
        </span>
      )}
      {anchor !== undefined && (
        <SavePicker
          mode={out ? { kind: "save", ids: [], characterId: null, outputs: [itemId] } : picture ? { kind: "save", ids: [itemId], characterId, slide: { post: itemId, index: picture.index } } : { kind: "save", ids: [itemId], characterId }}
          anchor={anchor}
          phone={phone}
          onClose={() => setAnchor(undefined)}
          onDone={(d) => {
            setAnchor(undefined);
            setDone(d);
            if (d.folder.id) onSaved?.([itemId], { id: d.folder.id, path: d.folder.path });
          }}
        />
      )}
    </>
  );
}

/** the Saved context: In: · Move to… · Remove from folder */
export function SavedInRows({ itemId, ctx, phone = false }: { itemId: string; ctx: LbSaved; phone?: boolean }) {
  const at = ctx.inOf?.(itemId) ?? null;
  const by = ctx.byOf?.(itemId) ?? null;
  const [anchor, setAnchor] = useState<DOMRect | null | undefined>(undefined);
  const [moved, setMoved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!at && !moved) return null;
  return (
    <>
      <div className={phone ? "kv mk svd-in" : "kv svd-in"} data-saved-in>
        <span className="l">{SAVED_COPY.inFolder}</span>
        <span className="v" title={moved ?? at?.path}>
          {moved ?? at?.path}
        </span>
      </div>
      {by && (
        <div className={phone ? "kv mk svd-in svd-by" : "kv svd-in svd-by"} data-saved-by-row>
          <span className="l">{TEAM_COPY.savedByRow}</span>
          <span className="v" title={by}>
            {by}
          </span>
        </div>
      )}
      {at && (
        <>
          <button type="button" className={phone ? "ol big svd-move" : "dl ol svd-move"} onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())} data-saved-move>
            {Glyph.folder(phone ? 16 : 13)}
            {SAVED_COPY.moveTo}
          </button>
          <button
            type="button"
            className={phone ? "ol big svd-rm" : "dl ol svd-rm"}
            aria-disabled={busy || undefined}
            onClick={async () => {
              if (busy) return;
              setBusy(true);
              try {
                await ctx.onRemove?.(itemId);
              } finally {
                setBusy(false);
              }
            }}
            data-saved-remove
          >
            {ctx.removeLabel ?? SAVED_COPY.removeFromFolder}
          </button>
        </>
      )}
      {anchor !== undefined && at && (
        <SavePicker
          mode={{ kind: "move", groups: [ctx.target === "output" ? { from: at.folderId, ids: [], outputs: [itemId] } : { from: at.folderId, ids: [itemId] }] }}
          anchor={anchor}
          phone={phone}
          onClose={() => setAnchor(undefined)}
          onDone={(d) => {
            setAnchor(undefined);
            setMoved(d.folder.path);
            ctx.onChanged?.(itemId);
          }}
        />
      )}
    </>
  );
}
