"use client";

// The Library (Hairline U5, 2026-10-12 — round 7 CHANGES §7 "Library" (all of it); the phone package CHANGES §4
// "Library (P-Library.dc.html)"; docs/HAIRLINE_PLAN.md D16 "Outfit names show the Library slug").
// The wardrobe (outfits, backgrounds, props) in folders, one window: a folder tree, search, upload, Manage. One click on
// a picture (or None) picks it for the row / node that opened the Library and closes the window. It replaces the old
// wardrobe finder (deleted in U8); its logic is kept (upload = the presign upload into the open folder, three at a time; move = a row
// update; remove = the ROW only — the file stays in storage: originals are sacred), restyled.
//   Desktop: the modal 1040 × 700 centred on the popup glass over a blurred scrim (the scrim is not a control), the
//   54 px header (title · the context line · search 240 · Upload · Manage / Done · Close), the 230 px tree (Everything,
//   the folders — libraryModel.libraryTree — 18 px a level, the sparkle on the agent's, New folder at the foot), the
//   content (the 46 px sub-header: "{folder} · n pictures · Click to pick" / Results for “q” / the Manage label +
//   Rename · Move to · Remove), the grid repeat(7) gap 12 / 6: None first (picking, not searching), the 9:16 tiles with
//   the slug, the current pick ringed + ticked, the Upload tile last ("to {folder}"), the empty line under it.
//   Phone (≤ 700 px): the tall sheet from top 44 (grabber · header · search 44 · the sideways folder buttons with
//   counts · the 40 px sub-header · the 3-across 3:4 grid · the 80 px bottom bar: Upload | Manage, managing: Rename ·
//   Move to · Remove · Done); the scrim closes it.
// Esc closes (a rename or the Move-to menu takes Esc first; a confirm owns its own). Behaviour not drawn and chosen
// here (NOTES): Rename edits the one selected picture's name inline (Enter saves, Esc cancels); Move to opens a folder
// menu on the popup glass; Remove asks first (LIB_COPY.removeBody says the file stays); New folder is an inline field
// (a wardrobe_folders row inside the open folder); the Upload tile counts "2 of 5" while files go up.
// LB1 (2026-11-04 — opus5-changes/2026-11-04-library-tab/BRIEF.md §1): the body (the tree, search, the grid, Upload, Manage,
// New folder, the phone parts) and its writes moved to LibraryBody.tsx (useLibraryBody) — the page /library draws the
// same parts. This file is the window's frame only: the modal / the phone sheet, the context line, the None tile,
// pick-and-close, Esc, the scrim — the markup as before (scripts/library-ui-golden.mts). The top folders read Clothing ·
// Backgrounds · Misc (libraryModel.topFolderWord — display only).
// LB5 (2026-11-06 — docs/LIBRARY.md "Flat (LB5)"): the window draws the page's ONE tree (the characters — her row, Raw, Clean, her
// folders — then Pictures; no New folder at the foot) and the kind chips over Pictures (the phone: a second row of buttons);
// `folder` opens Pictures with a chip ("outfits" → Clothing, "backgrounds" → Backgrounds, "props" → Misc; any other path → All)
// or one of her folders. The None tile, the context line, one click picks, Esc and the scrim are as before. Her folders are
// pickable here too; the rows' "…", the drag and Add to… stay the page's.

import { useIsPhone } from "@/lib/useIsPhone";
import type { WardrobeItem } from "@/lib/wardrobe";
import { Ic, cls, useLibraryBody, useLibraryData, type LibraryPreload } from "./LibraryBody";
import { LIB_COPY } from "./libraryModel";

export type LibraryProps = {
  /** the row / node being picked for — the context line "Picking an outfit for {for}" (absent = no context line) */
  for?: string;
  /** the folder to open in (LB5: a kind's top word → Pictures with that chip; a character's folder → that folder; else Pictures · All) */
  folder?: string;
  /** the current pick: an item's id or URL (ringed + ticked); null = None is the current pick; absent = nothing */
  current?: string | null;
  /** show the None tile (default true) */
  none?: boolean;
  /** a pick: the item, or null for None. The Library closes itself after. */
  onPick?: (item: WardrobeItem | null) => void;
  onClose: () => void;
  /** after the Library changed here (an upload, a move, a rename, a removal, a new folder) */
  onChange?: () => void;
  /** the data to start from instead of the first read (scripts/library-ui-golden.mts renders the window with it) */
  preload?: LibraryPreload;
  /** the phone's sheet whatever the width (the golden renders it — LB1); absent = the width decides */
  phone?: boolean;
};

export default function Library({ for: forWhat, folder: want, current, none = true, onPick, onClose, onChange, preload, phone: forcePhone }: LibraryProps) {
  const isPhone = useIsPhone();
  const phone = forcePhone ?? isPhone;
  const lib = useLibraryData(preload);
  const body = useLibraryBody({
    phone,
    lib,
    want,
    current,
    none,
    onChange,
    // one click picks and closes
    onTile: (it) => {
      onPick?.(it);
      onClose();
    },
    // Esc closes (after a rename, the Move-to menu, a new-folder field)
    onEscape: () => {
      onClose();
      return true;
    },
    grabEsc: true,
  });
  const { manage, toggleManage, browse } = body;
  const { searchField, grid, moveMenu, actions, fileInput, treeNav, folderButtons, subButtons, subLine, manageLabel } = body.parts;

  // ── parts ──
  const contextLine = forWhat ? (
    <span className="lib-ctx">
      {LIB_COPY.pickingFor}
      <span className="who">{forWhat}</span>
    </span>
  ) : null;

  if (phone) {
    // the phone (phone CHANGES §4): the tall sheet; the folder tree becomes one sideways row of buttons with counts
    return (
      <div className="lib-root phone" data-testid="library">
        <button type="button" className="lib-scrim" aria-label={LIB_COPY.closeScrim} onClick={onClose} />
        <section className="lib-win hl-pop" role="dialog" aria-label={LIB_COPY.title}>
          <span className="lib-grab" aria-hidden="true" />
          <div className="lib-head">
            <div className="t">
              <span className="lib-title">{LIB_COPY.title}</span>
              {contextLine}
            </div>
            <button type="button" className="lib-x" aria-label={LIB_COPY.close} onClick={onClose}>
              {Ic.close(18)}
            </button>
          </div>
          <div className="lib-searchrow">{searchField}</div>
          {folderButtons()}
          {subButtons()}
          <div className="lib-sub">{manage ? manageLabel : subLine(LIB_COPY.hintPhone)}</div>
          {grid}
          <div className="lib-bar">
            {manage ? (
              <>
                {actions}
                <button type="button" className="lib-bbtn on" aria-pressed="true" onClick={toggleManage}>
                  {LIB_COPY.done}
                </button>
              </>
            ) : (
              <>
                <button type="button" className="lib-bbtn" onClick={browse}>
                  {Ic.upload(16)}
                  {LIB_COPY.upload}
                </button>
                <button type="button" className="lib-bbtn" aria-pressed="false" onClick={toggleManage}>
                  {LIB_COPY.manage}
                </button>
              </>
            )}
          </div>
          {moveMenu}
          {fileInput}
        </section>
      </div>
    );
  }

  return (
    <div className="lib-root" data-testid="library">
      <div className="lib-scrim" aria-hidden="true" />
      <section className="lib-win hl-pop" role="dialog" aria-label={LIB_COPY.title}>
        <div className="lib-head">
          <span className="lib-title">{LIB_COPY.title}</span>
          {contextLine}
          <span className="sp" />
          {searchField}
          <button type="button" className="lib-btn" onClick={browse}>
            {Ic.upload()}
            {LIB_COPY.upload}
          </button>
          <button type="button" className={cls("lib-btn", manage && "on")} aria-pressed={manage} onClick={toggleManage}>
            {manage ? LIB_COPY.done : LIB_COPY.manage}
          </button>
          <button type="button" className="lib-x" title={LIB_COPY.closeTip} aria-label={LIB_COPY.close} onClick={onClose}>
            {Ic.close()}
          </button>
        </div>
        <div className="lib-body">
          {treeNav()}
          <div className="lib-content">
            <div className="lib-sub">
              {manage ? (
                <>
                  {manageLabel}
                  <span className="sp" />
                  {actions}
                </>
              ) : (
                subLine(LIB_COPY.hint)
              )}
              {moveMenu}
            </div>
            {grid}
          </div>
        </div>
        {fileInput}
      </section>
    </div>
  );
}
