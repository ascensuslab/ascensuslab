"use client";

// The Saved tab's folder pane (library.css .lib-tree look): `All saved` at the top, a row per folder (chevron, glyph, name,
// count of its subtree's saves (SV3b: its tooltip says so — SAVED_COPY.countTip), the ⋯ menu: Rename · New subfolder ·
// Move to… · Empty folder… · Delete), `+ New folder` at the bottom.
// Rename and a new folder are an inline field (Enter keeps, Esc drops). Delete asks first and names what leaves Saved
// (the reels stay on Trending). EF1 (2026-12-21): Empty folder… asks the same way — its saves and its subfolders' leave
// Saved, the folders stay (her folder too, where Delete is refused); off while the folder holds nothing. A row takes what the grid drags (desktop: reels, pictures and outputs, SD1 — the row under
// the drag is lit; a closed folder held over for SPRING_MS opens, so its subfolders can be reached); All saved and Trash
// take nothing. `Trash` last: no chevron, no menu, no drop —
// never renamed, moved, nested or deleted; a click opens Saved › Trash.
// SVS1 (2026-12-16): without `edit` the same pane only browses (the Studio's Saved source): no ⋯ menu, no New folder.
// SU1 (2026-12-17): with `files` a row also takes files dragged from the computer (lit the same; onDrop gets them — the
// page uploads them into that folder, savedUpload.ts).
// SL6 (2026-12-17): with `generated`, an `All generations` row under All saved — every generation wherever it is filed
// (the page: All saved with From = Generated); it takes no drop.

import { useEffect, useRef, useState, type ReactNode } from "react";
import AnchoredPop from "@/components/ui/AnchoredPop";
import { MAX_DEPTH, SAVED_COPY, type SavedFolderNode } from "@/lib/saved/model";
import { TRASH_COPY } from "@/lib/saved/trashModel";
import { paneRowsOf, type PaneRow } from "@/components/saved/savedView";
import { Glyph } from "@/components/saved/SavePicker";
import { isFileDrag } from "@/lib/saved/upload";

/** the drag's payload (savedView dragDataOf) */
export const DRAG_TYPE = "application/x-rs-saved";
/** a drag held this long over a closed folder opens it */
export const SPRING_MS = 600;

type Edit = { kind: "rename"; id: string } | { kind: "new"; parent: string | null } | null;

/** what the pane may change (the Saved page's); absent = the pane only browses */
export type TreeEdits = {
  /** a new folder (parent null = the top) → null, or a refusal's words */
  onCreate: (name: string, parent: string | null) => Promise<string | null>;
  /** → null, or a refusal's words */
  onRename: (id: string, name: string) => Promise<string | null>;
  onMoveFolder: (id: string, anchor: DOMRect | null) => void;
  onDelete: (id: string, count: number) => Promise<string | null>;
  /** EF1: every save in the folder and its subfolders leaves Saved, the folders stay → null, or a refusal's words */
  onEmpty: (id: string) => Promise<string | null>;
};

export default function SavedTree({ tree, reels, selected, open, onToggle, onSelect, edit: edits, onDrop, files = false, trash, trashOn = false, onTrash, generated, className, navRef }: {
  tree: readonly SavedFolderNode[];
  reels: number;
  /** SL6: the All generations row — its count, lit when it is the view, and what a click does (absent = no row) */
  generated?: { count: number; on: boolean; onPick: () => void } | null;
  selected: string | null;
  /** the Trash row's count (absent = no Trash row) */
  trash?: { count: number } | null;
  /** Saved › Trash is open */
  trashOn?: boolean;
  onTrash?: () => void;
  open: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onSelect: (id: string | null) => void;
  edit?: TreeEdits;
  onDrop?: (folderId: string, e: React.DragEvent) => void;
  /** SU1: the rows take files from the computer too (onDrop's event carries them) */
  files?: boolean;
  /** added to the pane's own class (the Studio places it in its source pane) */
  className?: string;
  navRef?: React.Ref<HTMLElement>;
}) {
  const rows = paneRowsOf(tree, open);
  const [edit, setEdit] = useState<Edit>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  // SD1: the closed folder a drag is held over, and the latest onToggle / open for when its time is up
  const spring = useRef<{ id: string; timer: ReturnType<typeof setTimeout> } | null>(null);
  const latest = useRef({ open, onToggle });
  useEffect(() => {
    latest.current = { open, onToggle };
  });
  const unspring = () => {
    if (spring.current) clearTimeout(spring.current.timer);
    spring.current = null;
  };
  const springOpen = (id: string) => {
    if (spring.current?.id === id) return;
    unspring();
    spring.current = {
      id,
      timer: setTimeout(() => {
        if (!latest.current.open.has(id)) latest.current.onToggle(id);
      }, SPRING_MS),
    };
  };
  useEffect(() => unspring, []);

  const field = (initial: string, keep: (name: string) => Promise<string | null>, indent: number) => (
    <InlineField
      initial={initial}
      indent={indent}
      onCancel={() => (setEdit(null), setError(null))}
      onKeep={async (name) => {
        const why = await keep(name);
        if (why) setError(why);
        else {
          setEdit(null);
          setError(null);
        }
      }}
    />
  );

  return (
    <nav ref={navRef} className={`svd-tree${className ? ` ${className}` : ""}`} aria-label="Folders">
      <div className="list">
        <button type="button" className={`lib-frow${selected === null && !trashOn && !generated?.on ? " on" : ""}`} aria-current={selected === null && !trashOn && !generated?.on ? "true" : undefined} onClick={() => onSelect(null)} data-folder="">
          <span className="svd-cv" />
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true" className="ic">
            <path d="M6.5 3.5h11v17l-5.5-4-5.5 4z" />
          </svg>
          <span className="n">{SAVED_COPY.allSaved}</span>
          {reels > 0 && <span className="k" title={SAVED_COPY.countTip(reels)}>{reels.toLocaleString("en-US")}</span>}
        </button>
        {generated && (
          <button type="button" className={`lib-frow svd-allgen${generated.on ? " on" : ""}`} aria-current={generated.on ? "true" : undefined} title={SAVED_COPY.allGeneratedTip} onClick={generated.onPick} data-all-generated>
            <span className="svd-cv" />
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true" className="ic">
              <path d="M12 3l2.1 5.9L20 11l-5.9 2.1L12 19l-2.1-5.9L4 11l5.9-2.1L12 3z" />
            </svg>
            <span className="n">{SAVED_COPY.allGenerated}</span>
            {generated.count > 0 && <span className="k">{generated.count.toLocaleString("en-US")}</span>}
          </button>
        )}
        {rows.map((r) => (
          <div key={r.id} className="svd-frow-wrap">
            {edits && edit?.kind === "rename" && edit.id === r.id ? (
              field(r.name, (name) => edits.onRename(r.id, name), r.level)
            ) : (
              <Row
                r={r}
                on={selected === r.id}
                over={over === r.id}
                onToggle={() => onToggle(r.id)}
                onSelect={() => (onSelect(r.id), r.kids && !open.has(r.id) && onToggle(r.id))} // a click opens a closed folder too; the chevron alone closes
                onDragOver={
                  onDrop
                    ? (e) => {
                        const up = files && isFileDrag(e.dataTransfer.types);
                        if (!up && !e.dataTransfer.types.includes(DRAG_TYPE)) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = up ? "copy" : "move";
                        if (over !== r.id) setOver(r.id);
                        if (r.kids && !r.open) springOpen(r.id);
                      }
                    : undefined
                }
                onDragLeave={(e) => {
                  // onto another part of the same row (its chevron, its name): still over it
                  if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
                  setOver((o) => (o === r.id ? null : o));
                  if (spring.current?.id === r.id) unspring();
                }}
                onDrop={
                  onDrop
                    ? (e) => {
                        e.preventDefault();
                        setOver(null);
                        unspring();
                        onDrop(r.id, e);
                      }
                    : undefined
                }
                menu={
                  edits
                    ? (close) => (
                        <FolderMenu
                          r={r}
                          close={close}
                          onRename={() => (setEdit({ kind: "rename", id: r.id }), setError(null))}
                          onNew={() => (setEdit({ kind: "new", parent: r.id }), setError(null), !open.has(r.id) && onToggle(r.id))}
                          onMove={(a) => edits.onMoveFolder(r.id, a)}
                          onDelete={() => edits.onDelete(r.id, r.count)}
                          onEmpty={() => edits.onEmpty(r.id)}
                        />
                      )
                    : undefined
                }
              />
            )}
            {edits && edit?.kind === "new" && edit.parent === r.id && field("", (name) => edits.onCreate(name, r.id), r.level + 1)}
          </div>
        ))}
        {error && (
          <span className="svd-terr" role="alert">
            {error}
          </span>
        )}
        {trash && onTrash && (
          <>
            <span className="svd-tsep" aria-hidden="true" />
            <button type="button" className={`lib-frow svd-trow${trashOn ? " on" : ""}`} aria-current={trashOn ? "true" : undefined} onClick={onTrash} data-folder="trash">
              <span className="svd-cv" />
              {Glyph.trash(15)}
              <span className="n">{TRASH_COPY.trash}</span>
              {trash.count > 0 && <span className="k" title={TRASH_COPY.countTip(trash.count)}>{trash.count.toLocaleString("en-US")}</span>}
            </button>
          </>
        )}
      </div>
      {!edits ? null : edit?.kind === "new" && edit.parent === null ? (
        field("", (name) => edits.onCreate(name, null), 1)
      ) : (
        <button type="button" className="lib-newf" onClick={() => (setEdit({ kind: "new", parent: null }), setError(null))} data-new-folder>
          {Glyph.plus(14)}
          {SAVED_COPY.newFolderPlain}
        </button>
      )}
    </nav>
  );
}

function Row({ r, on, over, onToggle, onSelect, onDragOver, onDragLeave, onDrop, menu }: {
  r: PaneRow;
  on: boolean;
  over: boolean;
  onToggle: () => void;
  onSelect: () => void;
  onDragOver?: (e: React.DragEvent) => void;
  onDragLeave?: (e: React.DragEvent) => void;
  onDrop?: (e: React.DragEvent) => void;
  /** the ⋯ menu (absent = none: the pane only browses) */
  menu?: (close: () => void) => ReactNode;
}) {
  const dots = useRef<HTMLButtonElement | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <div
      className={`lib-frow svd-frow${on ? " on" : ""}${over ? " over" : ""}${menuOpen ? " menu" : ""}`}
      style={{ paddingLeft: 2 + (r.level - 1) * 18 }}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      data-folder={r.id}
    >
      <button type="button" className="svd-cv" tabIndex={r.kids ? 0 : -1} aria-label={r.kids ? (r.open ? `Close ${r.name}` : `Open ${r.name}`) : undefined} aria-expanded={r.kids ? r.open : undefined} onClick={r.kids ? onToggle : undefined}>
        {r.kids && Glyph.chevron(r.open)}
      </button>
      <button type="button" className="svd-pick" aria-current={on ? "true" : undefined} onClick={onSelect}>
        {r.her ? Glyph.person(15) : Glyph.folder(15)}
        <span className="n">{r.name}</span>
        {r.count > 0 && <span className="k" title={SAVED_COPY.countTip(r.count)}>{r.count.toLocaleString("en-US")}</span>}
      </button>
      {menu ? (
        <>
          <button ref={dots} type="button" className="svd-dots" aria-label={SAVED_COPY.folderMenu(r.name)} aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)} data-folder-menu={r.id}>
            {Glyph.dots(14)}
          </button>
          <AnchoredPop anchor={dots} open={menuOpen} onClose={() => setMenuOpen(false)} className="tr-menu svd-menu" label={SAVED_COPY.folderMenu(r.name)}>
            {menu(() => setMenuOpen(false))}
          </AnchoredPop>
        </>
      ) : null}
    </div>
  );
}

function FolderMenu({ r, close, onRename, onNew, onMove, onDelete, onEmpty }: {
  r: PaneRow;
  close: () => void;
  onRename: () => void;
  onNew: () => void;
  onMove: (anchor: DOMRect | null) => void;
  onDelete: () => Promise<string | null>;
  onEmpty: () => Promise<string | null>;
}) {
  // the question asked in the menu's place: Delete's or EF1's Empty folder's (one at a time)
  const [confirm, setConfirm] = useState<"delete" | "empty" | null>(null);
  const [why, setWhy] = useState<string | null>(null);
  // SV1 audit: one delete at a time (a double click sends nothing twice)
  const [busy, setBusy] = useState(false);
  if (confirm) {
    const empty = confirm === "empty";
    return (
      <div className="svd-confirm" {...(empty ? { "data-empty-confirm": true } : { "data-delete-confirm": true })}>
        <p>{empty ? SAVED_COPY.emptyConfirm(r.name, r.count, r.outputs) : SAVED_COPY.deleteConfirm(r.name, r.count, r.outputs)}</p>
        {why && <p className="er">{why}</p>}
        <div className="bt">
          <button type="button" className="svd-ol" onClick={close}>
            Cancel
          </button>
          <button
            type="button"
            className="svd-pri danger"
            aria-disabled={busy || undefined}
            onClick={async () => {
              if (busy) return;
              setBusy(true);
              try {
                const w = await (empty ? onEmpty() : onDelete());
                if (w) setWhy(w);
                else close();
              } finally {
                setBusy(false);
              }
            }}
            {...(empty ? { "data-empty-go": true } : { "data-delete-go": true })}
          >
            {empty ? SAVED_COPY.emptyGo : SAVED_COPY.delete}
          </button>
        </div>
      </div>
    );
  }
  const nest = r.level < MAX_DEPTH;
  return (
    <>
      <button type="button" role="menuitem" onClick={() => (close(), onRename())} data-row="rename">
        <span className="l">{SAVED_COPY.rename}</span>
      </button>
      <button type="button" role="menuitem" aria-disabled={!nest || undefined} title={nest ? undefined : `Folders go ${MAX_DEPTH} levels deep at most.`} onClick={() => nest && (close(), onNew())} data-row="new-subfolder">
        <span className="l">{SAVED_COPY.newSubfolder}</span>
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={(e) => {
          const a = (e.currentTarget.closest(".svd-menu") as HTMLElement | null)?.getBoundingClientRect() ?? null;
          close();
          onMove(a);
        }}
        data-row="move"
      >
        <span className="l">{SAVED_COPY.moveTo}</span>
      </button>
      <button
        type="button"
        role="menuitem"
        aria-disabled={r.count === 0 || undefined}
        title={r.count === 0 ? SAVED_COPY.emptyNothing : undefined}
        onClick={() => r.count > 0 && setConfirm("empty")}
        data-row="empty"
      >
        <span className="l">{SAVED_COPY.empty}</span>
      </button>
      <button type="button" role="menuitem" className="danger" onClick={() => setConfirm("delete")} data-row="delete">
        <span className="l">{SAVED_COPY.delete}</span>
      </button>
    </>
  );
}

function InlineField({ initial, indent, onKeep, onCancel }: { initial: string; indent: number; onKeep: (name: string) => Promise<void>; onCancel: () => void }) {
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  const keep = async () => {
    if (busy) return;
    const name = v.trim();
    if (!name || name === initial) return onCancel();
    setBusy(true);
    await onKeep(name);
    setBusy(false);
  };
  return (
    <label className="lib-newf field svd-field" style={{ marginLeft: (indent - 1) * 18 }}>
      {Glyph.folder(14)}
      <input
        autoFocus
        aria-label={SAVED_COPY.newFolderField}
        placeholder={SAVED_COPY.newFolderField}
        value={v}
        maxLength={80}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            void keep();
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            onCancel();
          }
        }}
        onBlur={() => void keep()}
        data-folder-field
      />
    </label>
  );
}
