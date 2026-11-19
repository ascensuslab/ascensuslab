"use client";

// The Library window (the pick window): one click on a picture (or None) picks it for the row / node that opened it and
// closes the window. This file is the window's frame only — the modal / the phone sheet, the context line, the None
// tile, pick-and-close, Esc, the scrim; the body (the tree, search, the grid, Upload, Manage, the phone parts) and its
// writes are LibraryBody.tsx (useLibraryBody), shared with the /library page. scripts/library-ui-golden.mts renders it.
//   Desktop: the modal 1040 × 700 centred on the popup glass over a blurred scrim (the scrim is not a control).
//   Phone (≤ 700 px): the tall sheet from top 44; the scrim closes it.
// The tree: the characters (her row, Raw, Clean, her folders), then Pictures with the kind chips over it (the phone: a
// second row of buttons). `folder` opens Pictures with a chip ("outfits" → Clothing, "backgrounds" → Backgrounds,
// "props" → Misc; any other path → All) or one of her folders. Her folders are pickable here; the rows' "…", the drag
// and Add to… are the page's. Remove deletes the ROW only — the file stays in storage (originals are sacred).
// Esc closes (a rename or the Move-to menu takes Esc first; a confirm owns its own).

import { useIsPhone } from "@/lib/useIsPhone";
import type { WardrobeItem } from "@/lib/wardrobe";
import { Ic, cls, useLibraryBody, useLibraryData, type LibraryPreload } from "./LibraryBody";
import { LIB_COPY } from "./libraryModel";

export type LibraryProps = {
  /** the row / node being picked for — the context line "Picking an outfit for {for}" (absent = no context line) */
  for?: string;
  /** the folder to open in (a kind's top word → Pictures with that chip; a character's folder → that folder; else
   *  Pictures · All) */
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
  /** the phone's sheet whatever the width (the golden renders it); absent = the width decides */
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
    // the phone: the tall sheet; the folder tree becomes one sideways row of buttons with counts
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
