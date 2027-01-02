"use client";

// Save to… / Move to… — the folder picker: a compact popover portalled to <body> (the phone: a tall sheet). Nothing is
// spent. Parts: head (+ the count) · "Find a folder" search (a match shows with its ancestors) · the tree (a folder
// already holding every item shows "Already here" and can't be picked) · foot (the server's refusal · Cancel · Save /
// Move here). SP3 (2026-12-03 — the owner: "if we ever want to make a new folder, we're just going to go there and make a
// new folder. When we want to save, just display the folders we already have"): no New folder here; folders are made in
// Saved.
// Modes: "save" (ids + the For character) · "move" (ids from a folder) · "folder" (a folder moved: + Top level; it and
// its subfolders can't take it). A save / move may carry `outputs` (the user's own generation rows). A save from a post's
// slide gets a This picture · Whole post switch; the ids follow it (`<id>#<n>` or `<id>`).
// A save may name a `home` (SS3, 2026-12-03 — the Studio's "<her folder>[/<content folder>]", a path; SL7: no Generations folder): picked when the picker
// opens, its branch open — only when it is there (SP3: a missing one is never offered nor made; its deepest existing
// folder's branch opens, nothing picked).
// CF1 (2026-12-03): the start folder's top folder (her folder) is shown first.
// SG1 (2026-12-13, Adam): Save / Move here into a folder in a character's folder first checks the outputs against the
// character each was made for (lib/saved/saveGuard.ts saveGuardOf — their rows read as the picker opens,
// useSaveGuard.ts); one made for someone else → SaveGuardDialog asks ("This was made for Katzu. Save it to Elena's
// folder anyway?" · Cancel = back to this list · Save to Elena anyway · Save to Katzu instead). Every output save and
// move of the app goes through this picker — but SD1's drop on a folder of the Saved pane, which asks the same (SavedPage).
// SG2 (2026-12-14, Adam): outputs of several models → one row above the folders, "Each model's folder": each output goes
// to the default folder of the model it was made for (lib/saved/saveSplit.ts), no question asked; picked from the start
// when it is there, until the user picks another row.
// SU1 (2026-12-17): "upload" — files from the computer dropped where no folder is open (All saved, Trash): the picker
// only picks the folder ("Upload to…" · Upload here); the caller sends the files there (savedUpload.ts).
// SN1 (2026-12-30, Adam): a save of Trending content takes a note for whoever remakes it, and an outfit (SavedNote.tsx):
// one row above the buttons, left empty = the save as before; the outfit is chosen in this popover, in the folders' place.

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import Sheet from "@/components/shell/Sheet";
import { Seg } from "@/components/trending/TrendingFilter";
import { SAVED_COPY, findNode, pictureRef, type SavedFolderNode } from "@/lib/saved/model";
import { homeAtOf, homeOpenOf, leadFirst, pickerRowsOf } from "@/components/saved/savedView";
import { moveSavedFolder, moveSavedGroups, readHolding, saveOutputsToFolder, saveToFolder, useSavedTree, type MoveGroup } from "@/components/saved/useSaved";
import SaveGuardDialog, { type GuardAnswer } from "@/components/saved/SaveGuardDialog";
import { useGuardFacts, type GuardFacts } from "@/components/saved/useSaveGuard";
import { moveGuardItems, saveGuardOf, type GuardItem, type SaveGuard } from "@/lib/saved/saveGuard";
import { SAVE_SPLIT_COPY, saveSplitOf, splitNamed, type SaveSplit, type SplitDone } from "@/lib/saved/saveSplit";
import { UPLOAD_COPY } from "@/lib/saved/upload";
import { NoteField, OutfitPane, useNoteDraft } from "@/components/saved/SavedNote";
import { NOTE_COPY, NO_NOTE } from "@/lib/saved/note";

/** move: the reels grouped by the folder each leaves; `outputs` = the user's own generation rows (beside or instead of
*  `ids`); `slide` = a save from a post's slide (post id + 0-based picture index) — the switch decides the ids (`ids` is
*  then ignored); `home` = the folder a save starts on, as a path (picked when it is there — SP3: never made); `needAll`
*  (SG2) = the caller goes on as if every output was saved: "Each model's folder" only when it leaves none out */
export type PickerMode =
  | { kind: "save"; ids: string[]; characterId: string | null; outputs?: string[]; slide?: { post: string; index: number }; home?: string; needAll?: boolean }
  | { kind: "move"; groups: MoveGroup[] }
  | { kind: "folder"; id: string }
  | { kind: "upload"; n: number };
/** `saved` (a save): the new saves the route answered (the rest were already there); `already` (a move, SV3a): the
 *  items the target already held — kept there once; `split` (SG2, "Each model's folder"): what went where, most outputs
 *  first — `folder` is then no one folder (id null, "3 models’ folders") — and `leftOut` = the outputs that stayed out;
 *  `back` (a move, SD1): what an Undo sends back (useSaved moveSavedGroups; null = it could not be exact) */
export type PickerDone = { folder: { id: string | null; path: string }; n: number; saved?: number; already?: number; split?: SplitDone[]; leftOut?: number; back?: MoveGroup[] | null };

const TOP = "__top__";
/** SG2: "Each model's folder" */
const EACH = "__each__";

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
  /** CF1: a character's folder — the Library's person glyph */
  person: (s = 15) => (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="ic">
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M5 19.5c1.2-3.4 3.9-5 7-5s5.8 1.6 7 5" />
    </svg>
  ),
  /** the bookmark (Save to…, the tile's mark) */
  bookmark: (s = 13, fill = false) => (
    <svg width={s} height={s} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" aria-hidden="true">
      <path d="M6.5 3.5h11v17l-5.5-4-5.5 4z" />
    </svg>
  ),
  /** RV1: Recently saved */
  clock: (s = 13) => (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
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
  /** the Trash (the tree's row, the Feed's Move to Trash) */
  trash: (s = 15) => (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="ic">
      <path d="M4.5 7h15 M9.5 7V4.5h5V7 M6.5 7l1 12.5h9l1-12.5 M10 10.5v6 M14 10.5v6" />
    </svg>
  ),
  /** Restore (the arrow back) */
  restore: (s = 14) => (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4.5 9.5h10a5 5 0 0 1 0 10H9 M8 5.5l-3.5 4 3.5 4" />
    </svg>
  ),
};

export default function SavePicker({ mode, anchor, phone, noteFirst = false, onClose, onDone }: {
  mode: PickerMode;
  /** SN1: opened to write the note (the cursor starts there) */
  noteFirst?: boolean;
  /** the button that opened it (desktop placement); null = centred */
  anchor: DOMRect | null;
  phone: boolean;
  onClose: () => void;
  onDone: (d: PickerDone) => void;
}) {
  // SV1 audit: the folder list read again as the picker opens (de-duplicated) — a folder made elsewhere is offered
  const t = useSavedTree({ fresh: true });
  // This picture (the default) · Whole post
  const [whole, setWhole] = useState(false);
  const slide = mode.kind === "save" ? (mode.slide ?? null) : null;
  const ids = mode.kind === "folder" || mode.kind === "upload" ? [] : mode.kind === "move" ? [...new Set(mode.groups.flatMap((g) => g.ids))] : slide ? [whole ? slide.post : pictureRef(slide.post, slide.index)] : mode.ids;
  const outs = mode.kind === "folder" || mode.kind === "upload" ? [] : mode.kind === "move" ? [...new Set(mode.groups.flatMap((g) => g.outputs ?? []))] : (mode.outputs ?? []);
  const n = mode.kind === "upload" ? mode.n : ids.length + outs.length;
  const idsKey = `${ids.join(",")}|${outs.join(",")}`;
  const [q, setQ] = useState("");
  // null / undefined = as the picker opened: the start folder's branch open, the start folder picked
  const [opened, setOpen] = useState<ReadonlySet<string> | null>(null);
  const [picked, setSel] = useState<string | null | undefined>(undefined);
  // the holding read for the ids it was asked for (the switch changes them — a stale read never shows)
  const [held, setHeld] = useState<{ key: string; h: Record<string, number> }>({ key: "", h: {} });
  const holding = held.key === idsKey ? held.h : {};
  const [busy, setBusy] = useState(false);
  // SN1: the note goes with Trending content only (our own outputs are already made)
  const note = useNoteDraft(NO_NOTE);
  const { picking, setPicking } = note;
  const takesNote = mode.kind === "save" && ids.length > 0;
  const [error, setError] = useState<string | null>(null);
  // SG1: the outputs' characters, read as the picker opens; the question while it is asked
  const guardFacts = useGuardFacts(outs);
  const [guard, setGuard] = useState<SaveGuard | null>(null);
  // the folder that question is about (SG2: the row picked by default may change while the facts are awaited)
  const [guardTo, setGuardTo] = useState("");
  // SG2: the same facts, for "Each model's folder" (kept with the ids they were read for, as `held`)
  const several = mode.kind === "save" && !ids.length && outs.length > 1;
  const [facts, setFacts] = useState<{ key: string; f: GuardFacts | null }>({ key: "", f: null });

  useEffect(() => {
    if (!several) return;
    let on = true;
    void guardFacts().then((f) => on && setFacts({ key: idsKey, f }));
    return () => {
      on = false;
    };
  }, [several, guardFacts, idsKey]);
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
      // SG1: while the guard asks, Esc is its Cancel (back to this list), not this picker's
      if (e.key !== "Escape" || e.defaultPrevented || guard) return;
      e.preventDefault();
      e.stopPropagation();
      if (picking) setPicking(false);
      else onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose, guard, picking, setPicking]);

  // SS3: the start folder — `id` when it is there, else the deepest folder that is (`parent`) and the names below it.
  // CF1: her folder (the start folder's top) leads the tree
  const home = mode.kind === "save" ? (mode.home ?? null) : null;
  const needAll = mode.kind === "save" && !!mode.needAll;
  const tree: SavedFolderNode[] = useMemo(() => leadFirst(t.folders ?? [], home), [t.folders, home]);
  const homeAt = useMemo(() => (t.folders ? homeAtOf(tree, home) : null), [t.folders, tree, home]);
  const homeOpen = useMemo<ReadonlySet<string>>(() => new Set(homeOpenOf(tree, homeAt)), [tree, homeAt]);
  const open = opened ?? homeOpen;
  // SP3 (2026-12-03 — the owner: "when we want to save, just display the folders we already have"): the start folder is
  // picked only when it is there; a missing one is never offered (no New row, no folder made on Save)
  // SG2: the outputs by model (null = not several models, or not read yet) — its row is picked first
  const split = useMemo<SaveSplit | null>(() => {
    const f = several && facts.key === idsKey ? facts.f : null;
    const s = f && t.folders ? saveSplitOf({ tree: t.folders, items: f.items, names: f.names }) : null;
    return s && needAll && s.left.length ? null : s;
  }, [several, facts, idsKey, t.folders, needAll]);
  const each = split && !q.trim() ? split : null;
  const sel = picked === undefined ? (split ? EACH : (homeAt?.id ?? null)) : picked;
  // the moved items' own folder is "already here" for a move
  const one = mode.kind === "move" && mode.groups.length === 1 ? mode.groups[0].from : null;
  const hold = one ? { ...holding, [one]: Math.max(holding[one] ?? 0, n) } : holding;
  const rows = pickerRowsOf(tree, { q, open, holding: hold, n, exclude: mode.kind === "folder" ? mode.id : null });
  const selRow = rows.find((r) => r.id === sel);
  // SN1: a folder that already holds it can be picked once there is a note: the note goes to the save that is there
  const noteOnly = takesNote && !!note.text();
  const canAct = sel === EACH ? !!each : mode.kind === "folder" ? sel === TOP || (!!selRow && !selRow.disabled) : !!selRow && (!selRow.already || noteOnly);

  const toggle = (id: string) =>
    setOpen((o) => {
      const n = new Set(o ?? homeOpen);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  /** a folder's path (the answer's fallback) — SG1's "instead" folder may be off the shown rows */
  const pathOf = (id: string): string => findNode(t.folders ?? [], id)?.path ?? "";
  /** the write into `to` (the folder picked, or SG1's "instead" folder) */
  const write = async (to: string) => {
    setBusy(true);
    setError(null);
    try {
      if (mode.kind === "save") {
        // the reels with the For character; the outputs with their own
        const a = ids.length ? await saveToFolder(to, ids, mode.characterId, takesNote ? note.text() : null) : null;
        const b = outs.length ? await saveOutputsToFolder(to, outs) : null;
        const folder = (a ?? b)?.folder ?? { id: to, path: pathOf(to) };
        onDone({ folder, n: (a ? a.saved + a.already : 0) + (b ? b.saved + b.already : 0), saved: (a?.saved ?? 0) + (b?.saved ?? 0) });
      } else if (mode.kind === "upload") {
        onDone({ folder: { id: to, path: pathOf(to) }, n: mode.n });
      } else if (mode.kind === "move") {
        const r = await moveSavedGroups(mode.groups, to);
        onDone({ folder: r.folder ?? { id: to, path: pathOf(to) }, n: r.moved + r.already, already: r.already, back: r.back });
      } else {
        const r = await moveSavedFolder(mode.id, to === TOP ? null : to);
        onDone({ folder: { id: r.id, path: r.path }, n: 1 });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  /** SG2: each model's outputs into her folder, one after the other; one that fails stops there, the picker stays open
   *  (Save again is safe: an output already in its folder is not saved twice) */
  const writeEach = async (s: SaveSplit) => {
    setBusy(true);
    setError(null);
    try {
      const done: SplitDone[] = [];
      let saved = 0;
      for (const g of s.groups) {
        const r = await saveOutputsToFolder(g.folderId, g.ids);
        saved += r.saved;
        const missing = new Set(r.missing);
        const ids = g.ids.filter((id) => !missing.has(id));
        if (ids.length) done.push({ folder: r.folder, name: g.character.name, ids });
      }
      onDone({ folder: { id: null, path: SAVE_SPLIT_COPY.path(done.length) }, n: done.reduce((k, d) => k + d.ids.length, 0), saved, split: done, leftOut: s.left.length });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  /** SG1: the question to ask before writing into `to`, or null (no output made for another character goes there) */
  const guardOf = async (to: string): Promise<SaveGuard | null> => {
    if (mode.kind === "folder" || mode.kind === "upload" || !outs.length) return null;
    const facts = await guardFacts();
    if (!facts) return null;
    const items: GuardItem[] = mode.kind === "move" ? moveGuardItems(mode.groups, facts.items) : facts.items;
    return saveGuardOf({ op: mode.kind, folderId: to, tree: t.folders ?? [], items, others: ids.length, names: facts.names });
  };

  const act = async () => {
    if (!canAct || busy || guard || note.drop.busy) return;
    if (sel === EACH) return writeEach(each!);
    const to = sel!;
    setBusy(true);
    const g = await guardOf(to).catch(() => null);
    if (g) {
      setBusy(false);
      setGuard(g);
      setGuardTo(to);
      return;
    }
    await write(to);
  };

  /** SG1: the guard's answer — Cancel = back to the list, nothing written */
  const onGuard = (a: GuardAnswer) => {
    const g = guard;
    setGuard(null);
    if (!g || !a) return;
    void write(a === "instead" && g.instead ? g.instead.folderId : guardTo);
  };

  const title = mode.kind === "upload" ? UPLOAD_COPY.pickerTitle : mode.kind === "save" ? SAVED_COPY.pickerTitle : SAVED_COPY.pickerMoveTitle;
  const verb = mode.kind === "upload" ? UPLOAD_COPY.pickerVerb : mode.kind === "save" ? SAVED_COPY.save : SAVED_COPY.moveHere;
  // the switch on a post's slide (the Type filter's seg)
  const sw = slide && (
    <Seg
      phone={phone}
      label={SAVED_COPY.pictureSwitch}
      opts={[{ key: "picture", label: SAVED_COPY.thisPicture }, { key: "post", label: SAVED_COPY.wholePost }]}
      value={whole ? "post" : "picture"}
      onPick={(k) => setWhole(k === "post")}
    />
  );
  const body = takesNote && picking && mode.kind === "save" ? (
    <OutfitPane d={note} phone={phone} characterId={mode.characterId} />
  ) : (
    <div className={`svd-picker${phone ? " ph" : ""}`} data-save-picker={mode.kind} data-picture-switch={slide ? (whole ? "post" : "picture") : undefined}>
      {!phone && (
        <div className="hd">
          <span className="t">{title}</span>
          {n > 1 && <span className="n">{mode.kind === "upload" ? UPLOAD_COPY.files(n) : SAVED_COPY.countLine(ids.length, outs.length)}</span>}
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
        {each && (
          <div className={`rw each${sel === EACH ? " on" : ""}`} data-folder-row="each">
            <button type="button" role="option" aria-selected={sel === EACH} className="pk" title={`${SAVE_SPLIT_COPY.tip}\n${SAVE_SPLIT_COPY.line(splitNamed(each))}`} onClick={() => setSel(EACH)}>
              {Glyph.person(phone ? 17 : 15)}
              <span className="tx">
                <span className="nm">{SAVE_SPLIT_COPY.name}</span>
                <span className="sp">{SAVE_SPLIT_COPY.line(splitNamed(each))}</span>
                {each.left.length > 0 && <span className="sp">{SAVE_SPLIT_COPY.left(each.left.length)}</span>}
              </span>
            </button>
          </div>
        )}
        {rows.map((r) => (
          <div key={r.id} className={`rw${sel === r.id ? " on" : ""}${(r.already && !noteOnly) || r.disabled ? " off" : ""}`} style={{ paddingLeft: 4 + (r.level - 1) * 16 }} data-folder-row={r.id}>
            <button type="button" className="cv" aria-label={r.kids ? (r.open ? `Close ${r.name}` : `Open ${r.name}`) : undefined} tabIndex={r.kids ? 0 : -1} onClick={() => r.kids && toggle(r.id)}>
              {r.kids && Glyph.chevron(r.open)}
            </button>
            <button type="button" role="option" aria-selected={sel === r.id} aria-disabled={(r.already && !noteOnly) || r.disabled || undefined} className="pk" onClick={() => !r.disabled && setSel(r.id)}>
              {r.her ? Glyph.person(phone ? 17 : 15) : Glyph.folder(phone ? 17 : 15)}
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
      </div>
      {takesNote && <NoteField d={note} phone={phone} big={noteFirst} />}
      <div className="ft">
        <span className="er" role={error ? "alert" : undefined}>
          {error}
        </span>
        {!phone && (
          <button type="button" className="svd-ol" onClick={onClose}>
            Cancel
          </button>
        )}
        <button type="button" className="svd-pri" aria-disabled={!canAct || busy || !!note.drop.busy} onClick={() => void act()} data-picker-go>
          {verb}
        </button>
      </div>
    </div>
  );

  if (phone)
    return (
      <>
        <Sheet title={note.picking ? NOTE_COPY.pickOutfit : title} {...(note.picking ? { done: NOTE_COPY.back, onClose: () => note.setPicking(false) } : { onClose })} tall>
          {body}
        </Sheet>
        {guard && <SaveGuardDialog guard={guard} onAnswer={onGuard} />}
      </>
    );
  if (typeof document === "undefined") return null;
  const W = 320;
  // the note and the outfit take their own room: the folders keep theirs
  const H = Math.min(takesNote ? 530 : 440, window.innerHeight - 16);
  const left = anchor ? Math.max(8, Math.min(anchor.left, window.innerWidth - W - 8)) : Math.round((window.innerWidth - W) / 2);
  const below = anchor ? anchor.bottom + 6 : 120;
  const top = anchor && below + H > window.innerHeight - 8 ? Math.max(8, anchor.top - 6 - H) : below;
  return createPortal(
    <>
      <button type="button" className="svd-pscrim" aria-label="Cancel" onClick={(e) => (e.stopPropagation(), onClose())} />
      <section className="svd-pop hl-pop" role="dialog" aria-label={title} style={{ left, top, width: W, height: H }} onClick={(e) => e.stopPropagation()}>
        {body}
      </section>
      {guard && <SaveGuardDialog guard={guard} onAnswer={onGuard} />}
    </>,
    document.body,
  );
}
