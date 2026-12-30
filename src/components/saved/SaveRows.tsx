"use client";

// The lightbox's Saved rows (docs/SAVED.md). Trending's rail (and the Saved tab's) gets `Save to…` under Do manually in
// the Studio; after a save, one line — `Saved to Anna / walking reels · Open` — and no navigation. The Saved tab's context
// adds `In: …`, `Move to…` and `Remove from folder` (the pointer only). `target: "output"` saves the user's OWN output
// (the Feed's and Made with's lightbox). On a post's slide the picker gets the This picture · Whole post switch. In team
// mode the Saved context adds `Saved by | <name> · <date>` (never on a tile).
// UN1 (2026-12-17, Bartolic: "one click to unsave … anywhere"): Save to… wears Unsave beside it once the item is saved
// (read here: components/saved/unsave.tsx savedCountOf — again after a save or an unsave of it) — out of every folder,
// Undo in the toast. Not in the Saved tab's context (its Remove is there).

import { useEffect, useState } from "react";
import Link from "next/link";
import { SAVED_COPY } from "@/lib/saved/model";
import SavePicker, { Glyph, type PickerDone } from "@/components/saved/SavePicker";
import { TEAM_COPY } from "@/lib/team";
import { onOutputsChanged } from "@/components/saved/useSaved";
import { UNSAVE_COPY, UnsaveGlyph, postTargetsOf, savedCountOf, unsaveNow } from "@/components/saved/unsave";
import { COUNT_AS_COPY, type UploadClass } from "@/lib/saved/upload";
import { NoteRows, type LbNote } from "@/components/saved/SavedNote";

/** what a page tells the lightbox about Saved (absent = no Saved rows at all) */
export type LbSaved = {
  /** what the lightbox's item is — a trending reel (default) or one of the user's own outputs (its row id) */
  target?: "reel" | "output";
  /** after a save from the lightbox (Trending patches the tile's bookmark at once); `added` = the new saves the route
   *  answered (0 = it was already there) — absent / unknown on a picture's save */
  onSaved?: (ids: string[], folder: { id: string; path: string }, added?: number) => void;
  /** UN1: after the lightbox's Unsave (`back` = its Undo put it back) — Trending patches the tile's bookmark */
  onUnsaved?: (id: string, back: boolean) => void;
  /** the Saved tab: where the open reel sits in this view (null = not in this view) */
  inOf?: (itemId: string) => { folderId: string; path: string } | null;
  /** SV3b (B8) the Feed: the Saved folder an output sits in (by its row id), for its edit's filing only (LE1) — no In: /
   *  Move to… / Remove rows (those are `inOf`'s, the Saved tab's); null = in no folder */
  editFolderOf?: (rowId: string) => { folderId: string; path: string } | null;
  /** the Saved tab: every save of the open item in this view, by the folder it leaves (SV1 audit: Move to… moves them
   *  all — absent = the `inOf` folder alone) */
  groupsOf?: (itemId: string) => { from: string; ids: string[]; outputs: string[] }[];
  /** the Saved tab: after a move or a remove (it re-reads) */
  onChanged?: (itemId: string) => void;
  /** the Saved tab: remove the open reel from where it sits in this view */
  onRemove?: (itemId: string) => Promise<void> | void;
  /** the Remove row's words (All saved: "Remove from Saved" — every folder) */
  removeLabel?: string;
  /** who saved the open reel / output and when — "Daniel · 4 Nov" (team mode only — null / absent = no row) */
  byOf?: (itemId: string) => string | null;
  /** SN1 the Saved tab: the open reel's saves in this view, each with its note (absent = no note rows) */
  notesOf?: (itemId: string) => LbNote[];
  /** SN1: after a note was written (the page re-reads) */
  onNoted?: () => void;
  /** UA1 the Saved tab: what the open output counts as when it is an uploaded file (null = not an upload — no row) */
  countsAsOf?: (rowId: string) => UploadClass | null;
  /** UA1: count the open upload as Generated / Original / back to Imported (the page re-reads) */
  onCountAs?: (rowId: string, as: UploadClass) => Promise<void> | void;
};
/** UA1: the other two categories an upload can be counted as, in the menu's order */
export const countAsChoices = (now: UploadClass): UploadClass[] => (["generated", "original", "imported"] as const).filter((c) => c !== now);

export const savedHref = (folderId: string | null) => (folderId ? `/saved?folder=${encodeURIComponent(folderId)}` : "/saved");

/** UN1: whether the item is saved (any of its pointers in the account's own folders) — read on mount, again on `tick`
 *  and after a save / move / remove of that output anywhere on the page; null = not read yet */
function useSavedCount(out: boolean, id: string, tick: number): [number | null, (n: number) => void] {
  const [n, setN] = useState<{ id: string; n: number } | null>(null);
  const [again, setAgain] = useState(0);
  useEffect(() => {
    let live = true;
    savedCountOf(out ? { kind: "output", id } : { kind: "post", id })
      .then((c) => live && setN({ id, n: c }))
      .catch(() => live && setN({ id, n: 0 }));
    return () => {
      live = false;
    };
  }, [out, id, tick, again]);
  useEffect(() => (out ? onOutputsChanged((rows) => rows.includes(id.toLowerCase()) && setAgain((t) => t + 1)) : undefined), [out, id]);
  return [n && n.id === id ? n.n : null, (c: number) => setN({ id, n: c })];
}

/** Save to… + its confirmation line (+ UN1's Unsave once it is saved). Remount it per reel / per slide (key): the line
*  belongs to that one. `target` "output" = `itemId` is one of the user's generation rows; `picture` = the post's slide on
*  show (`itemId` = the post; its Unsave takes the whole post and every picture of it out). `unsave` false = no Unsave
*  (the Saved tab: its Remove) */
export function SaveToRow({ itemId, characterId, phone = false, onSaved, onUnsaved, unsave = true, target = "reel", picture = null }: { itemId: string; characterId: string | null; phone?: boolean; onSaved?: LbSaved["onSaved"]; onUnsaved?: LbSaved["onUnsaved"]; unsave?: boolean; target?: LbSaved["target"]; picture?: { index: number; of?: number } | null }) {
  const out = target === "output";
  const [anchor, setAnchor] = useState<DOMRect | null | undefined>(undefined);
  const [done, setDone] = useState<PickerDone | null>(null);
  const [tick, setTick] = useState(0);
  const [count, setCount] = useSavedCount(out, itemId, tick);
  const [busy, setBusy] = useState(false);
  const doUnsave = async () => {
    if (busy) return;
    setBusy(true);
    const ok = await unsaveNow(out ? { outputs: [itemId] } : { ids: postTargetsOf(itemId, picture?.of) }, {
      onUndone: () => {
        setTick((t) => t + 1);
        onUnsaved?.(itemId, true);
      },
    });
    setBusy(false);
    if (!ok) return;
    setCount(0);
    setDone(null);
    onUnsaved?.(itemId, false);
  };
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
      {unsave && !!count && (
        <button type="button" className={phone ? "ol big svd-unsave" : "dl ol svd-unsave"} title={phone ? undefined : UNSAVE_COPY.tip} aria-disabled={busy || undefined} onClick={() => void doUnsave()} data-unsave="">
          <UnsaveGlyph size={phone ? 16 : 13} />
          {UNSAVE_COPY.unsave}
        </button>
      )}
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
            setTick((t) => t + 1);
            if (d.folder.id) onSaved?.([itemId], { id: d.folder.id, path: d.folder.path }, picture ? undefined : d.saved);
          }}
        />
      )}
    </>
  );
}

/** SN1: the note, at the top of the details (Saved only) */
export function SavedNotes({ itemId, ctx, phone = false }: { itemId: string; ctx: LbSaved; phone?: boolean }) {
  return ctx.notesOf ? <NoteRows notes={ctx.notesOf(itemId)} phone={phone} onEdited={ctx.onNoted} /> : null;
}

/** the Saved context: In: · Move to… · Remove from folder */
export function SavedInRows({ itemId, ctx, phone = false }: { itemId: string; ctx: LbSaved; phone?: boolean }) {
  const at = ctx.inOf?.(itemId) ?? null;
  const by = ctx.byOf?.(itemId) ?? null;
  const counts = ctx.countsAsOf?.(itemId) ?? null;
  const [anchor, setAnchor] = useState<DOMRect | null | undefined>(undefined);
  const [moved, setMoved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [counting, setCounting] = useState(false);
  if (!at && !moved) return null;
  return (
    <>
      {/* UA1 (12-21, Bartolic: "we can move it to other category with right click on in lightbox if that item … is in
          imported"): an uploaded file's category, and the two others it can be counted as */}
      {counts && (
        <>
          <div className={phone ? "kv mk svd-in svd-as" : "kv svd-in svd-as"} data-saved-counts-as={counts}>
            <span className="l">{COUNT_AS_COPY.row}</span>
            <span className="v">{COUNT_AS_COPY.of[counts]}</span>
          </div>
          {countAsChoices(counts).map((c) => (
            <button
              key={c}
              type="button"
              className={phone ? "ol big svd-count" : "dl ol svd-count"}
              title={COUNT_AS_COPY.tip[c]}
              aria-disabled={counting || undefined}
              onClick={async () => {
                if (counting) return;
                setCounting(true);
                try {
                  await ctx.onCountAs?.(itemId, c);
                } finally {
                  setCounting(false);
                }
              }}
              data-saved-count-as={c}
            >
              {COUNT_AS_COPY.to[c]}
            </button>
          ))}
        </>
      )}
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
          mode={{ kind: "move", groups: ctx.groupsOf?.(itemId) ?? [ctx.target === "output" ? { from: at.folderId, ids: [], outputs: [itemId] } : { from: at.folderId, ids: [itemId] }] }}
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
