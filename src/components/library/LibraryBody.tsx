"use client";

// The Library's body (LB1, 2026-11-04 — opus5-changes/2026-11-04-library-tab/BRIEF.md §1; docs/LIBRARY.md). The window's
// parts as ONE reusable piece, so the pick window (Library.tsx — openLibrary) and the page (/library, LibraryPage.tsx) draw
// the same folder tree, search, grid, Upload, Manage (Rename · Move to · Remove), New folder and phone parts from one place.
// useLibraryBody(...) holds the state and the writes — moved here from Library.tsx as they were (upload = the presign
// upload into the open folder, three at a time; move = a row update; remove = the ROW only — the file stays in storage:
// originals are sacred) — and returns the parts; each frame places them (the window its modal / sheet exactly as before,
// the page Saved's bands). A hook rather than one component: the window's header holds the body's search, Upload and
// Manage beside its title and Close, the page puts the same controls in its own header line — the frames differ, the
// parts and their logic do not.
// What only the page uses: `nav` (the folder and the search live in its URL), `chipOf` (the ★ chip on a character's
// default), `tick: false` (the open picture is ringed, not ticked), `hint: null` (nothing to pick), `grabEsc: false` (an Esc
// with nothing of the page's open is left alone). The writes (renameItem · moveIds · removeIds) are returned too: the
// page's detail runs them for its one picture. The data (useLibraryData — the pictures, the folders, the characters) is
// read by the frame and handed in (`lib`): the page's ★ chips read the characters' default outfits from it.
// LB3 (2026-11-05 — opus5-changes/2026-11-05-library-characters-lb3/BRIEF.md; docs/LIBRARY.md "The tree, the characters'
// folders and the links (LB3)"): `characterFolders` (the page only — the window passes nothing and keeps its tree, parts and
// markup byte for byte) draws libraryModel.pageTree: the characters' folders first ("Characters" over them; her LINKED
// pictures + her ★ default outfit; a search there searches within her folder), then Everything with Clothing's folders
// hoisted, Backgrounds and Misc. With it: Manage gains Add to… (a menu of the characters — addToRow's tick / toggle) and, in
// a character's folder, "Remove from <name>" in place of Remove (a link is removed, never the picture); the desktop tiles
// drag (one, or the selection it is part of) onto a character's row to link them ("text/x-wardrobe-items" — never "Files",
// so the page's file overlay stays away); an upload — the tile's or a drop's (uploadPictures; the page's drop zone calls
// addFiles) — into Everything / her folder lands in "outfits", and in her folder the new pictures are then linked to her
// (ONE link POST); the list is read once at the end. linkIds (POST /api/wardrobe/links) is returned for the page's detail.
// CH1 (2026-11-05): the Character page's Library section (CharacterFolder.tsx) mounts this body too — `characterFolders` with
// its `nav` fixed on her folder (no tree, no search drawn: the grid, the Upload tile, the file input), `emptyLinked` its line.
// LB4 (2026-11-05 — opus5-changes/2026-11-05-delete-folder-lb4/BRIEF.md; docs/LIBRARY.md "Deleting a folder"; Daniel: "make sure
// i can delete a folder in the library, only if its empty tho"): the page's tree (`characterFolders` — never the window: its
// markup is pinned byte for byte) gives every folder row but Everything, Backgrounds / Misc (the kinds' tops) and the
// characters' a quiet "…" at its right (FolderRowMenu): Delete folder — live only while no picture sits in it or under it
// (canDeleteFolder), else off with its title; a click → the shell's confirm → DELETE /api/wardrobe { folder } → the Library
// read again (the deleted folder open → Everything). The phone's folder buttons have no menu: while an EMPTY folder is open
// the page's sub-header line carries a Delete folder button in place of the count ("0 pictures" — the empty line says it).

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type ReactNode } from "react";
import { confirm } from "@/components/ui/Dialog";
import { toast } from "@/components/ui/feedback";
import { fetchCharacters, type CharacterWithAssets } from "@/lib/characters";
import { invalidate } from "@/lib/clientCache";
import { imageSize } from "@/lib/imageSize";
import { parallel } from "@/lib/parallel";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { uploadFile } from "@/lib/uploadClient";
import {
  LIBRARY_KEY,
  addWardrobeItem,
  canDeleteFolder,
  createLibraryFolder,
  deleteLibraryFolder,
  fetchLibrary,
  isFixedFolder,
  kindOfFolder,
  librarySlug,
  linkWardrobeItems,
  moveWardrobeItem,
  normalizeFolder,
  removeWardrobeItem,
  wardrobeScope,
  type WardrobeFolderRow,
  type WardrobeItem,
  type WardrobeItemLinks,
} from "@/lib/wardrobe";
import {
  LIB_COPY,
  addToRow,
  characterIdOf,
  characterPictures,
  folderLabel,
  folderPictures,
  headingOf,
  isCurrent,
  isLinked,
  libraryTree,
  manageLive,
  newFolderPath,
  openFolderOf,
  pageFolderWords,
  pageHeadingOf,
  pageManageLive,
  pageMoveTree,
  pageNewFolderPath,
  pagePhoneParts,
  pageTree,
  pageUploadCaptionOf,
  pageUploadFolderOf,
  phoneFolderParts,
  searchPictures,
  uploadCaptionOf,
  uploadFolderOf,
  type LibCharacter,
  type LibFolder,
} from "./libraryModel";

export const cls = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(" ");
export const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

// ── icons (Library.dc.html / P-Library.dc.html, verbatim paths) ──
export const Ic = {
  search: (s = 13) => (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={s > 13 ? 2 : 2.2} strokeLinecap="round" aria-hidden="true">
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </svg>
  ),
  upload: (s = 13) => (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 20V9 M7 14l5-5 5 5 M5 4h14" />
    </svg>
  ),
  close: (s = 14) => (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M6 6l12 12 M18 6L6 18" />
    </svg>
  ),
  folder: () => (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true" className="ic">
      <path d="M3.5 6.5h6l2 2h9v10h-17z" />
    </svg>
  ),
  agent: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" role="img" aria-label={LIB_COPY.agentFolder} className="ic">
      <path d="M11 3.5l1.9 5.1 5.1 1.9-5.1 1.9L11 17.5l-1.9-5.1L4 10.5l5.1-1.9z M18 14.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" />
    </svg>
  ),
  all: () => (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true" className="ic">
      <path d="M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M13 13h7v7h-7z" />
    </svg>
  ),
  plus: (s = 14, w = 2) => (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" aria-hidden="true">
      <path d="M12 5v14 M5 12h14" />
    </svg>
  ),
  tick: (s = 11) => (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  ),
  hanger: () => (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9.6 6.2a2.4 2.4 0 1 1 3.4 2.2c-.6.3-1 .8-1 1.5V11 M12 11l-9 6.5h18z" />
    </svg>
  ),
  chev: () => (
    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 9l6 6 6-6" />
    </svg>
  ),
  /** LB4: a folder row's "…" (the page's tree; = the Character page's References "…") */
  more: () => (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="5" cy="12" r="1.8" />
      <circle cx="12" cy="12" r="1.8" />
      <circle cx="19" cy="12" r="1.8" />
    </svg>
  ),
  /** LB3: a character's folder (the page's tree) */
  person: () => (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="ic">
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M5 19.5c1.2-3.4 3.9-5 7-5s5.8 1.6 7 5" />
    </svg>
  ),
};

/** LB3: what a tile dragged onto a character's row carries (the picture ids, one a line). Never "Files": the page's file
 *  overlay reacts to files only. */
export const LIB_DRAG_TYPE = "text/x-wardrobe-items";

/** LB3: one picture of an upload — the file and its object URL (the tile's preview; its size is read from it). */
export type UploadEntry = { file: File; preview: string };
/** LB3: the upload's work, the Upload tile's and a drop's alike: each picture's size (read from its preview), the presign
 *  upload with the Library's scope for the folder's kind, POST /api/wardrobe (last in `folder`) — three at a time; then, for
 *  a character's folder (`characterId`), ONE link POST for the pictures added. Never throws: → the pictures added (in the
 *  batch's order), the failures in words ("name: why"), the link's error (null = linked, or nothing to link). */
export async function uploadPictures<E extends UploadEntry>(
  batch: readonly E[],
  into: { folder: string; characterId: string | null },
  onEach?: (e: E) => void,
): Promise<{ added: WardrobeItem[]; failed: string[]; linkError: string | null }> {
  const kind = kindOfFolder(into.folder);
  const slots: (WardrobeItem | null)[] = batch.map(() => null);
  const failed: string[] = [];
  await parallel(batch, 3, async (e, i) => {
    try {
      const size = await imageSize(e.preview);
      const url = await uploadFile(e.file, { scope: wardrobeScope(kind) });
      slots[i] = await addWardrobeItem({ kind, folder: into.folder, url, name: e.file.name, width: size?.w ?? null, height: size?.h ?? null });
    } catch (err) {
      failed.push(`${e.file.name}: ${errText(err)}`);
    } finally {
      onEach?.(e);
    }
  });
  const added = slots.filter((x): x is WardrobeItem => !!x);
  let linkError: string | null = null;
  if (into.characterId && added.length) {
    try {
      await linkWardrobeItems(
        added.map((it) => it.id),
        into.characterId,
        true,
      );
    } catch (err) {
      linkError = errText(err);
    }
  }
  return { added, failed, linkError };
}

/** The data a golden starts from instead of the first read (the window's `characters` are names; the page's golden also
 *  gives `roster` — the characters with their default outfits). */
export type LibraryPreload = { items: WardrobeItem[]; folders: WardrobeFolderRow[]; characters: string[]; roster?: LibCharacter[] };

const rosterOf = (cs: readonly CharacterWithAssets[]): LibCharacter[] =>
  cs.map((c) => ({ id: c.id, name: c.name, default_outfit_id: c.default_outfit_id ?? null }));

/** The Library's data: every picture + the folders that exist without pictures, read once and again after a change; the
 *  characters (their names order the tree; the page also reads their default outfits — LB1). LB3: `rosterReady` (the
 *  characters read once — a character's folder in the URL waits for it), `patchLinks` (a link write's answer → the
 *  pictures' `characters`, no read again). */
export function useLibraryData(preload?: LibraryPreload) {
  const [data, setData] = useState<{ items: WardrobeItem[]; folders: WardrobeFolderRow[] } | null>(
    preload ? { items: preload.items, folders: preload.folders } : null,
  );
  const [roster, setRoster] = useState<LibCharacter[]>(
    () => preload?.roster ?? (preload?.characters ?? []).map((name) => ({ id: "", name, default_outfit_id: null })),
  );
  const [rosterReady, setRosterReady] = useState(!!preload?.roster);
  const chars = useMemo(() => roster.map((c) => c.name), [roster]);
  const seq = useRef(0);
  const refresh = useCallback(async (fresh = false) => {
    const my = ++seq.current;
    if (fresh) invalidate(LIBRARY_KEY);
    try {
      const d = await fetchLibrary();
      if (my === seq.current) setData(d);
    } catch (e) {
      if (my === seq.current) setData((x) => x ?? { items: [], folders: [] });
      toast({ title: "The Library could not be read", detail: errText(e) });
    }
  }, []);
  /** the characters again (the page, after a write that can change a default) */
  const readRoster = useCallback(() => {
    fetchCharacters()
      .then((cs) => setRoster(rosterOf(cs)))
      .catch(() => {})
      .finally(() => setRosterReady(true));
  }, []);
  /** LB3: a link write's answer → those pictures' `characters` (the list is not read again) */
  const patchLinks = useCallback((links: readonly WardrobeItemLinks[]) => {
    const next = new Map(links.map((l) => [l.id, l.characters]));
    setData((d) => (d ? { ...d, items: d.items.map((it) => (next.has(it.id) ? { ...it, characters: [...(next.get(it.id) ?? [])] } : it)) } : d));
  }, []);
  useEffect(() => {
    queueMicrotask(() => void refresh());
    readRoster();
  }, [refresh, readRoster]);
  return { data, chars, roster, setRoster, rosterReady, refresh, readRoster, patchLinks };
}

type Up = { total: number; done: number; previews: { uid: number; url: string }[] };

/** The page's folder and search, kept in its URL: `go` writes the parts given (a folder pushes; the search alone rewrites). */
export type LibraryNav = { folder: string | null; q: string; go: (next: { folder?: string | null; q?: string }) => void };

export type LibraryData = ReturnType<typeof useLibraryData>;

export type LibraryBodyOptions = {
  phone: boolean;
  /** the data (useLibraryData — the frame reads it first: the page's ★ chips need the characters) */
  lib: LibraryData;
  /** the window: the folder to open in (absent or unknown → the current pick's folder, else "outfits") */
  want?: string;
  /** the ringed picture: an item's id or URL; null = None is the current pick; absent = nothing */
  current?: string | null;
  /** the None tile (the window's pick; the page has none) */
  none: boolean;
  /** a click on a picture (or None — null) outside Manage: the window picks and closes, the page opens the detail */
  onTile: (it: WardrobeItem | null) => void;
  /** Esc after the body's own layers (a rename, the Move-to menu, a new-folder field): true = it closed something */
  onEscape: () => boolean;
  /** take every Esc (the window: the page under it never sees one); false = only one that closed something */
  grabEsc: boolean;
  /** after the Library changed here (an upload, a move, a rename, a removal, a new folder) */
  onChange?: () => void;
  /** the page: the folder and the search from its URL (absent = the window's own state) */
  nav?: LibraryNav;
  /** the page: a tile's chip ("★ Elena"), null = none */
  chipOf?: (it: WardrobeItem) => string | null;
  /** the current pick's tick (default true; the page rings its open picture without one) */
  tick?: boolean;
  /** LB3 — the page: the characters' folders first, then Everything (pageTree), and the links' parts (see the header).
   *  Absent = the window's tree and parts, exactly as before. */
  characterFolders?: boolean;
  /** LB3 (the golden): Manage on at first with these pictures selected, the Add to… menu open; LB4: this folder row's menu open */
  start?: { manage?: boolean; sel?: readonly string[]; addOpen?: boolean; folderMenu?: string };
  /** CH1: a character's empty folder's line (the Character page's section says its own); absent = LIB_COPY.nothingLinked */
  emptyLinked?: string;
};

export function useLibraryBody(o: LibraryBodyOptions) {
  const { phone, lib, want, current, none, nav, chipOf, tick = true } = o;
  const { data, chars, refresh, roster, rosterReady } = lib;
  const items = useMemo(() => data?.items ?? [], [data]);
  const tree = useMemo(() => libraryTree(items, data?.folders ?? [], chars), [items, data, chars]);
  // LB3: the page's tree (null = the window's)
  const view = useMemo(() => (o.characterFolders ? pageTree(items, data?.folders ?? [], roster) : null), [o.characterFolders, items, data, roster]);
  const known = (p: string): boolean =>
    view
      ? view.folders.some((f) => f.path === p) || view.characters.some((f) => f.path === p) || (!rosterReady && characterIdOf(p) !== null)
      : tree.some((f) => f.path === p);
  // the open folder: null = Everything; undefined = not chosen yet (the first read decides — openFolderOf). The page's comes
  // from its URL: a folder the tree does not have (once read) is Everything.
  const [chosen, setChosen] = useState<string | null | undefined>(undefined);
  const [qState, setQState] = useState("");
  const folder = nav
    ? nav.folder !== null && data && !known(nav.folder)
      ? null
      : nav.folder
    : chosen === undefined
      ? data
        ? openFolderOf(tree, items, want, current)
        : null
      : chosen;
  const q = nav ? nav.q : qState;
  const setQ = (v: string) => (nav ? nav.go({ q: v }) : setQState(v));
  const [manage, setManage] = useState(!!o.start?.manage);
  const [sel, setSel] = useState<ReadonlySet<string>>(() => new Set(o.start?.sel ?? []));
  const [renaming, setRenaming] = useState<{ id: string; draft: string } | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  // LB3: Manage's Add to… menu (the page)
  const [addOpen, setAddOpen] = useState(!!o.start?.addOpen);
  const [newFolder, setNewFolder] = useState<string | null>(null);
  const [up, setUp] = useState<Up | null>(null);
  const [busy, setBusy] = useState(false);
  // LB3: the character row a tile is dragged over (its path)
  const [over, setOver] = useState<string | null>(null);
  // LB4: the folder row whose "…" menu is open (the page), and where it sits (fixed, at the "…"; absent = not measured)
  const [folderMenu, setFolderMenu] = useState<{ path: string; at?: MenuAt } | null>(() => (o.start?.folderMenu ? { path: o.start.folderMenu } : null));
  const dragIds = useRef<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const uid = useRef(0);
  const state = useRef({ renaming, moveOpen, addOpen, newFolder, folderMenu: !!folderMenu });
  const esc = useRef({ onEscape: o.onEscape, grab: o.grabEsc });
  useEffect(() => {
    state.current = { renaming, moveOpen, addOpen, newFolder, folderMenu: !!folderMenu };
    esc.current = { onEscape: o.onEscape, grab: o.grabEsc };
  });

  const searching = q.trim().length > 0;
  // LB3: the open character's folder (the page), and one in the URL whose character is not read yet
  const charFolder = view ? (roster.find((c) => !!c.id && characterIdOf(folder) === c.id) ?? null) : null;
  const pendingChar = !!view && !charFolder && characterIdOf(folder) !== null;
  const shown = useMemo(() => {
    if (charFolder) {
      const mine = characterPictures(items, charFolder);
      return searchPictures(mine, q) ?? mine; // a search in her folder searches within it
    }
    if (pendingChar) return [];
    return searchPictures(items, q) ?? folderPictures(items, folder);
  }, [items, q, folder, charFolder, pendingChar]);
  const heading = view ? pageHeadingOf(folder, q, roster) : headingOf(folder, q);
  const live = manageLive(sel.size);
  const selItems = items.filter((x) => sel.has(x.id));
  const pageLive = pageManageLive(selItems, charFolder);
  const showNone = none && !manage && !searching;
  const empty = shown.length === 0;

  // Esc (capture: the page under the window never sees it): a rename, the Move-to menu, a new-folder field first, then the
  // frame's own (the window closes; the page closes its detail)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (document.querySelector(".rs-modal-ov")) return; // a confirm owns its Esc
      const s = state.current;
      const own = !!s.renaming || s.moveOpen || s.addOpen || s.folderMenu || s.newFolder !== null;
      if (own || esc.current.grab) {
        e.preventDefault();
        e.stopPropagation();
      }
      if (s.renaming) setRenaming(null);
      else if (s.moveOpen) setMoveOpen(false);
      else if (s.addOpen) setAddOpen(false);
      else if (s.folderMenu) setFolderMenu(null);
      else if (s.newFolder !== null) setNewFolder(null);
      else if (esc.current.onEscape()) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const changed = async () => {
    await refresh(true);
    o.onChange?.();
  };

  const openFolder = (path: string | null) => {
    // CHANGES §7 "Behaviour": opening a folder clears the search
    if (nav) nav.go({ folder: path, q: "" });
    else {
      setChosen(path);
      setQState("");
    }
    setMoveOpen(false);
    setAddOpen(false);
    setFolderMenu(null);
  };

  const pick = (it: WardrobeItem | null) => {
    if (manage) return;
    o.onTile(it);
  };

  const toggle = (id: string) =>
    setSel((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const toggleManage = () => {
    setManage((m) => !m);
    setSel(new Set()); // Manage and Done both clear the selection
    setRenaming(null);
    setMoveOpen(false);
    setAddOpen(false);
  };

  // ── writes (the old wardrobe finder's logic, kept) ──
  /** Upload pictures into the open folder (the Upload tile, the file dialog; LB3: the page's drop zone too) — pictures only
   *  (the rest skipped, one toast); LB3, the page: Everything / a character's folder → "outfits", in her folder then linked
   *  to her (uploadPictures). The list is read once at the end. */
  async function addFiles(files: File[]) {
    const pics = files.filter((f) => f.type.startsWith("image/"));
    if (pics.length < files.length) toast({ title: LIB_COPY.picturesOnly, detail: `${files.length - pics.length} skipped` });
    if (!pics.length) return;
    const into = view ? pageUploadFolderOf(folder) : uploadFolderOf(folder);
    const linkTo = charFolder;
    if (nav) {
      // the new pictures land in the folder: show it (the page: one URL write). LB3: the page's Everything and a
      // character's folder show them where they are — only the search is cleared
      const toInto = !view && folder === null;
      if (searching || toInto) nav.go({ ...(toInto ? { folder: into } : {}), ...(searching ? { q: "" } : {}) });
    } else {
      if (searching) setQState(""); // the new pictures land in the folder: show it
      if (chosen === undefined || chosen === null) setChosen(into);
    }
    const batch = pics.map((file) => ({ file, uid: ++uid.current, preview: URL.createObjectURL(file) }));
    setUp((u) => ({
      total: (u?.total ?? 0) + batch.length,
      done: u?.done ?? 0,
      previews: [...(u?.previews ?? []), ...batch.map((b) => ({ uid: b.uid, url: b.preview }))],
    }));
    const out = await uploadPictures(batch, { folder: into, characterId: linkTo?.id ?? null }, ({ uid: id }) =>
      setUp((u) => (u ? { ...u, done: u.done + 1, previews: u.previews.filter((p) => p.uid !== id) } : u)),
    );
    await changed();
    setUp((u) => (u && u.done >= u.total ? null : u));
    for (const b of batch) URL.revokeObjectURL(b.preview);
    if (out.failed.length) toast({ title: "Upload failed", detail: out.failed.join(" · ") });
    if (out.linkError) toast({ title: LIB_COPY.linkFailed, detail: out.linkError });
  }

  /** LB3: link (`on`) or unlink pictures and a character — POST /api/wardrobe/links; the answer patches the pictures' links
   *  (no read again). Unlinking sends only the pictures linked to her (a default outfit alone has no link). → the ids
   *  written, or null (nothing to write, or the write failed — a toast in words: the 503's "not set up yet" among them). */
  async function linkIds(pick: readonly string[], c: LibCharacter, on: boolean): Promise<string[] | null> {
    const ids = [...new Set(pick)].filter((id) => {
      const it = items.find((x) => x.id === id);
      return !!it && (on || isLinked(it, c));
    });
    if (!ids.length || !c.id) return null;
    setBusy(true);
    try {
      lib.patchLinks(await linkWardrobeItems(ids, c.id, on));
      toast({ kind: "ok", title: on ? LIB_COPY.linkedTo(ids.length, c.name) : LIB_COPY.unlinkedFrom(ids.length, c.name) });
      return ids;
    } catch (e) {
      toast({ title: LIB_COPY.linkFailed, detail: errText(e) });
      return null;
    } finally {
      setBusy(false);
    }
  }

  /** LB3: Manage's "Remove from <name>" in her folder — the selection's links to her go (the pictures stay in Everything). */
  async function unlinkSel() {
    if (!charFolder) return;
    const gone = await linkIds([...sel], charFolder, false);
    if (gone) setSel((s) => new Set([...s].filter((x) => !gone.includes(x))));
  }

  /** LB3: a tile's drag (the page, desktop): the picture — or the whole selection when it is part of it — onto a character's
   *  row links them to her. */
  const dragTile = (id: string, e: DragEvent<HTMLElement>) => {
    const ids = manage && sel.has(id) ? [...sel] : [id];
    dragIds.current = ids;
    e.dataTransfer.setData(LIB_DRAG_TYPE, ids.join("\n"));
    e.dataTransfer.effectAllowed = "copy";
  };
  const dragTiles = !!view && !phone;
  /** LB3: a character's row as a drop target for dragged tiles (a hover state while one is over it) */
  const dropOn = (f: LibFolder): TreeRowDrop | undefined => {
    const c = f.character ? roster.find((x) => x.id === f.character) : undefined;
    if (!c || phone) return undefined;
    const ours = (e: DragEvent) => Array.from(e.dataTransfer.types).includes(LIB_DRAG_TYPE);
    return {
      onDragOver: (e) => {
        if (!ours(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        setOver(f.path);
      },
      onDragLeave: () => setOver((x) => (x === f.path ? null : x)),
      onDrop: (e) => {
        if (!ours(e)) return;
        e.preventDefault();
        setOver(null);
        const raw = e.dataTransfer.getData(LIB_DRAG_TYPE);
        void linkIds(raw ? raw.split("\n").filter(Boolean) : dragIds.current, c, true);
      },
    };
  };

  /** Rename one picture (its name — the Library's slug); an empty or unchanged name does nothing. */
  async function renameItem(id: string, draft: string) {
    const it = items.find((x) => x.id === id);
    const name = draft.trim();
    if (!it || !name || name === librarySlug(it)) return;
    setBusy(true);
    try {
      await moveWardrobeItem(it.id, { name });
      await changed();
    } catch (e) {
      toast({ title: `${librarySlug(it)} could not be renamed`, detail: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  async function saveRename() {
    const r = renaming;
    if (!r) return;
    setRenaming(null);
    await renameItem(r.id, r.draft);
  }

  /** Move pictures into a folder (ONE folder per picture: Move to moves it); the ones already there are left alone. */
  async function moveIds(pick: readonly string[], path: string) {
    const ids = pick.filter((id) => {
      const it = items.find((x) => x.id === id);
      return it && (normalizeFolder(it.folder) ?? it.folder) !== path;
    });
    if (!ids.length) return;
    setBusy(true);
    const failed: string[] = [];
    await parallel(ids, 3, async (id) => {
      try {
        await moveWardrobeItem(id, { folder: path }); // ONE folder per picture: Move to moves it
      } catch (e) {
        failed.push(errText(e));
      }
    });
    await changed();
    setBusy(false);
    if (failed.length) toast({ title: "Some pictures could not be moved", detail: failed[0] });
  }

  async function moveTo(path: string) {
    setMoveOpen(false);
    await moveIds([...sel], path);
  }

  /** Remove pictures from the Library after the confirm (the rows only: the files stay in storage) → the ids removed. */
  async function removeIds(pick: readonly string[]): Promise<string[]> {
    const ids = [...pick];
    if (!ids.length) return [];
    const first = items.find((x) => x.id === ids[0]);
    const ok = await confirm({
      title: LIB_COPY.removeTitle(ids.length, first ? librarySlug(first) : ""),
      body: LIB_COPY.removeBody(ids.length),
      confirmLabel: LIB_COPY.removeOk,
      cancelLabel: LIB_COPY.removeKeep,
      danger: true,
    });
    if (!ok) return [];
    setBusy(true);
    const gone: string[] = [];
    const failed: string[] = [];
    await parallel(ids, 3, async (id) => {
      try {
        await removeWardrobeItem(id); // the row only: the file stays in storage
        gone.push(id);
      } catch (e) {
        failed.push(errText(e));
      }
    });
    setSel((s) => new Set([...s].filter((x) => !gone.includes(x))));
    await changed();
    setBusy(false);
    if (failed.length) toast({ title: "Some pictures could not be removed", detail: failed[0] });
    return gone;
  }

  async function saveNewFolder() {
    const draft = newFolder;
    setNewFolder(null);
    if (draft === null) return;
    const path = view ? pageNewFolderPath(folder, draft) : newFolderPath(folder, draft);
    if (!path) return;
    try {
      await createLibraryFolder(path);
      await changed();
      openFolder(path);
    } catch (e) {
      toast({ title: "The folder could not be made", detail: errText(e) });
    }
  }

  /** LB4: a folder row's "…" (the page): its menu opens at the "…" — under it, or over it near the window's foot — and a second
   *  click closes it. */
  const toggleFolderMenu = (path: string, el: HTMLElement) => {
    if (folderMenu?.path === path) return setFolderMenu(null);
    const r = el.getBoundingClientRect();
    const right = Math.max(8, window.innerWidth - r.right);
    setFolderMenu({ path, at: r.bottom + 60 <= window.innerHeight ? { top: r.bottom + 4, right } : { top: "auto", bottom: window.innerHeight - r.top + 4, right } });
  };

  /** LB4: delete an EMPTY folder after the shell's confirm — DELETE /api/wardrobe { folder } (its wardrobe_folders rows and
   *  those under it; never a picture), then the Library read again; the open folder (or one under it) gone → Everything
   *  opens. A refusal (400 / 409 — a picture landed in it meanwhile) toasts the route's words and reads the Library again. */
  async function deleteFolderAt(f: { path: string; label: string }) {
    setFolderMenu(null);
    if (!data || !canDeleteFolder(f.path, items)) return;
    const ok = await confirm({
      title: LIB_COPY.deleteFolderTitle(f.label),
      body: LIB_COPY.deleteFolderBody,
      confirmLabel: LIB_COPY.deleteFolderOk,
      cancelLabel: LIB_COPY.removeKeep,
      danger: true,
    });
    if (!ok) return;
    const wasOpen = !!folder && (folder === f.path || folder.startsWith(`${f.path}/`));
    setBusy(true);
    try {
      await deleteLibraryFolder(f.path);
      await changed();
      if (wasOpen) openFolder(null);
      toast({ kind: "ok", title: LIB_COPY.folderDeleted1(f.label) });
    } catch (e) {
      toast({ title: LIB_COPY.folderDeleteFailed, detail: errText(e) });
      void refresh(true);
    } finally {
      setBusy(false);
    }
  }
  // LB4, the phone page: the open folder is empty and may go (its buttons have no menu — the sub-header carries the button)
  const phoneDelete = !!view && phone && !!data && !searching && !!folder && canDeleteFolder(folder, items);

  const onFiles = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length) void addFiles(files);
  };
  const browse = () => fileRef.current?.click();

  // ── parts ──
  const searchField = (
    <label className="lib-search">
      {Ic.search(phone ? 17 : 13)}
      <input type="text" aria-label={LIB_COPY.search} placeholder={LIB_COPY.search} value={q} onChange={(e) => setQ(e.target.value)} />
    </label>
  );

  const noneTile = showNone ? (
    <div className="lib-cell" key="none">
      <button type="button" className={cls("lib-tile none", current === null && "cur")} title={LIB_COPY.noneTitle} onClick={() => pick(null)}>
        <span className="pic">
          {Ic.hanger()}
          <span className="lines">
            {LIB_COPY.noneLines[0]}
            <br />
            {LIB_COPY.noneLines[1]}
          </span>
          {current === null && <span className="badge">{Ic.tick(phone ? 12 : 11)}</span>}
        </span>
        <span className="cap ink">{LIB_COPY.noneCaption}</span>
      </button>
    </div>
  ) : null;

  const tiles = shown.map((it) => {
    const slug = librarySlug(it);
    const cur = isCurrent(it, current);
    const on = sel.has(it.id);
    const editing = renaming?.id === it.id;
    const chip = chipOf?.(it) ?? null;
    const img = (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={thumbUrl(it.url, 200)} alt={slug} loading="lazy" decoding="async" draggable={false} onError={thumbFallback} />
    );
    const star = chip ? <span className="star">{chip}</span> : null;
    const caption = editing ? (
      <input
        className="lib-rename"
        autoFocus
        aria-label={LIB_COPY.rename}
        value={renaming?.draft ?? ""}
        onChange={(e) => setRenaming({ id: it.id, draft: e.target.value })}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Enter") void saveRename();
        }}
        onBlur={() => void saveRename()}
      />
    ) : (
      <span className={cls("cap", !manage && cur && "ink")}>{slug}</span>
    );
    if (manage) {
      return (
        <div className="lib-cell" key={it.id}>
          <div
            role="button"
            tabIndex={0}
            className={cls("lib-tile manage", on && "on")}
            aria-pressed={on}
            title={slug}
            data-id={it.id}
            draggable={dragTiles && !editing ? true : undefined}
            onDragStart={dragTiles && !editing ? (e) => dragTile(it.id, e) : undefined}
            onClick={() => !editing && toggle(it.id)}
            onKeyDown={(e) => {
              if (!editing && (e.key === " " || e.key === "Enter")) {
                e.preventDefault();
                toggle(it.id);
              }
            }}
          >
            <span className="pic">
              {img}
              <span className="box">{on && Ic.tick(phone ? 12 : 10)}</span>
              {star}
            </span>
            {caption}
          </div>
        </div>
      );
    }
    return (
      <div className="lib-cell" key={it.id}>
        <button
          type="button"
          className={cls("lib-tile", cur && "cur")}
          title={slug}
          data-id={it.id}
          draggable={dragTiles ? true : undefined}
          onDragStart={dragTiles ? (e) => dragTile(it.id, e) : undefined}
          onClick={() => pick(it)}
        >
          <span className="pic">
            {img}
            {cur && tick && <span className="badge">{Ic.tick(phone ? 12 : 11)}</span>}
            {star}
          </span>
          {caption}
        </button>
      </div>
    );
  });

  const pending = (up?.previews ?? []).map((p) => (
    <div className="lib-cell" key={`up-${p.uid}`}>
      <span className="lib-tile up">
        <span className="pic">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={p.url} alt="" />
        </span>
        <span className="cap">&nbsp;</span>
      </span>
    </div>
  ));

  const uploadTile = (
    <div className="lib-cell" key="upload">
      <button type="button" className="lib-tile add" title={LIB_COPY.uploadTitle} onClick={browse}>
        <span className="pic">
          {Ic.plus(20, 1.8)}
          <span className="w">{up ? LIB_COPY.uploading(up.done, up.total) : LIB_COPY.upload}</span>
        </span>
        <span className="cap faint">{view ? pageUploadCaptionOf(folder, roster) : uploadCaptionOf(folder)}</span>
      </button>
    </div>
  );

  const grid = (
    <div className="lib-gridwrap" data-testid="library-grid">
      <div className="lib-grid">
        {noneTile}
        {tiles}
        {pending}
        {uploadTile}
      </div>
      {data && empty && !pendingChar && (
        <div className="lib-empty">{searching ? LIB_COPY.emptySearch : charFolder ? (o.emptyLinked ?? LIB_COPY.nothingLinked) : LIB_COPY.emptyFolder}</div>
      )}
    </div>
  );

  // LB3: the page's Move to lists Everything (= "outfits") and its children; Manage's Add to… shares the menu's place
  const moveTree = view ? pageMoveTree(view, items) : tree;
  const moveMenu = moveOpen ? (
    <FolderMenu tree={moveTree} onPick={(path) => void moveTo(path)} onClose={() => setMoveOpen(false)} />
  ) : addOpen && view ? (
    <CharacterMenu
      roster={roster}
      rowOf={(c) => addToRow(selItems, c)}
      onPick={(c, link) => {
        setAddOpen(false);
        void linkIds([...sel], c, link);
      }}
      onClose={() => setAddOpen(false)}
    />
  ) : null;

  const actions = (
    <>
      <button
        type="button"
        className="lib-act"
        style={{ opacity: live.rename && !busy ? 1 : 0.35 }}
        disabled={!live.rename || busy}
        onClick={() => {
          const id = [...sel][0];
          const it = items.find((x) => x.id === id);
          if (it) setRenaming({ id, draft: librarySlug(it) });
        }}
      >
        {LIB_COPY.rename}
      </button>
      <button
        type="button"
        className="lib-act move"
        style={{ opacity: live.move && !busy ? 1 : 0.35 }}
        disabled={!live.move || busy}
        aria-expanded={moveOpen}
        onClick={() => {
          setAddOpen(false);
          setMoveOpen((o) => !o);
        }}
      >
        {LIB_COPY.moveTo}
        {Ic.chev()}
      </button>
      {view && (
        <button
          type="button"
          className="lib-act move"
          style={{ opacity: pageLive.addTo && !busy ? 1 : 0.35 }}
          disabled={!pageLive.addTo || busy}
          aria-expanded={addOpen}
          data-add-to=""
          onClick={() => {
            setMoveOpen(false);
            setAddOpen((o) => !o);
          }}
        >
          {LIB_COPY.addTo}
          {Ic.chev()}
        </button>
      )}
      {charFolder ? (
        // LB3: in her folder a link is removed, never the picture
        <button
          type="button"
          className="lib-act"
          style={{ opacity: pageLive.unlink && !busy ? 1 : 0.35 }}
          disabled={!pageLive.unlink || busy}
          data-unlink=""
          onClick={() => void unlinkSel()}
        >
          <span className="lw">{LIB_COPY.removeFrom(charFolder.name)}</span>
        </button>
      ) : (
        <button
          type="button"
          className="lib-act"
          style={{ opacity: live.remove && !busy ? 1 : 0.35 }}
          disabled={!live.remove || busy}
          onClick={() => void removeIds([...sel])}
        >
          {LIB_COPY.remove}
        </button>
      )}
    </>
  );

  const fileInput = <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={onFiles} />;

  /** the desktop tree (Everything, the folders, New folder at the foot); `extra` = the frame's own class */
  const treeNav = (extra?: string) => (
    <nav className={cls("lib-tree", extra)} aria-label={LIB_COPY.folders}>
      <div className="list" onScroll={view ? () => setFolderMenu(null) : undefined}>
        {view ? (
          // LB3, the page: the characters' folders (a search there stays in her folder), then Everything and its children
          <>
            {view.characters.length > 0 && <span className="lib-tgrp">{LIB_COPY.characters}</span>}
            {view.characters.map((f) => (
              <TreeRow key={f.path} f={f} on={folder === f.path} over={over === f.path} drop={dropOn(f)} onClick={() => openFolder(f.path)} />
            ))}
            <TreeRow f={null} on={!searching && folder === null} onClick={() => openFolder(null)} />
            {view.folders.map((f) =>
              isFixedFolder(f.path) ? (
                <TreeRow key={f.path} f={f} on={!searching && folder === f.path} onClick={() => openFolder(f.path)} />
              ) : (
                // LB4: a folder that may be deleted (when empty) carries its "…" — Backgrounds / Misc and the characters do not
                <div key={f.path} className={cls("lib-frw", folderMenu?.path === f.path && "open")}>
                  <TreeRow f={f} on={!searching && folder === f.path} onClick={() => openFolder(f.path)} />
                  <button
                    type="button"
                    className="lib-fmore"
                    title={LIB_COPY.folderMenu}
                    aria-label={`${LIB_COPY.folderMenu} ${f.label}`}
                    aria-haspopup="menu"
                    aria-expanded={folderMenu?.path === f.path}
                    data-folder-menu={f.path}
                    onClick={(e) => toggleFolderMenu(f.path, e.currentTarget)}
                  >
                    {Ic.more()}
                  </button>
                  {folderMenu?.path === f.path && (
                    <FolderRowMenu
                      empty={canDeleteFolder(f.path, items)}
                      busy={busy}
                      at={folderMenu.at}
                      onDelete={() => void deleteFolderAt(f)}
                      onClose={() => setFolderMenu(null)}
                    />
                  )}
                </div>
              ),
            )}
          </>
        ) : (
          <>
            <TreeRow f={null} on={!searching && folder === null} onClick={() => openFolder(null)} />
            {tree.map((f) => (
              <TreeRow key={f.path} f={f} on={!searching && folder === f.path} onClick={() => openFolder(f.path)} />
            ))}
          </>
        )}
      </div>
      {newFolder === null ? (
        <button type="button" className="lib-newf" onClick={() => setNewFolder("")}>
          {Ic.plus()}
          {LIB_COPY.newFolder}
        </button>
      ) : (
        <label className="lib-newf field">
          {Ic.plus()}
          <input
            autoFocus
            aria-label={LIB_COPY.newFolderField}
            placeholder={LIB_COPY.newFolderField}
            value={newFolder}
            onChange={(e) => setNewFolder(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void saveNewFolder();
            }}
            onBlur={() => void saveNewFolder()}
          />
        </label>
      )}
    </nav>
  );

  /** the phone's sideways folder buttons with counts; `extra` = the frame's own class */
  const folderButtons = (extra?: string) => (
    <nav className={cls("lib-fbtns", extra)} aria-label={LIB_COPY.folders}>
      {view?.characters.map((f) => (
        <FolderButton key={f.path} label={f.label} icon={Ic.person()} count={f.count} on={folder === f.path} onClick={() => openFolder(f.path)} />
      ))}
      <FolderButton label={LIB_COPY.everything} icon={Ic.all()} count={items.length} on={!searching && folder === null} onClick={() => openFolder(null)} />
      {(view ? view.folders : tree).map((f) => {
        const parts = view ? pagePhoneParts(f.path) : phoneFolderParts(f.path);
        return (
          <FolderButton
            key={f.path}
            label={
              <>
                {parts.parent && <span className="par">{parts.parent}</span>}
                {parts.leaf}
              </>
            }
            icon={f.agent ? Ic.agent() : Ic.folder()}
            count={f.count}
            on={!searching && folder === f.path}
            onClick={() => openFolder(f.path)}
          />
        );
      })}
    </nav>
  );

  /** the sub-header's line outside Manage: the heading · the count · spacer · the hint (null = none) */
  const subLine = (hint: string | null) => (
    <>
      <span className="h">{heading}</span>
      {data && !phoneDelete && <span className="c tnum">{LIB_COPY.count(shown.length)}</span>}
      <span className="sp" />
      {hint !== null && <span className="hint">{hint}</span>}
      {phoneDelete && folder && (
        // LB4: the phone page, an EMPTY folder open — in place of its "0 pictures" (the line under the grid says it)
        <button type="button" className="lib-btn" disabled={busy} data-folder-delete="" onClick={() => void deleteFolderAt({ path: folder, label: pageFolderWords(folder, roster) })}>
          {LIB_COPY.deleteFolder}
        </button>
      )}
    </>
  );
  const manageLabel = <span className="h tnum">{LIB_COPY.selectLabel(sel.size)}</span>;

  return {
    data,
    items,
    tree,
    /** LB3: the page's tree (null = the window's) and its Move to list */
    view,
    moveTree,
    folder,
    /** LB3: the open character's folder (the page), else null */
    charFolder,
    /** LB3: where an upload / a drop lands, in the page's words ("Everything", "Anna Lush", "gym") */
    uploadWords: view ? pageFolderWords(folder, roster) : folderLabel(uploadFolderOf(folder)),
    q,
    searching,
    shown,
    heading,
    manage,
    sel,
    busy,
    toggleManage,
    openFolder,
    browse,
    addFiles,
    renameItem,
    moveIds,
    removeIds,
    linkIds,
    parts: { searchField, grid, moveMenu, actions, fileInput, treeNav, folderButtons, subLine, manageLabel },
  };
}

export type LibraryBody = ReturnType<typeof useLibraryBody>;

/** LB3: a tree row as a drop target (a character's row on the page — dragged tiles link to her) */
export type TreeRowDrop = { onDragOver: (e: DragEvent) => void; onDragLeave: () => void; onDrop: (e: DragEvent) => void };

export function TreeRow({ f, on, over = false, drop, onClick }: { f: LibFolder | null; on: boolean; over?: boolean; drop?: TreeRowDrop; onClick: () => void }) {
  return (
    <button
      type="button"
      className={cls("lib-frow", on && "on", over && "over")}
      style={{ paddingLeft: 8 + (f?.depth ?? 0) * 18 }}
      aria-current={on ? "true" : undefined}
      data-folder={f?.path ?? ""}
      onClick={onClick}
      onDragOver={drop?.onDragOver}
      onDragLeave={drop?.onDragLeave}
      onDrop={drop?.onDrop}
    >
      {f === null ? Ic.all() : f.character ? Ic.person() : f.agent ? Ic.agent() : Ic.folder()}
      <span className="n">{f === null ? LIB_COPY.everything : f.label}</span>
    </button>
  );
}

export function FolderButton({ label, icon, count, on, onClick }: { label: ReactNode; icon: ReactNode; count: number; on: boolean; onClick: () => void }) {
  return (
    <button type="button" className={cls("lib-fbtn", on && "on")} aria-pressed={on} onClick={onClick}>
      {icon}
      <span className="n">{label}</span>
      {count > 0 && <span className="k tnum">{count}</span>}
    </button>
  );
}

/** LB3 — "Add to…": the characters on the popup glass (the "Default for…" idiom), a tick on the ones the pictures are in
 *  (addToRow); a choice writes the row's `link` (link / unlink). A row whose pictures are all there only as her default
 *  outfit is shown, not a toggle ("Default outfit"). `className` = the frame's (the detail's libp-dmenu look). */
export function CharacterMenu({
  roster,
  rowOf,
  onPick,
  onClose,
  className,
}: {
  roster: readonly LibCharacter[];
  rowOf: (c: LibCharacter) => { on: boolean; locked: boolean; link: boolean };
  onPick: (c: LibCharacter, link: boolean) => void;
  onClose: () => void;
  className?: string;
}) {
  return (
    <>
      <button type="button" className="lib-menu-scrim" aria-label={LIB_COPY.close} onClick={onClose} />
      <div className={cls("lib-menu hl-pop libp-amenu", className)} role="menu" aria-label={LIB_COPY.addTo}>
        {roster
          .filter((c) => !!c.id)
          .map((c) => {
            const r = rowOf(c);
            return (
              <button
                key={c.id}
                type="button"
                role="menuitemcheckbox"
                aria-checked={r.on}
                className={cls("row", r.on && "on")}
                disabled={r.locked}
                title={r.locked ? LIB_COPY.defaultStays(c.name) : undefined}
                data-character={c.id}
                onClick={() => onPick(c, r.link)}
              >
                <span className="st" aria-hidden="true">
                  {r.on ? Ic.tick(10) : null}
                </span>
                <span className="n">{c.name}</span>
                {r.locked && <span className="x">{LIB_COPY.defaultHere}</span>}
              </button>
            );
          })}
      </div>
    </>
  );
}

/** LB4: where a folder row's menu sits — fixed at its "…" (under it; over it near the window's foot). */
export type MenuAt = { top: number | "auto"; bottom?: number; right: number };

/** LB4: a folder row's menu (the page's "…" — not drawn: the popup glass, the tree's 30 px rows, over a transparent scrim):
 *  Delete folder, live only while the folder holds no picture (`empty` — canDeleteFolder), else off with its title. Fixed at
 *  the "…" (`at`; the tree's list scrolls — a scroll closes it). There is no folder rename in the Library: one item. */
export function FolderRowMenu({ empty, busy, at, onDelete, onClose }: { empty: boolean; busy: boolean; at?: MenuAt; onDelete: () => void; onClose: () => void }) {
  return (
    <>
      <button type="button" className="lib-menu-scrim" aria-label={LIB_COPY.close} onClick={onClose} />
      <div className="lib-menu hl-pop lib-fmenu" role="menu" aria-label={LIB_COPY.folderMenu} style={at}>
        <button type="button" role="menuitem" className="row" disabled={!empty || busy} title={empty ? undefined : LIB_COPY.folderNotEmpty} data-folder-delete="" onClick={onDelete}>
          <span className="n">{LIB_COPY.deleteFolder}</span>
        </button>
      </div>
    </>
  );
}

/** The Move to menu (not drawn: the popup glass, 30 px rows like the tree, 18 px a level) over a transparent scrim. */
export function FolderMenu({ tree, onPick, onClose, label = LIB_COPY.moveTo }: { tree: readonly LibFolder[]; onPick: (path: string) => void; onClose: () => void; label?: string }) {
  return (
    <>
      <button type="button" className="lib-menu-scrim" aria-label={LIB_COPY.close} onClick={onClose} />
      <div className="lib-menu hl-pop" role="menu" aria-label={label}>
        {tree.map((f) => (
          <button key={f.path} type="button" role="menuitem" className="row" style={{ paddingLeft: 8 + f.depth * 18 }} onClick={() => onPick(f.path)}>
            {f.agent ? Ic.agent() : Ic.folder()}
            <span className="n">{f.label}</span>
          </button>
        ))}
      </div>
    </>
  );
}
