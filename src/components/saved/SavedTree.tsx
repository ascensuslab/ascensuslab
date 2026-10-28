"use client";

// The Saved tab's folder pane (slice SV1, 2026-10-19; BRIEF §2 — the Library window's tree look, library.css .lib-tree /
// .lib-frow): 260 wide, a hairline on the right. `All saved` at the top (the count of distinct reels); a row per folder —
// 18 px a level, the disclosure chevron when it has subfolders, the folder glyph, the name, the count (its subtree's
// reels), the ⋯ menu (Rename · New subfolder · Move to… · Delete); the selected row --m-sel, 600. `+ New folder` at the
// bottom (a top-level folder; New subfolder nests). Rename and a new folder are an inline field (Enter keeps, Esc drops).
// Delete asks first in the menu ("Delete “walking reels”? Its 6 saved reels leave Saved — the reels stay on Trending.").
// A row takes a dropped reel (desktop drag from the grid — the page moves it there).
// AR5 (2026-10-24): `Trash` last (a hairline above it; the trash glyph, the count — outputs moved out of the Feed): no
// chevron, no ⋯ menu, no drop — it is never renamed, moved, nested or deleted; a click opens Saved › Trash.
// SO1 (2026-10-28): the counts take the saved outputs too (All saved = reels + outputs; a folder = its distinct targets);
// Delete's words name both kinds when it holds outputs.

import { useRef, useState, type ReactNode } from "react";
import AnchoredPop from "@/components/workflows/editor/AnchoredPop";
import { MAX_DEPTH, SAVED_COPY, type SavedFolderNode } from "@/lib/saved/model";
import { TRASH_COPY } from "@/lib/saved/trashModel";
import { paneRowsOf, type PaneRow } from "@/components/saved/savedView";
import { Glyph } from "@/components/saved/SavePicker";

export const DRAG_TYPE = "application/x-rs-saved";

type Edit = { kind: "rename"; id: string } | { kind: "new"; parent: string | null } | null;

export default function SavedTree({ tree, reels, selected, open, onToggle, onSelect, onCreate, onRename, onMoveFolder, onDelete, onDrop, trash, trashOn = false, onTrash }: {
  tree: readonly SavedFolderNode[];
  reels: number;
  selected: string | null;
  /** AR5: the Trash row's count (absent = no Trash row) */
  trash?: { count: number } | null;
  /** AR5: Saved › Trash is open */
  trashOn?: boolean;
  onTrash?: () => void;
  open: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onSelect: (id: string | null) => void;
  /** a new folder (parent null = the top) → null, or a refusal's words */
  onCreate: (name: string, parent: string | null) => Promise<string | null>;
  /** → null, or a refusal's words */
  onRename: (id: string, name: string) => Promise<string | null>;
  onMoveFolder: (id: string, anchor: DOMRect | null) => void;
  onDelete: (id: string, count: number) => Promise<string | null>;
  onDrop?: (folderId: string, e: React.DragEvent) => void;
}) {
  const rows = paneRowsOf(tree, open);
  const [edit, setEdit] = useState<Edit>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);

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
    <nav className="svd-tree" aria-label="Folders">
      <div className="list">
        <button type="button" className={`lib-frow${selected === null && !trashOn ? " on" : ""}`} aria-current={selected === null && !trashOn ? "true" : undefined} onClick={() => onSelect(null)} data-folder="">
          <span className="svd-cv" />
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true" className="ic">
            <path d="M6.5 3.5h11v17l-5.5-4-5.5 4z" />
          </svg>
          <span className="n">{SAVED_COPY.allSaved}</span>
          {reels > 0 && <span className="k">{reels.toLocaleString("en-US")}</span>}
        </button>
        {rows.map((r) => (
          <div key={r.id} className="svd-frow-wrap">
            {edit?.kind === "rename" && edit.id === r.id ? (
              field(r.name, (name) => onRename(r.id, name), r.level)
            ) : (
              <Row
                r={r}
                on={selected === r.id}
                over={over === r.id}
                onToggle={() => onToggle(r.id)}
                onSelect={() => (onSelect(r.id), r.kids && !open.has(r.id) && onToggle(r.id))} // 2026-10-26 (Daniel: "when i click on the folder it doesnt expand"): a click opens a closed folder too; the chevron alone closes
                onDragOver={
                  onDrop
                    ? (e) => {
                        if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                        if (over !== r.id) setOver(r.id);
                      }
                    : undefined
                }
                onDragLeave={() => setOver((o) => (o === r.id ? null : o))}
                onDrop={
                  onDrop
                    ? (e) => {
                        e.preventDefault();
                        setOver(null);
                        onDrop(r.id, e);
                      }
                    : undefined
                }
                menu={(close) => (
                  <FolderMenu
                    r={r}
                    close={close}
                    onRename={() => (setEdit({ kind: "rename", id: r.id }), setError(null))}
                    onNew={() => (setEdit({ kind: "new", parent: r.id }), setError(null), !open.has(r.id) && onToggle(r.id))}
                    onMove={(a) => onMoveFolder(r.id, a)}
                    onDelete={() => onDelete(r.id, r.count)}
                  />
                )}
              />
            )}
            {edit?.kind === "new" && edit.parent === r.id && field("", (name) => onCreate(name, r.id), r.level + 1)}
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
              {trash.count > 0 && <span className="k">{trash.count.toLocaleString("en-US")}</span>}
            </button>
          </>
        )}
      </div>
      {edit?.kind === "new" && edit.parent === null ? (
        field("", (name) => onCreate(name, null), 1)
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
  onDragLeave?: () => void;
  onDrop?: (e: React.DragEvent) => void;
  menu: (close: () => void) => ReactNode;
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
        {Glyph.folder(15)}
        <span className="n">{r.name}</span>
        {r.count > 0 && <span className="k">{r.count.toLocaleString("en-US")}</span>}
      </button>
      <button ref={dots} type="button" className="svd-dots" aria-label={SAVED_COPY.folderMenu(r.name)} aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)} data-folder-menu={r.id}>
        {Glyph.dots(14)}
      </button>
      <AnchoredPop anchor={dots} open={menuOpen} onClose={() => setMenuOpen(false)} className="tr-menu svd-menu" label={SAVED_COPY.folderMenu(r.name)}>
        {menu(() => setMenuOpen(false))}
      </AnchoredPop>
    </div>
  );
}

function FolderMenu({ r, close, onRename, onNew, onMove, onDelete }: {
  r: PaneRow;
  close: () => void;
  onRename: () => void;
  onNew: () => void;
  onMove: (anchor: DOMRect | null) => void;
  onDelete: () => Promise<string | null>;
}) {
  const [confirm, setConfirm] = useState(false);
  const [why, setWhy] = useState<string | null>(null);
  if (confirm)
    return (
      <div className="svd-confirm" data-delete-confirm>
        <p>{SAVED_COPY.deleteConfirm(r.name, r.count, r.outputs)}</p>
        {why && <p className="er">{why}</p>}
        <div className="bt">
          <button type="button" className="svd-ol" onClick={close}>
            Cancel
          </button>
          <button
            type="button"
            className="svd-pri danger"
            onClick={async () => {
              const w = await onDelete();
              if (w) setWhy(w);
              else close();
            }}
            data-delete-go
          >
            {SAVED_COPY.delete}
          </button>
        </div>
      </div>
    );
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
      <button type="button" role="menuitem" className="danger" onClick={() => setConfirm(true)} data-row="delete">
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
