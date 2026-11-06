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
// LB5 (2026-11-06 — opus5-changes/2026-11-06-library-flat-lb5/BRIEF.md; docs/LIBRARY.md "Flat (LB5)"): ONE tree for every frame
// (libraryModel.libraryTree — the window draws it too): "Characters" over each character (her row = her Clean · Raw · her raw
// folders · Clean · her style folders), then Pictures — the whole Library flat, the kind chips All · Clothing · Backgrounds · Misc
// over its grid (the phone: in the second row of buttons). `characterFolders` is gone; `page` (the Library page) adds what only it
// does: the tiles drag onto ANY of her folder rows (linked / moved there), her Raw / Clean rows' "…" → New folder (an inline
// field under the row), a folder under them "…" → Delete folder (empty only), Add to… in Manage, the phone's New folder / Delete
// folder buttons. Manage: Rename · Tag as (Pictures — one PATCH per picture whose kind differs) or Move to (her folder: HER
// folders, one link POST) · Add to… (the page) · Remove / Remove from <name>. `scope` (her character page): the menus list her
// Clean folders only. An upload lands where the open view says (uploadTargetOf: Pictures → the chip's kind; her folder →
// "outfits" + ONE link POST at its path).
// LB6 (2026-11-06 — opus5-changes/2026-11-06-library-cuts-lb6/BRIEF.md; docs/LIBRARY.md "Cuts and Select (LB6)"): no ★ chip (`chipOf`
// is gone — the default outfit left the Library's UI; the roster carries no default_outfit_id). `select` (the Library page and her
// character page's section — never the pick window, which keeps one click = pick and its Manage) gives the grid Trending's Select mode
// as VT2 made it: no Manage; every tile carries the hover box (desktop, top-left — Trending's checkbox; a click on it enters the mode
// with that picture picked, Space too), the phone's hold (450 ms, useHold) enters it; in the mode a click / a tap toggles (the detail
// does not open) and the box is drawn on every tile; the empty set leaves the mode (Clear, the last one unpicked, Remove …); Esc and
// the bar's Done leave it. The set bar itself is LibrarySelect.tsx (the frames draw it); the body hands it the set, the live rule and
// the verbs (Rename · Tag as / Move to · Add to… — the phone's only — · Remove / Remove from <name>). A selected tile dragged onto one
// of her rows carries the whole selection; the drop leaves the mode. Move to and Remove from leave it too (the set left the view).
// LB6b (2026-11-06 — opus5-changes/2026-11-06-library-drag-ghost-lb6b/BRIEF.md; docs/LIBRARY.md "Cuts and Select (LB6)"): a drag that
// carries MORE than one picture shows a small stack under the cursor (dragGhostOf over libraryModel.dragStackOf — the dragged tile's
// thumbnail in front, two more of the selection behind, the count of the whole selection on a badge) through setDragImage; one picture
// keeps the browser's own ghost. The ghost is plain DOM built on dragstart and removed on the next frame — no state, no re-render.

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { confirm } from "@/components/ui/Dialog";
import { toast } from "@/components/ui/feedback";
import { fetchCharacters, type CharacterWithAssets } from "@/lib/characters";
import { invalidate } from "@/lib/clientCache";
import { imageSize } from "@/lib/imageSize";
import { parallel } from "@/lib/parallel";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { uploadFile } from "@/lib/uploadClient";
import { useHold } from "@/lib/ui/useHold";
import {
  LIBRARY_KEY,
  LIBRARY_TOP,
  WARDROBE_KINDS,
  addWardrobeItem,
  canDeleteFolder,
  createLibraryFolder,
  deleteLibraryFolder,
  fetchLibrary,
  kindOfFolder,
  librarySlug,
  linkWardrobeItems,
  moveWardrobeItem,
  normalizeFolder,
  readCharacterFolder,
  removeWardrobeItem,
  wardrobeScope,
  type WardrobeFolderRow,
  type WardrobeItem,
  type WardrobeItemLinks,
  type WardrobeKind,
} from "@/lib/wardrobe";
import {
  KIND_CHIPS,
  LIB_COPY,
  addToRow,
  characterIdOf,
  dragStackOf,
  folderChoices,
  headingOf,
  isCurrent,
  isLinked,
  kindWord,
  libraryTree,
  linkPathWords,
  manageLive,
  newCharacterFolderPath,
  openCharacterOf,
  openViewOf,
  pageManageLive,
  phoneSubParts,
  searchPictures,
  selectAllOf,
  selectSetOf,
  toRetag,
  uploadCaptionOf,
  uploadTargetOf,
  viewPictures,
  viewWords,
  type DragStack,
  type FolderChoice,
  type LibCharacter,
  type LibFolder,
  type LibView,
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

/** LB6b: the drag image of a drag carrying more than one picture — library.css .lib-drag-ghost: the thumbnails stacked (`--i` = a
 *  thumb's place, 0 = the front; appended back to front so the front paints on top; `--k` = the top one's place, where the badge
 *  sits) and the count of the whole selection on the badge. The caller appends it to the body (off-screen, painted — the browser
 *  snapshots it in setDragImage's wake) and removes it on the next frame. */
export function dragGhostOf(stack: DragStack): HTMLDivElement {
  const ghost = document.createElement("div");
  ghost.className = "lib-drag-ghost";
  ghost.setAttribute("aria-hidden", "true");
  ghost.style.setProperty("--k", String(Math.max(0, stack.thumbs.length - 1)));
  for (let i = stack.thumbs.length - 1; i >= 0; i--) {
    const t = document.createElement("div");
    t.className = "t";
    t.style.setProperty("--i", String(i));
    const img = document.createElement("img");
    img.alt = "";
    img.decoding = "sync";
    img.draggable = false;
    img.src = stack.thumbs[i];
    t.appendChild(img);
    ghost.appendChild(t);
  }
  const n = document.createElement("span");
  n.className = "n";
  n.textContent = stack.count.toLocaleString("en-US");
  ghost.appendChild(n);
  return ghost;
}

/** LB3: one picture of an upload — the file and its object URL (the tile's preview; its size is read from it). */
export type UploadEntry = { file: File; preview: string };
/** LB3: the upload's work, the Upload tile's and a drop's alike: each picture's size (read from its preview), the presign
 *  upload with the Library's scope for the folder's kind, POST /api/wardrobe (last in `folder`) — three at a time; then, for
 *  a character's folder (`characterId`), ONE link POST for the pictures added (LB5: at `path` — her Raw, Clean or a folder of
 *  hers; absent = the route's default, "raw"). Never throws: → the pictures added (in the batch's order), the failures in words
 *  ("name: why"), the link's error (null = linked, or nothing to link). */
export async function uploadPictures<E extends UploadEntry>(
  batch: readonly E[],
  into: { folder: string; characterId: string | null; path?: string | null },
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
        into.path ?? undefined,
      );
    } catch (err) {
      linkError = errText(err);
    }
  }
  return { added, failed, linkError };
}

/** The data a golden starts from instead of the first read (the window's `characters` are names; the goldens also give
 *  `roster` — the characters with their ids: the tree's character rows need the ids). */
export type LibraryPreload = { items: WardrobeItem[]; folders: WardrobeFolderRow[]; characters: string[]; roster?: LibCharacter[] };

/** LB6: her id and name only — the default outfit is not read (her folders are her links). */
const rosterOf = (cs: readonly CharacterWithAssets[]): LibCharacter[] => cs.map((c) => ({ id: c.id, name: c.name }));

/** The Library's data: every picture + the folders that exist without pictures (LB5: her folders' rows among them), read once and
 *  again after a change; the characters (their order orders the tree; LB6: their names and ids only). LB3:
 *  `rosterReady` (the characters read once — a character's folder in the URL waits for it), `patchLinks` (a link write's answer →
 *  the pictures' `characters` and LB5's `paths`, no read again). */
export function useLibraryData(preload?: LibraryPreload) {
  const [data, setData] = useState<{ items: WardrobeItem[]; folders: WardrobeFolderRow[] } | null>(
    preload ? { items: preload.items, folders: preload.folders } : null,
  );
  const [roster, setRoster] = useState<LibCharacter[]>(
    () => preload?.roster ?? (preload?.characters ?? []).map((name) => ({ id: "", name })),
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
  /** the characters again (read once with the data; a frame may ask again) */
  const readRoster = useCallback(() => {
    fetchCharacters()
      .then((cs) => setRoster(rosterOf(cs)))
      .catch(() => {})
      .finally(() => setRosterReady(true));
  }, []);
  /** LB3: a link write's answer → those pictures' `characters` (LB5: and `paths`) — the list is not read again */
  const patchLinks = useCallback((links: readonly WardrobeItemLinks[]) => {
    const next = new Map(links.map((l) => [l.id, l]));
    setData((d) =>
      d
        ? {
            ...d,
            items: d.items.map((it) => {
              const l = next.get(it.id);
              return l ? { ...it, characters: [...l.characters], paths: { ...(l.paths ?? Object.fromEntries(l.characters.map((c) => [c, it.paths?.[c] ?? "raw"]))) } } : it;
            }),
          }
        : d,
    );
  }, []);
  useEffect(() => {
    queueMicrotask(() => void refresh());
    readRoster();
  }, [refresh, readRoster]);
  return { data, chars, roster, setRoster, rosterReady, refresh, readRoster, patchLinks };
}

type Up = { total: number; done: number; previews: { uid: number; url: string }[] };

/** The page's view and search, kept in its URL: `go` writes the parts given (a folder pushes; the chip or the search alone
 *  rewrites). LB5: `kind` = the Pictures chip (null = All). */
export type LibraryNav = {
  folder: string | null;
  kind?: WardrobeKind | null;
  q: string;
  go: (next: { folder?: string | null; kind?: WardrobeKind | null; q?: string }) => void;
};

export type LibraryData = ReturnType<typeof useLibraryData>;

/** LB5: the menus of Manage's sub-header (one open at a time): Tag as (Pictures), Move to (her folder: her folders), Add to… (the
 *  page: every character's folders). */
export type BodyMenu = "tag" | "move" | "add" | null;

export type LibraryBodyOptions = {
  phone: boolean;
  /** the data (useLibraryData — the frame reads it first) */
  lib: LibraryData;
  /** the window: the folder to open in (openViewOf: "outfits" → Pictures · Clothing, … ; absent → Pictures · All) */
  want?: string;
  /** the ringed picture: an item's id or URL; null = None is the current pick; absent = nothing */
  current?: string | null;
  /** the None tile (the window's pick; the page has none) */
  none: boolean;
  /** a click on a picture (or None — null) outside Manage / Select mode: the window picks and closes, the page opens the detail */
  onTile: (it: WardrobeItem | null) => void;
  /** Esc after the body's own layers (a rename, a menu, a new-folder field): true = it closed something */
  onEscape: () => boolean;
  /** take every Esc (the window: the page under it never sees one); false = only one that closed something */
  grabEsc: boolean;
  /** after the Library changed here (an upload, a move, a rename, a removal, a new folder) */
  onChange?: () => void;
  /** the page: the view and the search from its URL (absent = the window's own state) */
  nav?: LibraryNav;
  /** the current pick's tick (default true; the page rings its open picture without one) */
  tick?: boolean;
  /** LB5 — the Library page's own parts (see the header). Absent = the window's (and her character page's section). */
  page?: boolean;
  /** LB5 — her character page: the folder menus (Move to, Add to…) list her Clean folders only (Raw is never reachable there) */
  scope?: { character: string; root: "clean" };
  /** LB6 — Trending's Select mode in place of Manage (the Library page, her character page's section; never the pick window) */
  select?: boolean;
  /** LB6 — the mode entered (the hover box, the hold): the frame closes its detail */
  onSelect?: () => void;
  /** the goldens: Manage on at first (the window) / LB6: Select mode on with these pictures (`sel` — the page, the section), a menu
   *  open (LB3's addOpen = the Add to… menu); LB4: this folder row's "…" menu open; LB5: the New folder field open under this folder
   *  of hers */
  start?: { manage?: boolean; sel?: readonly string[]; addOpen?: boolean; menu?: BodyMenu; folderMenu?: string; newFolder?: string };
  /** CH1: a character's empty folder's line (the Character page's section says its own); absent = LIB_COPY.nothingLinked */
  emptyLinked?: string;
};

export function useLibraryBody(o: LibraryBodyOptions) {
  const { phone, lib, want, current, none, nav, tick = true, page = false, scope, select = false } = o;
  const { data, refresh, roster, rosterReady } = lib;
  const items = useMemo(() => data?.items ?? [], [data]);
  const rows = useMemo(() => data?.folders ?? [], [data]);
  // LB5: ONE tree (the page's and the window's)
  const tree = useMemo(() => libraryTree(items, rows, roster), [items, rows, roster]);
  const known = (p: string): boolean => tree.characters.some((f) => f.path === p) || (!rosterReady && characterIdOf(p) !== null);
  // the window's own view (undefined = not chosen yet: `want` decides); the page's comes from its URL. A character's folder the
  // tree does not have (once read) is Pictures.
  const [chosen, setChosen] = useState<LibView | undefined>(undefined);
  const [qState, setQState] = useState("");
  const asked: LibView = nav ? { folder: nav.folder, kind: nav.kind ?? null } : (chosen ?? openViewOf(want));
  const view: LibView = asked.folder !== null && data && !known(asked.folder) ? { folder: null, kind: asked.kind } : asked;
  const folder = view.folder;
  const q = nav ? nav.q : qState;
  const setQ = (v: string) => (nav ? nav.go({ q: v }) : setQState(v));
  const [manage, setManage] = useState(!!o.start?.manage);
  const [sel, setSel] = useState<ReadonlySet<string>>(() => new Set(o.start?.sel ?? []));
  const [renaming, setRenaming] = useState<{ id: string; draft: string } | null>(null);
  const [menu, setMenu] = useState<BodyMenu>(o.start?.menu ?? (o.start?.addOpen ? "add" : null));
  // LB5: the New folder field, under one of her folders (its path) — the draft typed
  const [newFolder, setNewFolder] = useState<{ parent: string; draft: string } | null>(() => (o.start?.newFolder ? { parent: o.start.newFolder, draft: "" } : null));
  const [up, setUp] = useState<Up | null>(null);
  const [busy, setBusy] = useState(false);
  // LB3: the character row a tile is dragged over (its path)
  const [over, setOver] = useState<string | null>(null);
  // LB4: the folder row whose "…" menu is open (the page), and where it sits (fixed, at the "…"; absent = not measured)
  const [folderMenu, setFolderMenu] = useState<{ path: string; at?: MenuAt } | null>(() => (o.start?.folderMenu ? { path: o.start.folderMenu } : null));
  const dragIds = useRef<string[]>([]);
  // LB5: the New folder field's draft, synchronously — Enter saves, and the blur that follows (the field unmounting) must not save
  // it again
  const newFolderNow = useRef<{ parent: string; draft: string } | null>(o.start?.newFolder ? { parent: o.start.newFolder, draft: "" } : null);
  const fileRef = useRef<HTMLInputElement>(null);
  const uid = useRef(0);
  // LB6: the tiles toggle — the window's Manage, or (select) Select mode = a non-empty selection (SP1: the empty set leaves it)
  const selecting = select ? sel.size > 0 : manage;
  const state = useRef({ renaming, menu, newFolder, folderMenu: !!folderMenu, selOn: select && selecting });
  const esc = useRef({ onEscape: o.onEscape, grab: o.grabEsc });
  useEffect(() => {
    state.current = { renaming, menu, newFolder, folderMenu: !!folderMenu, selOn: select && selecting };
    esc.current = { onEscape: o.onEscape, grab: o.grabEsc };
  });

  const searching = q.trim().length > 0;
  // the open character's folder (her, the link path it shows), and one in the URL whose character is not read yet
  const open = openCharacterOf(folder, roster);
  const charFolder = open?.c ?? null;
  const pendingChar = !open && characterIdOf(folder) !== null;
  const shown = useMemo(() => {
    if (pendingChar) return [];
    const base = viewPictures(items, view, roster);
    return searchPictures(base, q) ?? base; // the search works inside the open view (a chip, her folder)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, q, view.folder, view.kind, roster, pendingChar]);
  const heading = headingOf(view, q, roster);
  const live = manageLive(sel.size);
  const selItems = items.filter((x) => sel.has(x.id));
  const pageLive = pageManageLive(selItems, charFolder);
  // LB6: the set bar's numbers (n selected · hidden from the view · Select all {n}); in her folder, how many of them are linked to her
  // (Remove from <name> unlinks those)
  const set = selectSetOf(sel, shown);
  const linkedN = charFolder ? selItems.filter((it) => isLinked(it, charFolder)).length : 0;
  const showNone = none && !selecting && !searching;
  const empty = shown.length === 0;
  /** Add to…'s folders (every character's — her character page: her Clean ones) and Move to's (the open character's own) */
  const choices = useMemo(() => folderChoices(items, rows, roster, scope), [items, rows, roster, scope]);
  const herChoices = useMemo(() => {
    const c = openCharacterOf(folder, roster)?.c;
    return c ? folderChoices(items, rows, [c], scope) : [];
  }, [items, rows, roster, folder, scope]);

  // Esc (capture: the page under the window never sees it): a rename, a menu, a new-folder field first, then (LB6) Select mode,
  // then the frame's own (the window closes; the page closes its detail)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (document.querySelector(".rs-modal-ov")) return; // a confirm owns its Esc
      const s = state.current;
      // LB6: Select mode takes an Esc unless a layer above the page owns it (the pick window opened from her section, a lightbox)
      const selEsc = s.selOn && !document.querySelector(".lib-root, [data-lightbox]");
      const own = !!s.renaming || !!s.menu || s.folderMenu || s.newFolder !== null || selEsc;
      if (own || esc.current.grab) {
        e.preventDefault();
        e.stopPropagation();
      }
      if (s.renaming) setRenaming(null);
      else if (s.menu) setMenu(null);
      else if (s.folderMenu) setFolderMenu(null);
      else if (s.newFolder !== null) {
        newFolderNow.current = null;
        setNewFolder(null);
      }
      else if (selEsc) setSel(new Set()); // LB6: Esc leaves Select mode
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
    // CHANGES §7 "Behaviour": opening a folder clears the search (LB5: Pictures opens with All)
    if (nav) nav.go({ folder: path, kind: null, q: "" });
    else {
      setChosen({ folder: path, kind: null });
      setQState("");
    }
    setMenu(null);
    setFolderMenu(null);
  };
  /** LB5: a kind chip over Pictures — rewrites in place (the search stays) */
  const setKind = (kind: WardrobeKind | null) => {
    if (nav) nav.go({ kind });
    else setChosen({ folder: null, kind });
    setMenu(null);
  };

  const pick = (it: WardrobeItem | null) => {
    if (selecting) return;
    o.onTile(it);
  };

  const toggle = (id: string) => {
    const n = new Set(sel);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    setSel(n);
    // LB6: the last one unpicked leaves Select mode — its menu and a rename with it
    if (select && n.size === 0) {
      setMenu(null);
      setRenaming(null);
    }
  };

  /** LB6 — Select mode on with this picture picked (the hover box, Space, the phone's hold); the frame closes its detail */
  const enterSelect = (id: string) => {
    setSel(new Set([id]));
    setMenu(null);
    setRenaming(null);
    o.onSelect?.();
  };
  /** LB6 — leave Select mode (Done, Clear, Esc, a drop, Move to): the set empties */
  const endSelect = () => {
    setSel(new Set());
    setMenu(null);
    setRenaming(null);
  };
  /** LB6 — Select all: the view's pictures join the set */
  const selectAll = () => setSel((s) => selectAllOf(s, shown));
  /** Rename (Manage's, the set bar's): the one selected picture's caption becomes the field */
  const startRename = () => {
    const id = [...sel][0];
    const it = items.find((x) => x.id === id);
    if (sel.size === 1 && it) setRenaming({ id, draft: librarySlug(it) });
  };

  const toggleManage = () => {
    setManage((m) => !m);
    setSel(new Set()); // Manage and Done both clear the selection
    setRenaming(null);
    setMenu(null);
  };

  // ── writes ──
  /** Upload pictures where the open view says (the Upload tile, the file dialog; LB3: a drop too) — pictures only (the rest
   *  skipped, one toast); LB5: Pictures → the chip's kind's top ("outfits" for All), her folder → "outfits" + ONE link POST at
   *  its path (uploadTargetOf). The list is read once at the end. */
  async function addFiles(files: File[]) {
    const pics = files.filter((f) => f.type.startsWith("image/"));
    if (pics.length < files.length) toast({ title: LIB_COPY.picturesOnly, detail: `${files.length - pics.length} skipped` });
    if (!pics.length) return;
    const into = uploadTargetOf(view);
    // the new pictures land in the open view: only the search is cleared (the window keeps its view)
    if (searching) setQ("");
    if (!nav && chosen === undefined) setChosen(view);
    const batch = pics.map((file) => ({ file, uid: ++uid.current, preview: URL.createObjectURL(file) }));
    setUp((u) => ({
      total: (u?.total ?? 0) + batch.length,
      done: u?.done ?? 0,
      previews: [...(u?.previews ?? []), ...batch.map((b) => ({ uid: b.uid, url: b.preview }))],
    }));
    const out = await uploadPictures(batch, into, ({ uid: id }) => setUp((u) => (u ? { ...u, done: u.done + 1, previews: u.previews.filter((p) => p.uid !== id) } : u)));
    await changed();
    setUp((u) => (u && u.done >= u.total ? null : u));
    for (const b of batch) URL.revokeObjectURL(b.preview);
    if (out.failed.length) toast({ title: "Upload failed", detail: out.failed.join(" · ") });
    if (out.linkError) toast({ title: LIB_COPY.linkFailed, detail: out.linkError });
  }

  /** LB3: link (`on`) or unlink pictures and a character — POST /api/wardrobe/links; the answer patches the pictures' links (no
   *  read again). LB5: `path` = the folder of hers (a link elsewhere of hers MOVES there; absent = her Raw — the route's default).
   *  Unlinking sends only the pictures linked to her (a default outfit alone has no link). → the ids written, or null (nothing to
   *  write, or the write failed — a toast in words: the 503s' "not set up yet" among them). */
  async function linkIds(pick: readonly string[], c: LibCharacter, on: boolean, path?: string): Promise<string[] | null> {
    const ids = [...new Set(pick)].filter((id) => {
      const it = items.find((x) => x.id === id);
      return !!it && (on || isLinked(it, c));
    });
    if (!ids.length || !c.id) return null;
    setBusy(true);
    try {
      lib.patchLinks(await linkWardrobeItems(ids, c.id, on, path));
      const where = on && path ? [c.name, ...linkPathWords(path)].join(" · ") : c.name;
      toast({ kind: "ok", title: on ? LIB_COPY.linkedTo(ids.length, where) : LIB_COPY.unlinkedFrom(ids.length, c.name) });
      return ids;
    } catch (e) {
      toast({ title: LIB_COPY.linkFailed, detail: errText(e) });
      return null;
    } finally {
      setBusy(false);
    }
  }

  /** LB3: Manage's "Remove from <name>" in her folder — the selection's links to her go (the pictures stay in Pictures). */
  async function unlinkSel() {
    if (!charFolder) return;
    const gone = await linkIds([...sel], charFolder, false);
    if (gone) setSel((s) => new Set([...s].filter((x) => !gone.includes(x))));
  }

  /** LB5 — Add to… / Move to: a folder of hers chosen for these pictures (addToRow: the ticked one unlinks, another one links them
   *  all there — a link elsewhere of hers moves). */
  function chooseFolder(pick: readonly string[], ch: FolderChoice) {
    const c = roster.find((x) => x.id === ch.character);
    if (!c) return;
    const its = items.filter((x) => pick.includes(x.id));
    void linkIds(pick, c, addToRow(its, c, ch.path).link, ch.path);
  }

  /** LB3: a tile's drag (the page, desktop): the picture — or the whole selection when it is part of it (LB6: in Select mode) — onto
   *  one of her folder rows links them there (LB5: or moves them there). */
  const dragTile = (id: string, e: DragEvent<HTMLElement>) => {
    const ids = selecting && sel.has(id) ? [...sel] : [id];
    dragIds.current = ids;
    e.dataTransfer.setData(LIB_DRAG_TYPE, ids.join("\n"));
    e.dataTransfer.effectAllowed = "copy";
    // LB6b: more than one picture → the stack under the cursor (the grab point near its centre); one keeps the browser's own ghost
    if (ids.length > 1) {
      const ghost = dragGhostOf(dragStackOf(ids, items, id));
      document.body.appendChild(ghost);
      e.dataTransfer.setDragImage(ghost, 48, 85);
      requestAnimationFrame(() => ghost.remove());
    }
  };
  const dragTiles = page && !phone;
  /** LB3: a character's folder row as a drop target for dragged tiles (a hover state while one is over it); LB5: any of hers */
  const dropOn = (f: LibFolder): TreeRowDrop | undefined => {
    const c = f.character ? roster.find((x) => x.id === f.character) : undefined;
    if (!c || !dragTiles) return undefined;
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
        const ids = raw ? raw.split("\n").filter(Boolean) : dragIds.current;
        // LB6: the selection dropped (Select mode) → linked there, and the mode left (the toast says where they went)
        const fromSel = select && selecting && ids.length > 0 && ids.every((x) => sel.has(x));
        void linkIds(ids, c, true, f.link ?? "clean").then((done) => {
          if (done && fromSel) endSelect();
        });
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

  /** Move pictures into a folder path (a row update each); the ones already there are left alone. LB5: the page uses it for
   *  Tag as (tagIds) — a kind's top folder; the kind follows (updateWardrobeItem). */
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
        await moveWardrobeItem(id, { folder: path }); // ONE folder per picture
      } catch (e) {
        failed.push(errText(e));
      }
    });
    await changed();
    setBusy(false);
    if (failed.length) toast({ title: LIB_COPY.tagFailed, detail: failed[0] });
  }

  /** LB5 — Tag as: the pictures whose kind is not `kind` → PATCH { folder: LIBRARY_TOP[kind] } each (the kind follows the folder) */
  async function tagIds(pick: readonly string[], kind: WardrobeKind) {
    setMenu(null);
    await moveIds(toRetag(items.filter((x) => pick.includes(x.id)), kind), LIBRARY_TOP[kind]);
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

  /** LB5: make a folder of hers under `parent` (her Raw / Clean, or a folder of hers) — a wardrobe_folders row
   *  "character:<id>/clean/<name>" — then the Library read again and the new folder opened (`openIt`). → its path, or null. */
  async function makeFolder(parent: string, name: string, openIt = true): Promise<string | null> {
    const path = newCharacterFolderPath(parent, name);
    if (!path) return null;
    setBusy(true);
    try {
      await createLibraryFolder(path);
      await changed();
      if (openIt) openFolder(path);
      return path;
    } catch (e) {
      toast({ title: LIB_COPY.folderMakeFailed, detail: errText(e) });
      return null;
    } finally {
      setBusy(false);
    }
  }
  const setNewFolderDraft = (v: { parent: string; draft: string } | null) => {
    newFolderNow.current = v;
    setNewFolder(v);
  };
  async function saveNewFolder() {
    const nf = newFolderNow.current;
    setNewFolderDraft(null);
    if (nf && nf.draft.trim()) await makeFolder(nf.parent, nf.draft);
  }
  /** LB5: the New folder field under one of her folders (the page's "…" → New folder; the phone's button) */
  const startNewFolder = (parent: string) => {
    setFolderMenu(null);
    setNewFolderDraft({ parent, draft: "" });
  };

  /** LB4: a folder row's "…" (the page): its menu opens at the "…" — under it, or over it near the window's foot — and a second
   *  click closes it. */
  const toggleFolderMenu = (path: string, el: HTMLElement) => {
    if (folderMenu?.path === path) return setFolderMenu(null);
    const r = el.getBoundingClientRect();
    const right = Math.max(8, window.innerWidth - r.right);
    setFolderMenu({ path, at: r.bottom + 60 <= window.innerHeight ? { top: r.bottom + 4, right } : { top: "auto", bottom: window.innerHeight - r.top + 4, right } });
  };

  /** LB4: delete an EMPTY folder after the shell's confirm — DELETE /api/wardrobe { folder } (LB5: a folder of hers — its
   *  wardrobe_folders rows and those under it; never a picture, never a link), then the Library read again; the open folder (or
   *  one under it) gone → its parent opens (her Raw / Clean). A refusal (400 / 409 — a picture landed in it meanwhile) toasts the
   *  route's words and reads the Library again. */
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
      if (wasOpen) openFolder(f.path.slice(0, f.path.lastIndexOf("/")) || null);
      toast({ kind: "ok", title: LIB_COPY.folderDeleted1(f.label) });
    } catch (e) {
      toast({ title: LIB_COPY.folderDeleteFailed, detail: errText(e) });
      void refresh(true);
    } finally {
      setBusy(false);
    }
  }
  const canDelete = (path: string) => !!data && canDeleteFolder(path, items);
  // LB4 / LB5, the phone page (its buttons have no menu — the sub-header carries the button): an EMPTY folder of hers open →
  // Delete folder; her Raw / Clean open (her row = her Clean) → New folder
  const openRow = folder ? tree.characters.find((f) => f.path === folder) : undefined;
  const phoneDelete = page && phone && !searching && !!openRow && openRow.role === "sub" && canDelete(openRow.path);
  const phoneNew = page && phone && !searching && !!openRow && openRow.role !== "sub";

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
    const img = (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={thumbUrl(it.url, 200)} alt={slug} loading="lazy" decoding="async" draggable={false} onError={thumbFallback} />
    );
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
      <span className={cls("cap", !selecting && cur && "ink")}>{slug}</span>
    );
    // LB6: the page's grid (the Library page, her section) — Trending's Select mode (SelectTile); the window keeps its tiles below
    if (select) {
      return (
        <SelectTile
          key={it.id}
          id={it.id}
          slug={slug}
          img={img}
          caption={caption}
          cur={cur}
          on={on}
          selecting={selecting}
          phone={phone}
          editing={editing}
          onDrag={dragTiles && !editing ? (e) => dragTile(it.id, e) : undefined}
          onOpen={() => pick(it)}
          onEnter={() => enterSelect(it.id)}
          onToggle={() => toggle(it.id)}
        />
      );
    }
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
        <span className="cap faint">{uploadCaptionOf(view, roster)}</span>
      </button>
    </div>
  );

  /** LB5: the kind chips over Pictures — All · Clothing · Backgrounds · Misc (the open one lit); `phone` = the second row's buttons */
  const kindChips = (asButtons: boolean) =>
    KIND_CHIPS.map((k) => {
      const on = view.kind === k;
      return asButtons ? (
        <button key={k ?? "all"} type="button" className={cls("lib-fbtn", on && "on")} aria-pressed={on} data-kind={k ?? ""} onClick={() => setKind(k)}>
          <span className="n">{kindWord(k)}</span>
        </button>
      ) : (
        <button key={k ?? "all"} type="button" className={cls("lib-chip", on && "on")} aria-pressed={on} data-kind={k ?? ""} onClick={() => setKind(k)}>
          {kindWord(k)}
        </button>
      );
    });

  const grid = (
    <div className="lib-gridwrap" data-testid="library-grid">
      {!phone && folder === null && (
        <div className="lib-chips" role="group" aria-label={LIB_COPY.kinds}>
          {kindChips(false)}
        </div>
      )}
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

  // the sub-header's menus (one at a time — LB6: the set bar's, only while the tiles toggle): Tag as (Pictures), Move to (her folders),
  // Add to… (every character's folders — LB6: the phone page's only; the desktop drags onto her rows)
  const selKind = selItems.length && selItems.every((it) => it.kind === selItems[0].kind) ? selItems[0].kind : null;
  const openMenu: BodyMenu = selecting ? menu : null;
  const moveMenu =
    openMenu === "tag" ? (
      <KindMenu current={selKind} onPick={(k) => void tagIds([...sel], k)} onClose={() => setMenu(null)} />
    ) : openMenu === "move" && charFolder ? (
      <ChoiceMenu
        label={LIB_COPY.moveTo}
        choices={herChoices}
        short
        rowOf={(ch) => addToRow(selItems, charFolder, ch.path)}
        onPick={(ch) => {
          setMenu(null);
          const r = addToRow(selItems, charFolder, ch.path);
          // Move to never unlinks; LB6: the set moved — Select mode is left
          if (!r.on)
            void linkIds([...sel], charFolder, true, ch.path).then((done) => {
              if (done && select) endSelect();
            });
        }}
        onClose={() => setMenu(null)}
      />
    ) : openMenu === "add" && page && phone ? (
      <ChoiceMenu
        label={LIB_COPY.addTo}
        choices={choices}
        rowOf={(ch) => {
          const c = roster.find((x) => x.id === ch.character);
          return c ? addToRow(selItems, c, ch.path) : { on: false, link: true };
        }}
        onPick={(ch) => {
          setMenu(null);
          chooseFolder([...sel], ch);
        }}
        onClose={() => setMenu(null)}
      />
    ) : null;

  const menuButton = (which: Exclude<BodyMenu, null>, label: string, liveNow: boolean, attr: Record<string, string> = {}) => (
    <button
      type="button"
      className="lib-act move"
      style={{ opacity: liveNow && !busy ? 1 : 0.35 }}
      disabled={!liveNow || busy}
      aria-expanded={menu === which}
      {...attr}
      onClick={() => setMenu((m) => (m === which ? null : which))}
    >
      {label}
      {Ic.chev()}
    </button>
  );

  const actions = (
    <>
      <button type="button" className="lib-act" style={{ opacity: live.rename && !busy ? 1 : 0.35 }} disabled={!live.rename || busy} onClick={startRename}>
        {LIB_COPY.rename}
      </button>
      {charFolder ? menuButton("move", LIB_COPY.moveTo, live.move, { "data-move-to": "" }) : menuButton("tag", LIB_COPY.tagAs, live.move, { "data-tag-as": "" })}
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

  /** LB5: the New folder field under one of her folders (Enter makes it, Esc / an empty blur drops it) */
  const newFolderField = (depth: number, extra?: string) =>
    newFolder ? (
      <label className={cls("lib-newf field", extra)} style={{ marginLeft: depth * 18 }} data-new-folder={newFolder.parent}>
        {Ic.plus()}
        <input
          autoFocus
          aria-label={LIB_COPY.newFolderField}
          placeholder={LIB_COPY.newFolderField}
          value={newFolder.draft}
          onChange={(e) => setNewFolderDraft({ parent: newFolder.parent, draft: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Enter") void saveNewFolder();
          }}
          onBlur={() => void saveNewFolder()}
        />
      </label>
    ) : null;

  /** one of her folder rows in the tree: the page's carries a quiet "…" (Raw / Clean → New folder; a folder under them → Delete
   *  folder, live only while empty); her own row has none (fixed) */
  const charRow = (f: LibFolder) => {
    const lit = folder === f.path;
    const row = <TreeRow key={f.path} f={f} on={lit} over={over === f.path} drop={dropOn(f)} onClick={() => openFolder(f.path)} />;
    const field = newFolder?.parent === f.path ? newFolderField(f.depth + 1) : null;
    if (!page || f.role === "her") return field ? [row, <div key={`${f.path}+new`}>{field}</div>] : [row];
    const isSub = f.role === "sub";
    return [
      <div key={f.path} className={cls("lib-frw", folderMenu?.path === f.path && "open")}>
        <TreeRow f={f} on={lit} over={over === f.path} drop={dropOn(f)} onClick={() => openFolder(f.path)} />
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
            empty={isSub ? canDelete(f.path) : false}
            busy={busy}
            at={folderMenu.at}
            onDelete={isSub ? () => void deleteFolderAt(f) : undefined}
            onNew={isSub ? undefined : () => startNewFolder(f.path)}
            onClose={() => setFolderMenu(null)}
          />
        )}
      </div>,
      ...(field ? [<div key={`${f.path}+new`}>{field}</div>] : []),
    ];
  };

  /** the desktop tree (LB5: the characters' folders under "Characters", then Pictures); `extra` = the frame's own class */
  const treeNav = (extra?: string) => (
    <nav className={cls("lib-tree", extra)} aria-label={LIB_COPY.folders}>
      <div className="list" onScroll={page ? () => setFolderMenu(null) : undefined}>
        {tree.characters.length > 0 && <span className="lib-tgrp">{LIB_COPY.characters}</span>}
        {tree.characters.flatMap(charRow)}
        <TreeRow f={tree.pictures} on={folder === null} onClick={() => openFolder(null)} />
      </div>
    </nav>
  );

  /** the phone's sideways buttons, row 1 (LB5): the characters (her Clean's count; lit while any folder of hers is open), then
   *  Pictures; `extra` = the frame's own class */
  const folderButtons = (extra?: string) => (
    <nav className={cls("lib-fbtns", extra)} aria-label={LIB_COPY.folders}>
      {tree.characters
        .filter((f) => f.role === "her")
        .map((f) => (
          <FolderButton key={f.path} label={f.label} icon={Ic.person()} count={f.count} on={!!f.character && characterIdOf(folder) === f.character} onClick={() => openFolder(f.path)} />
        ))}
      <FolderButton label={LIB_COPY.pictures} icon={Ic.all()} count={items.length} on={folder === null} onClick={() => openFolder(null)} />
    </nav>
  );

  /** the phone's row 2 (LB5): a character open → her folders (Raw · her raw folders · Clean · her style folders — the open one
   *  lit; her row = her Clean); Pictures open → the kind chips */
  const subButtons = (extra?: string) => {
    const her = open ? tree.characters.filter((f) => f.character === open.c.id && f.role !== "her") : [];
    const lit = open ? open.at : null;
    return (
      <nav className={cls("lib-fbtns lib-fbtns2", extra)} aria-label={open ? open.c.name : LIB_COPY.kinds}>
        {open
          ? her.map((f) => {
              const parts = phoneSubParts(f);
              return (
                <FolderButton
                  key={f.path}
                  label={
                    <>
                      {parts.parent && <span className="par">{parts.parent}</span>}
                      {parts.leaf}
                    </>
                  }
                  icon={Ic.folder()}
                  count={f.count}
                  on={lit === f.link}
                  onClick={() => openFolder(f.path)}
                />
              );
            })
          : kindChips(true)}
      </nav>
    );
  };

  /** the sub-header's line outside Manage: the heading · the count · spacer · the hint (null = none); LB4 / LB5 — the phone
   *  page: Delete folder (an empty folder of hers) or New folder (her Raw / Clean) in place of the count */
  const subLine = (hint: string | null) => (
    <>
      <span className="h">{heading}</span>
      {data && !phoneDelete && !phoneNew && <span className="c tnum">{LIB_COPY.count(shown.length)}</span>}
      <span className="sp" />
      {hint !== null && <span className="hint">{hint}</span>}
      {phoneDelete && openRow && (
        <button type="button" className="lib-btn" disabled={busy} data-folder-delete="" onClick={() => void deleteFolderAt({ path: openRow.path, label: openRow.label })}>
          {LIB_COPY.deleteFolder}
        </button>
      )}
      {phoneNew && openRow && (
        <button type="button" className="lib-btn" disabled={busy} data-folder-new="" onClick={() => startNewFolder(openRow.role === "her" ? `${openRow.path}/clean` : openRow.path)}>
          {Ic.plus(12)}
          {LIB_COPY.newFolder}
        </button>
      )}
    </>
  );
  /** the phone's New folder field (LB5 — under the sub-header while it is open) */
  const phoneNewField = phone && newFolder ? newFolderField(0, "ph") : null;
  const manageLabel = <span className="h tnum">{LIB_COPY.selectLabel(sel.size)}</span>;

  return {
    data,
    items,
    rows,
    /** LB5: the one tree */
    tree,
    view,
    folder,
    kind: view.kind,
    /** the open character's folder (her), else null; `open` adds the link path the view shows */
    charFolder,
    open,
    /** LB5: Add to…'s folders (every character's; her character page: her Clean ones) and Move to's (the open character's) */
    choices,
    herChoices,
    scope,
    /** where an upload / a drop lands, in the view's words ("Pictures", "Backgrounds", "Anna Lush / Clean / gym girl") */
    uploadWords: viewWords(view, roster),
    q,
    searching,
    shown,
    heading,
    manage,
    sel,
    busy,
    toggleManage,
    /** LB6 — Select mode (the page, her section): on while the set holds a picture; the set bar's numbers, live rule and verbs */
    select,
    selecting,
    set,
    linkedN,
    live,
    pageLive,
    page,
    phone,
    menu: openMenu,
    toggleMenu: (which: Exclude<BodyMenu, null>) => setMenu((m) => (m === which ? null : which)),
    enterSelect,
    endSelect,
    selectAll,
    startRename,
    unlinkSel,
    openFolder,
    setKind,
    browse,
    addFiles,
    renameItem,
    moveIds,
    tagIds,
    removeIds,
    linkIds,
    chooseFolder,
    makeFolder,
    startNewFolder,
    deleteFolderAt,
    canDelete,
    toggleFolderMenu,
    folderMenu,
    closeFolderMenu: () => setFolderMenu(null),
    parts: { searchField, grid, moveMenu, actions, fileInput, treeNav, folderButtons, subButtons, subLine, manageLabel, phoneNewField, newFolderField },
  };
}

export type LibraryBody = ReturnType<typeof useLibraryBody>;

/** LB6 — a tile of the page's grid (the Library page, her character page's section) in Trending's Select mode (VT2, change A: no
 *  Select button — the hover box and the hold enter the mode). Outside the mode a click opens the detail; the hover box (desktop:
 *  Trending's checkbox at the top-left — it fades in on hover / keyboard focus, library.css) enters the mode with this picture picked,
 *  Space too; the phone's hold (450 ms — useHold) enters it. In the mode the box is drawn on every tile, a click / a tap / a hold
 *  toggles (the detail stays shut). `onDrag` (the desktop page): the picture — or the selection it is part of — onto her rows. */
function SelectTile({ id, slug, img, caption, cur, on, selecting, phone, editing, onDrag, onOpen, onEnter, onToggle }: {
  id: string;
  slug: string;
  img: ReactNode;
  caption: ReactNode;
  cur: boolean;
  on: boolean;
  selecting: boolean;
  phone: boolean;
  editing: boolean;
  onDrag?: (e: DragEvent<HTMLElement>) => void;
  onOpen: () => void;
  onEnter: () => void;
  onToggle: () => void;
}) {
  // the phone's hold: in the mode a toggle (= a tap), outside it the way in; the desktop has the hover box (no hold: a press held
  // before a drag of the selection must not unpick the tile)
  const hold = useHold(phone && !editing ? (selecting ? onToggle : onEnter) : null);
  if (selecting) {
    const keys = (e: ReactKeyboardEvent<HTMLElement>) => {
      if (!editing && (e.key === " " || e.key === "Enter")) {
        e.preventDefault();
        onToggle();
      }
    };
    return (
      <div className="lib-cell">
        <div
          role="button"
          tabIndex={0}
          className={cls("lib-tile manage", on && "on")}
          aria-pressed={on}
          title={slug}
          data-id={id}
          draggable={onDrag ? true : undefined}
          onDragStart={onDrag}
          onClick={() => !editing && onToggle()}
          onKeyDown={keys}
          {...hold}
        >
          <span className="pic">
            {img}
            <span className="box">{on && Ic.tick(phone ? 13 : 12)}</span>
          </span>
          {caption}
        </div>
      </div>
    );
  }
  return (
    <div className="lib-cell">
      <button
        type="button"
        className={cls("lib-tile", cur && "cur")}
        title={slug}
        data-id={id}
        draggable={onDrag ? true : undefined}
        onDragStart={onDrag}
        onClick={(e) => (!phone && (e.target as Element).closest?.("[data-pickbox]") ? onEnter() : onOpen())}
        onKeyDown={
          phone
            ? undefined
            : (e) => {
                // VT2: Space picks (the mode on with this picture), Enter opens
                if (e.key === " ") {
                  e.preventDefault();
                  onEnter();
                }
              }
        }
        onKeyUp={phone ? undefined : (e) => e.key === " " && e.preventDefault()}
        {...hold}
      >
        <span className="pic">
          {img}
          {!phone && <span className="box hov" aria-hidden="true" data-pickbox="" title={LIB_COPY.select} />}
        </span>
        {caption}
      </button>
    </div>
  );
}

/** LB3: a tree row as a drop target (one of her folder rows on the page — dragged tiles link to her there) */
export type TreeRowDrop = { onDragOver: (e: DragEvent) => void; onDragLeave: () => void; onDrop: (e: DragEvent) => void };

export function TreeRow({ f, on, over = false, drop, onClick }: { f: LibFolder; on: boolean; over?: boolean; drop?: TreeRowDrop; onClick: () => void }) {
  return (
    <button
      type="button"
      className={cls("lib-frow", on && "on", over && "over")}
      style={{ paddingLeft: 8 + f.depth * 18 }}
      aria-current={on ? "true" : undefined}
      data-folder={f.path}
      onClick={onClick}
      onDragOver={drop?.onDragOver}
      onDragLeave={drop?.onDragLeave}
      onDrop={drop?.onDrop}
    >
      {f.role === "pictures" ? Ic.all() : f.role === "her" ? Ic.person() : f.agent ? Ic.agent() : Ic.folder()}
      <span className="n">{f.label}</span>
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

/** LB5 — "Add to…" / Move to: her folders (or every character's) on the popup glass, a tick on the one the pictures are in
 *  (addToRow — LB6: every row a toggle, no default-outfit row). `short` = one character's folders: the row reads "Clean · gym girl"
 *  (her name left out). `className` = the frame's (the detail's libp-dmenu look). */
export function ChoiceMenu({
  label,
  choices,
  rowOf,
  onPick,
  onClose,
  className,
  short = false,
}: {
  label: string;
  choices: readonly FolderChoice[];
  rowOf: (ch: FolderChoice) => { on: boolean; link: boolean };
  onPick: (ch: FolderChoice) => void;
  onClose: () => void;
  className?: string;
  short?: boolean;
}) {
  return (
    <>
      <button type="button" className="lib-menu-scrim" aria-label={LIB_COPY.close} onClick={onClose} />
      <div className={cls("lib-menu hl-pop libp-amenu", className)} role="menu" aria-label={label}>
        {choices.map((ch) => {
          const r = rowOf(ch);
          return (
            <button
              key={`${ch.character}|${ch.path}`}
              type="button"
              role="menuitemcheckbox"
              aria-checked={r.on}
              className={cls("row", r.on && "on")}
              title={ch.label}
              data-character={ch.character}
              data-path={ch.path}
              onClick={() => onPick(ch)}
            >
              <span className="st" aria-hidden="true">
                {r.on ? Ic.tick(10) : null}
              </span>
              <span className="n">{short ? linkPathWords(ch.path).join(" · ") : ch.label}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}

/** LB5 — Tag as: the three kinds (Clothing · Backgrounds · Misc), a tick on `current` (the picture's kind; the selection's when
 *  they share one). `className` = the frame's. */
export function KindMenu({ current, onPick, onClose, className }: { current: WardrobeKind | null; onPick: (k: WardrobeKind) => void; onClose: () => void; className?: string }) {
  return (
    <>
      <button type="button" className="lib-menu-scrim" aria-label={LIB_COPY.close} onClick={onClose} />
      <div className={cls("lib-menu hl-pop libp-amenu libp-kmenu", className)} role="menu" aria-label={LIB_COPY.tagAs}>
        {WARDROBE_KINDS.map((k) => (
          <button key={k} type="button" role="menuitemradio" aria-checked={current === k} className={cls("row", current === k && "on")} data-kind={k} onClick={() => onPick(k)}>
            <span className="st" aria-hidden="true">
              {current === k ? Ic.tick(10) : null}
            </span>
            <span className="n">{kindWord(k)}</span>
          </button>
        ))}
      </div>
    </>
  );
}

/** LB4: where a folder row's menu sits — fixed at its "…" (under it; over it near the window's foot). */
export type MenuAt = { top: number | "auto"; bottom?: number; right: number };

/** LB4: a folder row's menu (the page's "…" — not drawn: the popup glass, the tree's 30 px rows, over a transparent scrim):
 *  Delete folder, live only while the folder holds no picture (`empty` — canDeleteFolder), else off with its title. LB5: her Raw /
 *  Clean rows' menu has New folder instead (`onNew`; a folder under them keeps Delete folder — `onDelete`). Fixed at the "…"
 *  (`at`; the tree's list scrolls — a scroll closes it). There is no folder rename in the Library. */
export function FolderRowMenu({ empty, busy, at, onDelete, onNew, onClose }: { empty: boolean; busy: boolean; at?: MenuAt; onDelete?: () => void; onNew?: () => void; onClose: () => void }) {
  return (
    <>
      <button type="button" className="lib-menu-scrim" aria-label={LIB_COPY.close} onClick={onClose} />
      <div className="lib-menu hl-pop lib-fmenu" role="menu" aria-label={LIB_COPY.folderMenu} style={at}>
        {onNew && (
          <button type="button" role="menuitem" className="row" disabled={busy} data-folder-new="" onClick={onNew}>
            <span className="n">{LIB_COPY.newFolder}</span>
          </button>
        )}
        {onDelete && (
          <button type="button" role="menuitem" className="row" disabled={!empty || busy} title={empty ? undefined : LIB_COPY.folderNotEmpty} data-folder-delete="" onClick={onDelete}>
            <span className="n">{LIB_COPY.deleteFolder}</span>
          </button>
        )}
      </div>
    </>
  );
}

/** LB5: a character's folder (from the tree's path) → { id, path } — the frames' small helper (her row → her Clean). */
export const herFolderOf = (path: string | null | undefined) => readCharacterFolder(path);
