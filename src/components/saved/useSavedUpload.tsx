"use client";

// SU1 (2026-12-17, docs/changes/2026-12-17-saved-upload-su1.md): the Saved page's ways in for files from the computer.
//   - Drag files anywhere over the page: the grid gets a ring and a chip at its foot names where they will go — the open
//     folder, or the folder card / pane folder under the pointer (lit as for a tile's drag, SD1). Dropped → they go up
//     there (savedUpload.ts uploadToSaved; the progress is a row of the running-jobs tray). Where no folder is open
//     (All saved, Trash) the drop asks for the folder (the page's picker, mode "upload").
//   - The title row's Upload button (the phone: the folder row's) opens the file chooser, several files at once.
// The page's own drags (a tile onto a folder) are not files (lib/saved/upload.ts isFileDrag) and are left as they are.
// A file dropped where nothing takes it never opens in the tab (every file drop on the page is held). The Studio's
// embedded Saved takes no files (its bar does). While a layer is open (`blocked`: the lightbox, the picker, Compare) the
// page shows nothing and takes nothing.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { findNode, type SavedFolderNode } from "@/lib/saved/model";
import { UPLOAD_ACCEPT, UPLOAD_COPY, isFileDrag } from "@/lib/saved/upload";
import { uploadToSaved } from "@/components/saved/savedUpload";
import { UploadGlyph } from "@/components/runTray/UploadRow";

export type SavedUpload = {
  /** the drop's look over the grid (null while no files are dragged) */
  overlay: ReactNode;
  /** the hidden file chooser (render it once) */
  chooser: ReactNode;
  /** open the file chooser */
  choose: () => void;
  /** a drop on a folder card or a pane folder: true = it was files and they are on their way (the caller stops) */
  takeDrop: (folderId: string, e: React.DragEvent) => boolean;
};

/** the folder under the pointer: a folder card, a pane folder (not All saved, not Trash); null = none */
function folderUnder(t: EventTarget | null): string | null {
  const el = t instanceof Element ? t : null;
  const card = el?.closest<HTMLElement>("[data-folder-card]");
  if (card) return card.dataset.folderCard || null;
  return el?.closest<HTMLElement>(".svd-frow[data-folder]")?.dataset.folder || null;
}

export function useSavedUpload(o: {
  /** the page's own Saved (not the Studio's) */
  on: boolean;
  /** a layer is open: nothing shown, nothing taken (a drop is still held) */
  blocked: boolean;
  /** the open folder; null = All saved or Trash (a drop asks where) */
  folder: SavedFolderNode | null;
  folders: readonly SavedFolderNode[];
  /** no folder open: ask where these go (the page opens its picker) */
  onPick: (files: File[]) => void;
}): SavedUpload {
  const [dragging, setDragging] = useState(false);
  const [under, setUnder] = useState<string | null>(null);
  const input = useRef<HTMLInputElement | null>(null);
  // the listeners are set once; they call the newest of these
  const latest = useRef(o);
  useEffect(() => {
    latest.current = o;
  });

  const send = (files: File[], to: string | null) => {
    const { folder, folders, onPick } = latest.current;
    if (!files.length) return;
    const node = to ? findNode(folders, to) : folder;
    if (node) void uploadToSaved(files, { id: node.id, path: node.path });
    else onPick(files);
  };
  const sendRef = useRef(send);
  useEffect(() => {
    sendRef.current = send;
  });

  useEffect(() => {
    if (!o.on) return;
    let depth = 0;
    const files = (e: DragEvent) => !!e.dataTransfer && isFileDrag([...e.dataTransfer.types]);
    const reset = () => {
      depth = 0;
      setDragging(false);
      setUnder(null);
    };
    const enter = (e: DragEvent) => {
      if (!files(e)) return;
      depth++;
      if (!latest.current.blocked) setDragging(true);
    };
    const leave = (e: DragEvent) => {
      if (!files(e)) return;
      depth = Math.max(0, depth - 1);
      if (!depth) reset();
    };
    const over = (e: DragEvent) => {
      if (!files(e)) return;
      // held everywhere on the page: a file let go anywhere never opens in the tab
      e.preventDefault();
      if (latest.current.blocked) {
        if (e.dataTransfer) e.dataTransfer.dropEffect = "none";
        return;
      }
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
      setDragging(true);
      setUnder(folderUnder(e.target));
    };
    // the drop: the look ends first (capture); then, unless a card or a pane folder took it (their own handlers), the
    // open folder takes it (bubble)
    const ended = (e: DragEvent) => {
      if (files(e)) reset();
    };
    const drop = (e: DragEvent) => {
      // a card or a pane folder took it already (their own handlers prevent the default)
      if (!files(e) || e.defaultPrevented) return;
      e.preventDefault();
      if (!latest.current.blocked) sendRef.current([...(e.dataTransfer?.files ?? [])], null);
    };
    window.addEventListener("dragenter", enter, true);
    window.addEventListener("dragleave", leave, true);
    window.addEventListener("dragover", over, true);
    window.addEventListener("drop", ended, true);
    window.addEventListener("dragend", reset, true);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter, true);
      window.removeEventListener("dragleave", leave, true);
      window.removeEventListener("dragover", over, true);
      window.removeEventListener("drop", ended, true);
      window.removeEventListener("dragend", reset, true);
      window.removeEventListener("drop", drop);
    };
  }, [o.on]);

  const takeDrop = (folderId: string, e: React.DragEvent): boolean => {
    if (!o.on || !isFileDrag([...e.dataTransfer.types])) return false;
    e.preventDefault();
    setDragging(false);
    setUnder(null);
    if (!o.blocked) send([...e.dataTransfer.files], folderId);
    return true;
  };

  const target = under ? findNode(o.folders, under) : null;
  const where = target ?? o.folder;
  const overlay =
    o.on && dragging && !o.blocked ? (
      <div className={`svd-drop${target ? "" : " on"}`} aria-hidden="true" data-saved-drop={where ? where.id : "pick"}>
        <div className="chip">
          <span className="ic">
            <UploadGlyph size={18} />
          </span>
          <span className="tx">
            <b>{where ? UPLOAD_COPY.dropHere(where.path) : UPLOAD_COPY.dropPick}</b>
            <span>{UPLOAD_COPY.dropSub}</span>
          </span>
        </div>
      </div>
    ) : null;

  const chooser = o.on ? (
    <input
      ref={input}
      type="file"
      multiple
      accept={UPLOAD_ACCEPT}
      hidden
      tabIndex={-1}
      aria-hidden="true"
      data-saved-upload-input
      onChange={(e) => {
        const list = [...(e.currentTarget.files ?? [])];
        e.currentTarget.value = "";
        send(list, null);
      }}
    />
  ) : null;

  return { overlay, chooser, choose: () => input.current?.click(), takeDrop };
}
