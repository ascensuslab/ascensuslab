"use client";

// Save to… / Move to… — the folder picker (slice SV1, 2026-10-19; BRIEF §3; the H2 picker's style — a compact popover on
// the popup glass, portalled to <body>; the phone: a tall sheet with the same parts). Nothing is spent: no price anywhere.
//   head      "Save to" / "Move to" + the count of reels when more than one
//   search    "Find a folder" — filters the tree (a match shows with its ancestors)
//   the tree  disclosure chevrons, the counts; a click highlights a row; a folder already holding every reel shows a check
//             and "Already here" (it can't be picked for a save / a move)
//   New folder…  inline: a name field, nested under the highlighted folder (top level when none / at the depth cap);
//             Enter creates it and highlights it
//   foot      the refusal's words (when the server says no) · Cancel · Save / Move here (primary)
// Modes: "save" (ids + the For character) · "move" (ids from a folder) · "folder" (a folder moved: + Top level; it and
// its subfolders can't take it).
// SO1 (2026-10-28): a save / a move may carry `outputs` — the user's own generation rows (the Feed's and Made with's
// lightbox, the Feed's set bar, the Saved tab's outputs); "Already here" counts both kinds; the head counts each kind.
// PI1 (2026-10-28 — opus5-changes/2026-10-28-saved-pictures/BRIEF.md §C): a save from a post's slide (`slide`) carries a
// two-way switch at its head — This picture (default) · Whole post (the Type filter's seg look; the phone: a row at the
// sheet's top); the ids follow it (`<id>#<n>` — the picture's own pointer — or `<id>`), "Already here" too.

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Sheet from "@/components/shell/Sheet";
import { Seg } from "@/components/trending/TrendingFilter";
import { SAVED_COPY, findNode, pictureRef, type SavedFolderNode } from "@/lib/saved/model";
import { canNest, pickerRowsOf } from "@/components/saved/savedView";
import { createSavedFolder, moveSavedFolder, moveSavedItems, readHolding, saveOutputsToFolder, saveToFolder, useSavedTree } from "@/components/saved/useSaved";

/** move: the reels grouped by the folder each leaves (a view with subfolders, or All saved, holds several); SO1:
 *  `outputs` = the user's own generation rows (beside or instead of `ids`); PI1: `slide` = a save from a post's slide (the
 *  post's id + the picture's 0-based index) — the switch decides the ids (`ids` is then ignored) */
export type PickerMode =
  | { kind: "save"; ids: string[]; characterId: string | null; outputs?: string[]; slide?: { post: string; index: number } }
  | { kind: "move"; groups: { from: string; ids: string[]; outputs?: string[] }[] }
  | { kind: "folder"; id: string };
export type PickerDone = { folder: { id: string | null; path: string }; n: number };

const TOP = "__top__";

export const Glyph = {
  chevron: (open: boolean) => (
    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ transform: open ? "rotate(90deg)" : undefined }}>
      <path d="M9 6l6 6-6 6" />
    </svg>
  ),
  folder: (s = 15) => (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true" className="ic">
      <path d="M3.5 6.5h6l2 2h9v10h-17z" />
    </svg>
  ),
  /** the bookmark (Save to…, the tile's mark) */
  bookmark: (s = 13, fill = false) => (
    <svg width={s} height={s} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" aria-hidden="true">
      <path d="M6.5 3.5h11v17l-5.5-4-5.5 4z" />
    </svg>
  ),
  tick: (s = 12) => (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  ),
  plus: (s = 13) => (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M12 5v14 M5 12h14" />
    </svg>
  ),
  search: (s = 13) => (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </svg>
  ),
  dots: (s = 14) => (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="5.5" cy="12" r="1.7" />
      <circle cx="12" cy="12" r="1.7" />
      <circle cx="18.5" cy="12" r="1.7" />
    </svg>
  ),
  /** AR5: the Trash (the tree's row, the Feed's Move to Trash) */
  trash: (s = 15) => (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="ic">
      <path d="M4.5 7h15 M9.5 7V4.5h5V7 M6.5 7l1 12.5h9l1-12.5 M10 10.5v6 M14 10.5v6" />
    </svg>
  ),
  /** AR5: Restore (the arrow back) */
  restore: (s = 14) => (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4.5 9.5h10a5 5 0 0 1 0 10H9 M8 5.5l-3.5 4 3.5 4" />
    </svg>
  ),
};

export default function SavePicker({ mode, anchor, phone, onClose, onDone }: {
  mode: PickerMode;
  /** the button that opened it (desktop placement); null = centred */
  anchor: DOMRect | null;
  phone: boolean;
  onClose: () => void;
  onDone: (d: PickerDone) => void;
}) {
  const t = useSavedTree();
  // PI1: This picture (the default) · Whole post
  const [whole, setWhole] = useState(false);
  const slide = mode.kind === "save" ? (mode.slide ?? null) : null;
  const ids = mode.kind === "folder" ? [] : mode.kind === "move" ? [...new Set(mode.groups.flatMap((g) => g.ids))] : slide ? [whole ? slide.post : pictureRef(slide.post, slide.index)] : mode.ids;
  const outs = mode.kind === "folder" ? [] : mode.kind === "move" ? [...new Set(mode.groups.flatMap((g) => g.outputs ?? []))] : (mode.outputs ?? []);
  const n = ids.length + outs.length;
  const idsKey = `${ids.join(",")}|${outs.join(",")}`;
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [sel, setSel] = useState<string | null>(null);
  // the holding read for the ids it was asked for (PI1: the switch changes them — a stale read never shows)
  const [held, setHeld] = useState<{ key: string; h: Record<string, number> }>({ key: "", h: {} });
  const holding = held.key === idsKey ? held.h : {};
  const [naming, setNaming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (idsKey === "|") return;
    let on = true;
    const [a, b] = idsKey.split("|");
    readHolding(a ? a.split(",") : [], b ? b.split(",") : [])
      .then((h) => on && setHeld({ key: idsKey, h }))
      .catch(() => {});
    return () => {
      on = false;
    };
  }, [idsKey]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      e.stopPropagation();
      if (naming !== null) setNaming(null);
      else onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [naming, onClose]);

  const tree: SavedFolderNode[] = useMemo(() => t.folders ?? [], [t.folders]);
  // the moved items' own folder is "already here" for a move
  const one = mode.kind === "move" && mode.groups.length === 1 ? mode.groups[0].from : null;
  const hold = one ? { ...holding, [one]: Math.max(holding[one] ?? 0, n) } : holding;
  const rows = pickerRowsOf(tree, { q, open, holding: hold, n, exclude: mode.kind === "folder" ? mode.id : null });
  const selNode = sel && sel !== TOP ? findNode(tree, sel) : null;
  const selRow = rows.find((r) => r.id === sel);
  const canAct = mode.kind === "folder" ? sel === TOP || (!!selRow && !selRow.disabled) : !!selRow && !selRow.already;

  const toggle = (id: string) =>
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const make = async () => {
    const name = (naming ?? "").trim();
    if (!name) return setNaming(null);
    const parent = selNode && canNest(selNode) ? selNode.id : null;
    setBusy(true);
    setError(null);
    try {
      const r = await createSavedFolder(name, parent);
      if (parent) setOpen((o) => new Set([...o, parent]));
      setSel(r.id);
      setNaming(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const act = async () => {
    if (!canAct || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (mode.kind === "save") {
        // the reels with the For character; SO1: the outputs with their own
        const a = ids.length ? await saveToFolder(sel!, ids, mode.characterId) : null;
        const b = outs.length ? await saveOutputsToFolder(sel!, outs) : null;
        const folder = (a ?? b)?.folder ?? { id: sel!, path: selRow?.path ?? "" };
        onDone({ folder, n: (a ? a.saved + a.already : 0) + (b ? b.saved + b.already : 0) });
      } else if (mode.kind === "move") {
        let moved = 0;
        let folder: { id: string; path: string } | null = null;
        for (const g of mode.groups) {
          if (g.from === sel || (!g.ids.length && !g.outputs?.length)) continue;
          const r = await moveSavedItems(g.from, sel!, g.ids, g.outputs ?? []);
          moved += r.moved + r.already;
          folder = r.folder;
        }
        onDone({ folder: folder ?? { id: sel!, path: selRow?.path ?? "" }, n: moved });
      } else {
        const r = await moveSavedFolder(mode.id, sel === TOP ? null : sel);
        onDone({ folder: { id: r.id, path: r.path }, n: 1 });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  const title = mode.kind === "save" ? SAVED_COPY.pickerTitle : SAVED_COPY.pickerMoveTitle;
  const verb = mode.kind === "save" ? SAVED_COPY.save : SAVED_COPY.moveHere;
  // PI1: the switch on a post's slide (the Type filter's seg)
  const sw = slide && (
    <Seg
      phone={phone}
      label={SAVED_COPY.pictureSwitch}
      opts={[{ key: "picture", label: SAVED_COPY.thisPicture }, { key: "post", label: SAVED_COPY.wholePost }]}
      value={whole ? "post" : "picture"}
      onPick={(k) => setWhole(k === "post")}
    />
  );
  const body = (
    <div className={`svd-picker${phone ? " ph" : ""}`} data-save-picker={mode.kind} data-picture-switch={slide ? (whole ? "post" : "picture") : undefined}>
      {!phone && (
        <div className="hd">
          <span className="t">{title}</span>
          {n > 1 && <span className="n">{SAVED_COPY.countLine(ids.length, outs.length)}</span>}
          {sw}
        </div>
      )}
      {phone && sw && <div className="sw">{sw}</div>}
      <label className="sr">
        {Glyph.search(phone ? 15 : 13)}
        <input type="search" value={q} placeholder={SAVED_COPY.pickerSearch} aria-label={SAVED_COPY.pickerSearch} spellCheck={false} autoComplete="off" onChange={(e) => setQ(e.target.value)} />
      </label>
      <div className="ls" role="listbox" aria-label={title}>
        {mode.kind === "folder" && (
          <button type="button" role="option" aria-selected={sel === TOP} className={`rw${sel === TOP ? " on" : ""}`} style={{ paddingLeft: 8 }} onClick={() => setSel(TOP)} data-folder-row="top">
            <span className="cv" />
            {Glyph.folder(phone ? 17 : 15)}
            <span className="nm">{SAVED_COPY.topLevel}</span>
          </button>
        )}
        {rows.map((r) => (
          <div key={r.id} className={`rw${sel === r.id ? " on" : ""}${r.already || r.disabled ? " off" : ""}`} style={{ paddingLeft: 4 + (r.level - 1) * 16 }} data-folder-row={r.id}>
            <button type="button" className="cv" aria-label={r.kids ? (r.open ? `Close ${r.name}` : `Open ${r.name}`) : undefined} tabIndex={r.kids ? 0 : -1} onClick={() => r.kids && toggle(r.id)}>
              {r.kids && Glyph.chevron(r.open)}
            </button>
            <button type="button" role="option" aria-selected={sel === r.id} aria-disabled={r.already || r.disabled || undefined} className="pk" onClick={() => !r.disabled && setSel(r.id)}>
              {Glyph.folder(phone ? 17 : 15)}
              <span className="nm">{r.name}</span>
              {r.already ? (
                <span className="al">
                  {Glyph.tick(11)}
                  {SAVED_COPY.already}
                </span>
              ) : (
                r.count > 0 && <span className="ct">{r.count.toLocaleString("en-US")}</span>
              )}
            </button>
          </div>
        ))}
        {t.folders && rows.length === 0 && q.trim() && <span className="em">{SAVED_COPY.emptyFilter}</span>}
        {naming === null ? (
          mode.kind !== "folder" && (
            <button type="button" className="nf" onClick={() => (setNaming(""), setTimeout(() => field.current?.focus(), 0))} data-new-folder>
              {Glyph.plus(phone ? 15 : 13)}
              {SAVED_COPY.newFolderPicker}
              {selNode && canNest(selNode) && <span className="in">{`in ${selNode.name}`}</span>}
            </button>
          )
        ) : (
          <label className="nf field">
            {Glyph.plus(phone ? 15 : 13)}
            <input
              ref={field}
              value={naming}
              placeholder={SAVED_COPY.newFolderField}
              aria-label={SAVED_COPY.newFolderField}
              maxLength={80}
              onChange={(e) => setNaming(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void make();
                }
              }}
              data-new-folder-field
            />
          </label>
        )}
      </div>
      <div className="ft">
        <span className="er" role={error ? "alert" : undefined}>
          {error}
        </span>
        {!phone && (
          <button type="button" className="svd-ol" onClick={onClose}>
            Cancel
          </button>
        )}
        <button type="button" className="svd-pri" aria-disabled={!canAct || busy} onClick={() => void act()} data-picker-go>
          {verb}
        </button>
      </div>
    </div>
  );

  if (phone)
    return (
      <Sheet title={title} onClose={onClose} tall>
        {body}
      </Sheet>
    );
  if (typeof document === "undefined") return null;
  const W = 320;
  const H = 440;
  const left = anchor ? Math.max(8, Math.min(anchor.left, window.innerWidth - W - 8)) : Math.round((window.innerWidth - W) / 2);
  const below = anchor ? anchor.bottom + 6 : 120;
  const top = anchor && below + H > window.innerHeight - 8 ? Math.max(8, anchor.top - 6 - H) : below;
  return createPortal(
    <>
      <button type="button" className="svd-pscrim" aria-label="Cancel" onClick={(e) => (e.stopPropagation(), onClose())} />
      <section className="svd-pop hl-pop" role="dialog" aria-label={title} style={{ left, top, width: W, height: H }} onClick={(e) => e.stopPropagation()}>
        {body}
      </section>
    </>,
    document.body,
  );
}
