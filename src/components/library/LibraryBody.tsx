"use client";

// The Library's body (docs/LIBRARY.md): the window's parts as ONE reusable piece, so the pick window (Library.tsx —
// openLibrary), the page (/library, LibraryPage.tsx) and the Character page's section (CharacterFolder.tsx) draw the same
// folder tree, search, grid, Upload, Manage / Select, New folder and phone parts from one place. useLibraryBody(...)
// holds the state and the writes (upload = the presign upload into the open view, three at a time; move = a row update;
// remove = the ROW into the Trash — the file stays in storage: originals are sacred) and returns the parts.
// A hook rather than one component: the frames put the same controls in different headers.
// - ONE tree for every frame (libraryModel.libraryTree): "Characters" over each character (her row = her Clean · Raw ·
//   her raw folders · Clean · her style folders), then Pictures — the whole Library flat, with the kind chips All ·
//   Clothing · Backgrounds · Misc over its grid.
// - `page` (the Library page) adds: tiles drag onto any of her folder rows ("text/x-wardrobe-items" — never "Files", so
//   the page's file overlay stays away) — out of a character's folder they MOVE there, out of Pictures they are added (SD2:
//   libraryDropModel.ts); her Raw / Clean rows' "…" → New folder; a folder under them "…" → Delete folder
//   (empty only — canDeleteFolder); Add to… in Manage; the phone's New folder / Delete folder buttons.
// - `select` (the page, her section — never the pick window, which keeps one click = pick): Trending's Select mode — the
//   hover box / Space / the hold (450 ms) enter it; in the mode a click toggles; a mouse drag paints the selection (useHold.ts
//   usePaint, as Trending and the Feed); the empty set leaves it. The set
//   bar is LibrarySelect.tsx; the body hands it the set and the verbs (Rename · Tag as / Move to · Add to… · Remove /
//   Remove from <name> — in her folder a link is removed, never the picture).
// - An upload lands where the open view says (uploadTargetOf: Pictures → the chip's kind; her folder → "outfits" + ONE
//   link POST at its path); the list is read once at the end.
// - FL2 (the page only: a `nav` with `filters`): the Filters button — Added by · Model · Added (LibraryFilters.tsx, the rules:
//   libraryFilterModel.ts). They work inside the open view, as the search does; an upload clears both.
// - A drag carrying more than one picture shows a small stack under the cursor (ui/dragGhost.ts, shared with Saved)
//   through setDragImage — plain DOM built on dragstart and removed on the next frame, no state.

import { layerAboveDetail } from "./escLayers";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { confirm } from "@/components/ui/Dialog";
import { showDragStack } from "@/components/ui/dragGhost";
import { askDelete } from "./deleteAsk";
import { UNDO_MS, toast } from "@/components/ui/feedback";
import { characterAvatar, fetchCharacters, type CharacterWithAssets } from "@/lib/characters";
import { tipAttrs } from "@/components/ui/HoverTips";
import { ModelSearchField, NoModelMatch, escClearsField } from "./ModelList";
import { byName, filterModels, showModelSearch } from "./modelListModel";
import { menuPointOf } from "./pairViewModel";
import { ALL_OUTFITS_FOLDER, isAllOutfitsFolder } from "@/lib/wardrobeAllOutfits";
import { invalidate, peek, subscribe } from "@/lib/clientCache";
import { savedOnDate, saverName, saverRowOf } from "@/lib/team";
import { useTeam } from "@/lib/useTeam";
import { imageSize } from "@/lib/imageSize";
import { parallel } from "@/lib/parallel";
import type { MenuHost, MenuRequest } from "./PictureMenu";
import { menuTargets } from "./pictureMenuModel";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { restoreTrashRows } from "@/lib/trash/undo";
import { uploadFile } from "@/lib/uploadClient";
import { dragAction, dragPressOf, holdOnDragTile, paintAction, usePaint, useHold, type DragPress, type HoldPointer, type Paint } from "@/lib/ui/useHold";
import { CleanBadge } from "./cleanBatch";
import type { CleanItem } from "./cleanBatchModel";
import { patchItemsOf } from "./libraryPatchModel";
import { NothingMatches } from "@/components/ui/filters/Filters";
import { useDayStart } from "@/components/ui/filters/useDayStart";
import { peopleRowsOf } from "@/lib/filters/people";
import { LibraryFiltersButton } from "./LibraryFilters";
import { FILTERS_NONE, filtersIn, filtersKeyOf, filtersOn, passesFilters, usableFilters, type LibraryFilters } from "./libraryFilterModel";
import { dragEffectOf, dropPlanOf, moveToastOf, runMove, runMoveUndo, type MovePlan, type MoveUndo } from "./libraryDropModel";
import { GRID_AHEAD_PX, gridDrawnOf, gridKeptOf, gridKeyOf, gridMoreOf, type GridDrawn } from "./libraryGridModel";
import {
  LIBRARY_KEY,
  LIBRARY_TOP,
  OUTFIT_PAIRS_KEY,
  WARDROBE_KINDS,
  addWardrobeItem,
  canDeleteFolder,
  createLibraryFolder,
  deleteLibraryFolder,
  fetchLibrary,
  kindOfFolder,
  librarySlug,
  RAW_DONE_PATH,
  linkPathOf,
  linkWardrobeItems,
  linkWardrobeItemsFull,
  moveWardrobeItem,
  normalizeFolder,
  readCharacterFolder,
  removeWardrobeItem,
  restoreLinkPaths,
  undoAssignedOutfits,
  unlinkWardrobeItems,
  wardrobeScope,
  type WardrobeFolderRow,
  type WardrobeItem,
  type WardrobeItemLinks,
  type LibraryData as LibraryRead,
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
  uploadViewOf,
  uploadTargetOf,
  viewPictures,
  viewWords,
  type FolderChoice,
  type LibCharacter,
  type LibFolder,
  type LibView,
} from "./libraryModel";

export const cls = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(" ");
export const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

// ── icons (verbatim paths from the design) ──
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
  /** a folder row's "…" (the page's tree) */
  more: () => (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="5" cy="12" r="1.8" />
      <circle cx="12" cy="12" r="1.8" />
      <circle cx="19" cy="12" r="1.8" />
    </svg>
  ),
  /** a character's folder (the page's tree) */
  person: () => (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="ic">
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M5 19.5c1.2-3.4 3.9-5 7-5s5.8 1.6 7 5" />
    </svg>
  ),
};

/** what a tile dragged onto a character's row carries (the picture ids, one a line). Never "Files": the page's file
 *  overlay reacts to files only. */
export const LIB_DRAG_TYPE = "text/x-wardrobe-items";

/** one picture of an upload — the file and its object URL (the tile's preview; its size is read from it). */
export type UploadEntry = { file: File; preview: string };
/** the upload's work, the Upload tile's and a drop's alike: each picture's size (read from its preview), the presign upload
 *  with the Library's scope for the folder's kind, POST /api/wardrobe (last in `folder`) — three at a time; then, for a
 *  character's folder (`characterId`), ONE link POST for the pictures added (at `path` — her Raw, Clean or a folder of hers;
 *  absent = the route's default, "raw"). Never throws: → the pictures added (in the batch's order), the failures in words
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
        { noClean: true }, // AS2: a new upload has no clean outfit yet — no follow asked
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

/** her id and name only — the default outfit is not read (her folders are her links). */
// RD1k: her face picture rides along (the photo before the name in the Assign to menu and the outfit cards)
const rosterOf = (cs: readonly CharacterWithAssets[]): LibCharacter[] => cs.map((c) => ({ id: c.id, name: c.name, photo: characterAvatar(c) }));

/** The Library's data: every picture + the folders that exist without pictures (her folders' rows among them), read once
 *  and again after a change; the characters (their order orders the tree; names and ids only). `rosterReady` (the
 *  characters read once — a character's folder in the URL waits for it), `patchLinks` (a link write's answer → the
 *  pictures' `characters` and `paths`, no read again). */
/** LIB-5: the read after the last link write waits this long (a run of drags or Done marks makes one read) */
const TRAILING_READ_MS = 1500;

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
  /** LIB-6: the client cache's value now on screen (a read the subscription already showed is not set twice) */
  const shown = useRef<unknown>(undefined);
  const refresh = useCallback(async (fresh = false) => {
    const my = ++seq.current;
    if (fresh) invalidate(LIBRARY_KEY);
    try {
      const d = await fetchLibrary();
      if (my !== seq.current) return;
      const v = peek(LIBRARY_KEY);
      if (v !== undefined && v === shown.current) return;
      shown.current = v;
      setData(d);
    } catch (e) {
      if (my === seq.current) setData((x) => x ?? { items: [], folders: [] });
      toast({ title: "The Library could not be read", detail: errText(e) });
    }
  }, []);
  // LIB-6: a read that lands behind the page (the cache answered an older value at once and read again; another view's
  // read) is shown — no request of its own
  useEffect(
    () =>
      subscribe(LIBRARY_KEY, () => {
        const v = peek<LibraryRead>(LIBRARY_KEY);
        if (!v || v === shown.current) return;
        shown.current = v;
        setData({ items: v.items.slice(), folders: v.folders.slice() });
      }),
    [],
  );
  /** the characters again (read once with the data; a frame may ask again) */
  const readRoster = useCallback(() => {
    fetchCharacters()
      .then((cs) => setRoster(rosterOf(cs)))
      .catch(() => {})
      .finally(() => setRosterReady(true));
  }, []);
  /** LIB-5: after the last link write, one read again (the patch is trusted meanwhile) */
  const trailing = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (trailing.current) clearTimeout(trailing.current);
    },
    [],
  );
  /** LIB-5 / OP10: one read TRAILING_READ_MS after the last patch (links or rows); a patch inside the window moves it */
  const readAfter = useCallback(() => {
    if (trailing.current) clearTimeout(trailing.current);
    trailing.current = setTimeout(() => {
      trailing.current = null;
      void refresh(true);
    }, TRAILING_READ_MS);
  }, [refresh]);
  /** a link write's answer → those pictures' `characters` and `paths`. LIB-5: a read already in flight started before the
   *  write — its answer is dropped (seq; the writer's invalidate keeps it out of the cache too); one read follows the
   *  last write (TRAILING_READ_MS) */
  const patchLinks = useCallback((links: readonly WardrobeItemLinks[]) => {
    seq.current++;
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
    readAfter();
  }, [readAfter]);
  /** OP10 (LIB-10): Rename / Move to / Tag as answered the updated rows → patched in place; the page never waits for a read
   *  of the whole Library (libraryPatchModel.ts). patchLinks' rule: a read in flight started before the write is dropped
   *  (seq) and ONE read follows the last write (readAfter, the shared timer) — it brings what the dropped read was for, the
   *  server's order of a moved picture, and refills the cache the write emptied. */
  const patchItems = useCallback((rows: readonly WardrobeItem[]) => {
    if (!rows.length) return;
    seq.current++;
    setData((d) => {
      if (!d) return d;
      const items = patchItemsOf(d.items, rows);
      return items === d.items ? d : { ...d, items };
    });
    readAfter();
  }, [readAfter]);
  useEffect(() => {
    queueMicrotask(() => void refresh());
    readRoster();
  }, [refresh, readRoster]);
  return { data, chars, roster, setRoster, rosterReady, refresh, readRoster, patchLinks, patchItems };
}

type Up = { total: number; done: number; previews: { uid: number; url: string }[] };

/** The page's view and search, kept in its URL: `go` writes the parts given (a folder pushes; the chip or the search alone
 *  rewrites). `kind` = the Pictures chip (null = All). */
export type LibraryNav = {
  folder: string | null;
  kind?: WardrobeKind | null;
  q: string;
  /** FL2: the Filters button's (absent = no button) */
  filters?: LibraryFilters;
  go: (next: { folder?: string | null; kind?: WardrobeKind | null; q?: string; filters?: LibraryFilters }) => void;
};

export type LibraryData = ReturnType<typeof useLibraryData>;

/** the menus of Manage's sub-header (one open at a time): Tag as (Pictures), Move to (her folder: her folders), Add to… (the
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
  /** the Library page's own parts (see the header). Absent = the window's (and her character page's section). */
  page?: boolean;
  /** her character page: the folder menus (Move to, Add to…) list her Clean folders only (Raw is never reachable there) */
  scope?: { character: string; root: "clean" };
  /** Trending's Select mode in place of Manage (the Library page, her character page's section; never the pick window) */
  select?: boolean;
  /** the mode entered (the hover box, the hold): the frame closes its detail */
  onSelect?: () => void;
  /** the goldens: Manage on at first (the window) / Select mode on with these pictures (`sel`), the Add to… menu open, this
   *  folder row's "…" menu open, the New folder field open under this folder of hers */
  start?: { manage?: boolean; sel?: readonly string[]; addOpen?: boolean; menu?: BodyMenu; folderMenu?: string; newFolder?: string };
  /** a character's empty folder's line (the Character page's section says its own); absent = LIB_COPY.nothingLinked */
  emptyLinked?: string;
  /** RD2b (the Library page): a tile's Clean outfits state, for its badge ("Cleaning…" · "Failed · Retry") — absent = none.
   *  OP10: the state itself (the same object while nothing changed: CleanPanel's sameActive), so a memoised tile keeps it */
  cleanOf?: (id: string) => CleanItem | null | undefined;
  /** RD2b: the badge's Retry */
  onRetry?: (id: string) => void;
  /** RD5a (the Library page): a tile's right-click → the page's picture menu (Finder's rule on this grid's selection) —
   *  absent (or false: no menu in this folder) = the browser's own menu */
  onPictureMenu?: (r: MenuRequest) => boolean;
};

export function useLibraryBody(o: LibraryBodyOptions) {
  const { phone, lib, want, current, none, nav, tick = true, page = false, scope, select = false } = o;
  const { data, refresh, roster, rosterReady } = lib;
  // who added each picture — the tag on its tile, team mode only (the seed's live people; a name not among them → none)
  const team = useTeam();
  const people = useMemo(() => Object.fromEntries(team.people.map((p) => [p.id, p.name])), [team.people]);
  const items = useMemo(() => data?.items ?? [], [data]);
  const rows = useMemo(() => data?.folders ?? [], [data]);
  // ONE tree (the page's and the window's)
  const tree = useMemo(() => libraryTree(items, rows, roster), [items, rows, roster]);
  const known = (p: string): boolean => (page && isAllOutfitsFolder(p)) || tree.characters.some((f) => f.path === p) || (!rosterReady && characterIdOf(p) !== null);
  // the window's own view (undefined = not chosen yet: `want` decides); the page's comes from its URL. A character's folder the
  // tree does not have (once read) is Pictures.
  const [chosen, setChosen] = useState<LibView | undefined>(undefined);
  const [qState, setQState] = useState("");
  /** RD4: the tree's « Search models » (past 8 models): her rows shown only for the names that match */
  const [treeQ, setTreeQ] = useState("");
  const asked: LibView = nav ? { folder: nav.folder, kind: nav.kind ?? null } : (chosen ?? openViewOf(want));
  const view: LibView = asked.folder !== null && data && !known(asked.folder) ? { folder: null, kind: asked.kind } : asked;
  const folder = view.folder;
  const q = nav ? nav.q : qState;
  const setQ = (v: string) => (nav ? nav.go({ q: v }) : setQState(v));
  const [manage, setManage] = useState(!!o.start?.manage);
  const [sel, setSel] = useState<ReadonlySet<string>>(() => new Set(o.start?.sel ?? []));
  const [renaming, setRenaming] = useState<{ id: string; draft: string } | null>(null);
  const [menu, setMenu] = useState<BodyMenu>(o.start?.menu ?? (o.start?.addOpen ? "add" : null));
  // the New folder field, under one of her folders (its path) — the draft typed
  const [newFolder, setNewFolder] = useState<{ parent: string; draft: string } | null>(() => (o.start?.newFolder ? { parent: o.start.newFolder, draft: "" } : null));
  const [up, setUp] = useState<Up | null>(null);
  const [busy, setBusy] = useState(false);
  // the character row a tile is dragged over (its path)
  const [over, setOver] = useState<string | null>(null);
  // the folder row whose "…" menu is open (the page), and where it sits (fixed, at the "…"; absent = not measured)
  const [folderMenu, setFolderMenu] = useState<{ path: string; at?: MenuAt } | null>(() => (o.start?.folderMenu ? { path: o.start.folderMenu } : null));
  const dragIds = useRef<string[]>([]);
  // SD2: one drop written at a time (the next one is planned on what the last one left)
  const dropping = useRef(false);
  const moveKey = useRef(0);
  // the New folder field's draft, synchronously — Enter saves, and the blur that follows (the field unmounting) must not save
  // it again
  const newFolderNow = useRef<{ parent: string; draft: string } | null>(o.start?.newFolder ? { parent: o.start.newFolder, draft: "" } : null);
  const fileRef = useRef<HTMLInputElement>(null);
  const uid = useRef(0);
  // the tiles toggle — the window's Manage, or (select) Select mode = a non-empty selection (the empty set leaves it)
  // RD1q: the page's All outfits has its own selection (AllOutfits.tsx) — one left here from another folder is cleared on the
  // way in and never active there (no phone bar, no Esc taken for an invisible set)
  const inAllOutfits = page && isAllOutfitsFolder(folder);
  if (inAllOutfits && sel.size > 0) setSel(new Set());
  const selecting = select ? sel.size > 0 && !inAllOutfits : manage;
  const state = useRef({ renaming, menu, newFolder, folderMenu: !!folderMenu, selOn: select && selecting });
  const esc = useRef({ onEscape: o.onEscape, grab: o.grabEsc });
  useEffect(() => {
    state.current = { renaming, menu, newFolder, folderMenu: !!folderMenu, selOn: select && selecting };
    esc.current = { onEscape: o.onEscape, grab: o.grabEsc };
  });

  const searching = q.trim().length > 0;
  // FL2: the filters this view and this account can undo — the others of a URL filter nothing (usableFilters)
  const asksFor = nav?.filters ?? FILTERS_NONE;
  const flt = useMemo(
    () => usableFilters(filtersIn(asksFor, asked.folder), { team: team.mode, names: people, models: rosterReady ? roster : null }),
    [asksFor, asked.folder, team.mode, people, rosterReady, roster],
  );
  const filtering = filtersOn(flt) > 0;
  const today = useDayStart();
  const passes = useCallback((it: WardrobeItem) => passesFilters(it, flt, { names: people, now: today }), [flt, people, today]);
  const setFilters = (filters: LibraryFilters) => nav?.go({ filters });
  // the open character's folder (her, the link path it shows), and one in the URL whose character is not read yet
  const open = openCharacterOf(folder, roster);
  const charFolder = open?.c ?? null;
  const pendingChar = !open && characterIdOf(folder) !== null;
  const shown = useMemo(() => {
    if (pendingChar) return [];
    const base = viewPictures(items, view, roster);
    const found = searchPictures(base, q) ?? base; // the search works inside the open view (a chip, her folder)
    return filtering ? found.filter(passes) : found;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, q, view.folder, view.kind, roster, pendingChar, filtering, passes]);
  const heading = headingOf(view, q, roster);
  const live = manageLive(sel.size);
  const selItems = items.filter((x) => sel.has(x.id));
  const pageLive = pageManageLive(selItems, charFolder);
  // the set bar's numbers (n selected · hidden from the view · Select all {n}); in her folder, how many of them are linked to her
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

  // Esc (capture: the page under the window never sees it): a rename, a menu, a new-folder field first, then Select mode,
  // then the frame's own (the window closes; the page closes its detail)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (escClearsField(e)) return; // RD4: « Search models » takes it first (it clears itself)
      if (document.querySelector(".rs-modal-ov")) return; // a confirm owns its Esc
      const s = state.current;
      // Select mode takes an Esc unless a layer above the page owns it (the pick window opened from her section, a lightbox,
      // LIB-8: an open menu — the right-click menu, « Remove from ▾ » — closes first and the selection stays)
      const selEsc = s.selOn && !document.querySelector(".lib-root, [data-lightbox]") && !layerAboveDetail();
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
      else if (selEsc) setSel(new Set()); // Esc leaves Select mode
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
    // opening a folder clears the search (Pictures opens with All); FL2: the filters it has too stay (filtersIn)
    if (nav) nav.go({ folder: path, kind: null, q: "" });
    else {
      setChosen({ folder: path, kind: null });
      setQState("");
    }
    setMenu(null);
    setFolderMenu(null);
  };
  /** a kind chip over Pictures — rewrites in place (the search stays) */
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
    // the last one unpicked leaves Select mode — its menu and a rename with it
    if (select && n.size === 0) {
      setMenu(null);
      setRenaming(null);
    }
  };

  /** a paint (a mouse drag across the grid — Trending's and the Feed's) sets each picture it enters in (true) or out
   *  (false); the empty set leaves Select mode */
  const paintSet = (id: string, value: boolean) => {
    setSel((s) => {
      if (s.has(id) === value) return s;
      const n = new Set(s);
      if (value) n.add(id);
      else n.delete(id);
      return n;
    });
  };
  const shownIds = useMemo(() => new Set(shown.map((x) => x.id)), [shown]);
  const paint = usePaint(select ? paintSet : null, (id) => shownIds.has(id), tileIdOf);
  /** Select mode on with this picture picked (the hover box, Space, the phone's hold); the frame closes its detail */
  const enterSelect = (id: string) => {
    setSel(new Set([id]));
    setMenu(null);
    setRenaming(null);
    o.onSelect?.();
  };
  /** leave Select mode (Done, Clear, Esc, a drop, Move to): the set empties */
  const endSelect = () => {
    setSel(new Set());
    setMenu(null);
    setRenaming(null);
  };
  /** Select all: the view's pictures join the set */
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
  /** Upload pictures where the open view says (the Upload tile, the file dialog, a drop) — pictures only (the rest skipped,
   *  one toast); Pictures → the chip's kind's top ("outfits" for All), her folder → "outfits" + ONE link POST at its path
   *  (uploadTargetOf). The list is read once at the end. */
  async function addFiles(files: File[]) {
    const pics = files.filter((f) => f.type.startsWith("image/"));
    if (pics.length < files.length) toast({ title: LIB_COPY.picturesOnly, detail: `${files.length - pics.length} skipped` });
    if (!pics.length) return;
    const into = uploadTargetOf(view);
    // the new pictures land in the open view: only the search and the filters are cleared (the window keeps its view)
    if (nav && filtering) nav.go({ q: "", filters: FILTERS_NONE });
    else if (searching) setQ("");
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

  /** link (`on`) or unlink pictures and a character — POST /api/wardrobe/links; the answer patches the pictures' links (no
   *  read again). `path` = the folder of hers (a link elsewhere of hers MOVES there; absent = her Raw — the route's default).
   *  Unlinking sends only the pictures linked to her. → the ids written, or null (nothing to write, or the write failed — a
   *  toast in words: the 503s' "not set up yet" among them). `note` = a line more in the toast. */
  async function linkIds(pick: readonly string[], c: LibCharacter, on: boolean, path?: string, note?: string): Promise<string[] | null> {
    const ids = [...new Set(pick)].filter((id) => {
      const it = items.find((x) => x.id === id);
      return !!it && (on || isLinked(it, c));
    });
    if (!ids.length || !c.id) return null;
    setBusy(true);
    try {
      // AS2: a write to her Done brings the pictures' clean outfit(s) to her Clean (the server's follow; the toast says so)
      const r = await linkWardrobeItemsFull(ids, c.id, on, path);
      lib.patchLinks(r.items);
      const where = on && path ? [c.name, ...linkPathWords(path)].join(" · ") : c.name;
      const detail = [note, !on ? LIB_COPY.unlinkedDetail : r.cleanFailed ? LIB_COPY.cleanAddFailed : r.cleanN ? LIB_COPY.cleanAdded(r.cleanN, c.name) : ""].filter(Boolean).join(" · ") || undefined;
      toast({ kind: "ok", title: on ? LIB_COPY.linkedTo(ids.length, where) : LIB_COPY.unlinkedFrom(ids.length, c.name), detail });
      return ids;
    } catch (e) {
      toast({ title: LIB_COPY.linkFailed, detail: errText(e) });
      return null;
    } finally {
      setBusy(false);
    }
  }

  /** "Remove from <name>" in her folder — the selection's links to her go (the pictures stay in Pictures). */
  async function unlinkSel() {
    if (!charFolder) return;
    const gone = await linkIds([...sel], charFolder, false);
    if (gone) setSel((s) => new Set([...s].filter((x) => !gone.includes(x))));
  }

  /** Add to… / Move to: a folder of hers chosen for these pictures (addToRow: the ticked one unlinks, another one links them
   *  all there — a link elsewhere of hers moves). */
  function chooseFolder(pick: readonly string[], ch: FolderChoice) {
    const c = roster.find((x) => x.id === ch.character);
    if (!c) return;
    const its = items.filter((x) => pick.includes(x.id));
    void linkIds(pick, c, addToRow(its, c, ch.path).link, ch.path);
  }

  /** RD1: Mark as done (to her Raw's Done folder) / Move back to Raw — the pictures' links to her move to `to`; the toast's
   *  Undo puts each back at the path it had. */
  async function moveDone(pick: readonly string[], c: LibCharacter, to: string) {
    const its = items.filter((x) => pick.includes(x.id) && isLinked(x, c));
    if (!its.length || !c.id) return;
    const moves = its.map((it) => ({ id: it.id, from: linkPathOf(it, { id: c.id }) ?? "raw" }));
    setBusy(true);
    try {
      // AS2: Mark as done brings the pictures' clean outfit(s) to her Clean; the Undo takes them back (compare-and-set)
      const r = await linkWardrobeItemsFull(moves.map((m) => m.id), c.id, true, to);
      lib.patchLinks(r.items);
      const undo = async () => {
        try {
          lib.patchLinks(await restoreLinkPaths(c.id, moves));
          if (r.cleanAdded.length) lib.patchLinks((await undoAssignedOutfits(r.cleanAdded)).items);
          toast({ kind: "ok", title: LIB_COPY.doneUndone });
        } catch (e) {
          toast({ title: LIB_COPY.linkFailed, detail: errText(e) });
        }
      };
      toast({
        kind: "ok",
        title: to === RAW_DONE_PATH ? LIB_COPY.markedDone : LIB_COPY.movedBackToRaw,
        detail: r.cleanFailed ? LIB_COPY.cleanAddFailed : r.cleanN ? LIB_COPY.cleanAdded(r.cleanN, c.name) : undefined,
        action: { label: LIB_COPY.doneUndo, run: () => void undo() },
      });
    } catch (e) {
      toast({ title: LIB_COPY.linkFailed, detail: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  /** SD2: a move out of the open character's folder — linked there, then unlinked here; one toast, with an Undo when it is
   *  exact (libraryDropModel.ts). → the pictures still to move (a failed write), or [] */
  async function moveIn(p: MovePlan): Promise<string[]> {
    const key = `lib-move-${++moveKey.current}`;
    toast({ key, kind: "ok", sticky: true, title: LIB_COPY.moving(p.moves, [p.to.name, ...linkPathWords(p.path)].join(" · ")) });
    setBusy(true);
    const d = await runMove(p, { link: (ids, c, path) => linkWardrobeItemsFull(ids, c, true, path), unlink: unlinkWardrobeItems, patch: lib.patchLinks });
    setBusy(false);
    // a write that failed may have been written in part: the Library as it stands
    if (d.failed) void refresh(true);
    const { undo } = d;
    toast({ key, ...moveToastOf(p, d), ...(undo ? { ms: UNDO_MS, action: { label: LIB_COPY.doneUndo, run: () => void undoMoveIn(undo, key) } } : {}) });
    if (!d.failed) return [];
    const done = new Set(p.leave.length ? d.left : d.there);
    return [...new Set([...p.link, ...p.leave])].filter((id) => !done.has(id));
  }
  async function undoMoveIn(u: MoveUndo, key: string) {
    toast({ key, kind: "ok", sticky: true, title: LIB_COPY.undoing });
    setBusy(true);
    try {
      const r = await runMoveUndo(u, { restore: restoreTrashRows, revert: undoAssignedOutfits, patch: lib.patchLinks });
      const detail = [r.missing > 0 && LIB_COPY.undoMissing(r.missing), r.skipped > 0 && LIB_COPY.undoSkipped(r.skipped)].filter(Boolean).join(" · ") || undefined;
      toast({ key, kind: "ok", title: LIB_COPY.movedBack(u.from.name), detail });
    } catch (e) {
      toast({ key, kind: "err", title: LIB_COPY.notMovedBack, detail: errText(e) });
    } finally {
      setBusy(false);
      invalidate(OUTFIT_PAIRS_KEY); // it names the unlinked pictures (the picture menu's Undo does the same)
      void refresh(true);
    }
  }
  /** SD2: pictures dropped on a folder of hers (`fromSel` = the whole selection) */
  async function dropIn(ids: readonly string[], c: LibCharacter, path: string, fromSel: boolean) {
    if (dropping.current) return toast({ title: LIB_COPY.dropBusy, detail: LIB_COPY.dropBusyDetail });
    const plan = dropPlanOf({ ids, items, open: charFolder, to: c, path });
    if (plan.kind === "here") return toast({ kind: "ok", title: LIB_COPY.alreadyIn([c.name, ...linkPathWords(path)].join(" · ")) });
    dropping.current = true;
    try {
      if (plan.kind === "add") {
        const done = await linkIds(plan.ids, c, true, path, plan.stays ? LIB_COPY.onlyAdded(plan.ids.length, plan.stays) : undefined);
        if (done && fromSel) endSelect(); // the mode left (the toast says where they went)
        return;
      }
      const rest = await moveIn(plan);
      if (!fromSel) return;
      if (rest.length) setSel(new Set(rest));
      else endSelect();
    } finally {
      dropping.current = false;
    }
  }

  /** a tile's drag (the page, desktop): the picture — or the whole selection when it is part of it — onto one of her folder
   *  rows moves (or adds) them there. */
  const dragTile = (id: string, e: DragEvent<HTMLElement>) => {
    const ids = selecting && sel.has(id) ? [...sel] : [id];
    dragIds.current = ids;
    e.dataTransfer.setData(LIB_DRAG_TYPE, ids.join("\n"));
    e.dataTransfer.effectAllowed = dragEffectOf(charFolder);
    // more than one picture → the stack under the cursor (the grab point near its centre); one keeps the browser's own ghost
    if (ids.length > 1) showDragStack(e.dataTransfer, dragStackOf(ids, items, id));
  };
  const dragTiles = page && !phone;
  /** RD5a: what the picture menu may do to this grid's selection (Move to: her folders, the set bar's menu) */
  const menuHost: MenuHost = {
    dropSel: (ids) => setSel((s) => (ids.some((x) => s.has(x)) ? new Set([...s].filter((x) => !ids.includes(x))) : s)),
    clearSel: () => setSel(new Set()),
    openMove: (ids) => {
      setSel(new Set(ids));
      setMenu("move");
    },
  };
  /** RD5a: a tile's right-click (the page, never a phone): Finder's rule (pictureMenuModel.menuTargets) */
  const tileMenu =
    o.onPictureMenu && !phone
      ? (e: { clientX: number; clientY: number }, id: string): boolean => {
          const t = menuTargets(id, selecting ? sel : new Set());
          if (!o.onPictureMenu?.({ x: e.clientX, y: e.clientY, ids: t.ids, host: menuHost })) return false;
          if (t.nextSel) setSel(new Set(t.nextSel));
          setMenu(null);
          return true;
        }
      : undefined;
  /** one of her folder rows as a drop target for dragged tiles (a hover state while one is over it) */
  const dropOn = (f: LibFolder): TreeRowDrop | undefined => {
    const c = f.character ? roster.find((x) => x.id === f.character) : undefined;
    if (!c || !dragTiles) return undefined;
    const ours = (e: DragEvent) => Array.from(e.dataTransfer.types).includes(LIB_DRAG_TYPE);
    return {
      onDragOver: (e) => {
        if (!ours(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = dragEffectOf(charFolder);
        setOver(f.path);
      },
      onDragLeave: (e) => {
        // onto another part of the same row (its icon, its name): still over it
        if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
        setOver((x) => (x === f.path ? null : x));
      },
      onDrop: (e) => {
        if (!ours(e)) return;
        e.preventDefault();
        setOver(null);
        const raw = e.dataTransfer.getData(LIB_DRAG_TYPE);
        const ids = raw ? raw.split("\n").filter(Boolean) : dragIds.current;
        void dropIn(ids, c, f.link ?? "clean", select && selecting && ids.length > 0 && ids.every((x) => sel.has(x)));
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
      // OP10 (LIB-10): the answered row in place of a read of the whole Library
      lib.patchItems([await moveWardrobeItem(it.id, { name })]);
      o.onChange?.();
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

  /** Move pictures into a folder path (a row update each); the ones already there are left alone. Tag as (tagIds) uses it
   *  with a kind's top folder; the kind follows (updateWardrobeItem). */
  async function moveIds(pick: readonly string[], path: string) {
    const ids = pick.filter((id) => {
      const it = items.find((x) => x.id === id);
      return it && (normalizeFolder(it.folder) ?? it.folder) !== path;
    });
    if (!ids.length) return;
    setBusy(true);
    const failed: string[] = [];
    const moved: WardrobeItem[] = [];
    await parallel(ids, 3, async (id) => {
      try {
        moved.push(await moveWardrobeItem(id, { folder: path })); // ONE folder per picture
      } catch (e) {
        failed.push(errText(e));
      }
    });
    // OP10 (LIB-10): the answered rows in place; a failure (the list may be out of step) still reads the Library again
    lib.patchItems(moved);
    if (failed.length) await refresh(true);
    o.onChange?.();
    setBusy(false);
    if (failed.length) toast({ title: LIB_COPY.tagFailed, detail: failed[0] });
  }

  /** Tag as: the pictures whose kind is not `kind` → PATCH { folder: LIBRARY_TOP[kind] } each (the kind follows the folder) */
  async function tagIds(pick: readonly string[], kind: WardrobeKind) {
    setMenu(null);
    await moveIds(toRetag(items.filter((x) => pick.includes(x.id)), kind), LIBRARY_TOP[kind]);
  }

  /** Delete pictures from the Library after the confirm (DN3: deleteAsk.ts — every model named, « Also delete its clean
   *  outfit / raw photo »; the rows go to the Trash, the files stay in storage) → the ids removed. */
  async function removeIds(pick: readonly string[]): Promise<string[]> {
    const asked = pick.length ? await askDelete(pick, { items, roster }) : null;
    if (!asked) return [];
    const ids = [...new Set(asked)];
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

  /** make a folder of hers under `parent` (her Raw / Clean, or a folder of hers) — a wardrobe_folders row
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
  /** the New folder field under one of her folders (the page's "…" → New folder; the phone's button) */
  const startNewFolder = (parent: string) => {
    setFolderMenu(null);
    setNewFolderDraft({ parent, draft: "" });
  };

  /** a folder row's "…" (the page): its menu opens at the "…" — under it, or over it near the window's foot — and a second
   *  click closes it. */
  const toggleFolderMenu = (path: string, el: HTMLElement) => {
    if (folderMenu?.path === path) return setFolderMenu(null);
    const r = el.getBoundingClientRect();
    const right = Math.max(8, window.innerWidth - r.right);
    setFolderMenu({ path, at: r.bottom + 60 <= window.innerHeight ? { top: r.bottom + 4, right } : { top: "auto", bottom: window.innerHeight - r.top + 4, right } });
  };

  /** delete an EMPTY folder after the shell's confirm — DELETE /api/wardrobe { folder } (a folder of hers — its
   *  wardrobe_folders rows and those under it; never a picture, never a link), then the Library read again; the open folder
   *  (or one under it) gone → its parent opens (her Raw / Clean). A refusal (400 / 409 — a picture landed in it meanwhile)
   *  toasts the route's words and reads the Library again. */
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
  // the phone page (its buttons have no menu — the sub-header carries the button): an EMPTY folder of hers open → Delete
  // folder; her Raw / Clean open (her row = her Clean) → New folder
  const openRow = folder ? tree.characters.find((f) => f.path === folder) : undefined;
  const phoneDelete = page && phone && !searching && !filtering && !!openRow && openRow.role === "sub" && canDelete(openRow.path);
  const phoneNew = page && phone && !searching && !filtering && !!openRow && openRow.role !== "sub";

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

  /** FL2: the page's Filters button; the Model section over Pictures only */
  const peopleRows = useMemo(() => (team.mode ? peopleRowsOf(team.people, people) : null), [team.mode, team.people, people]);
  const filtersButton = nav?.filters ? (
    <LibraryFiltersButton value={flt} onChange={setFilters} people={peopleRows} models={asked.folder === null ? roster.filter((c) => !!c.id) : null} phone={phone} />
  ) : null;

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

  // ── OP10 (LIB-2): the page's grid draws only the tiles near the screen (libraryGridModel.ts) — the order, Select all, the
  // paint and the counts stay on the whole view (`shown`). The window (no `select`) draws every tile, as before. ──
  const gridKey = gridKeyOf(view.folder, view.kind, q) + filtersKeyOf(flt);
  const [drawnKept, setDrawnKept] = useState<GridDrawn | null>(null);
  // an upload running draws the view to its end: its previews, the Upload tile's "Uploading 2 of 5" and then the new pictures
  // (at the end of their block) are its only feedback — the kept count keeps them drawn after the re-read
  const mustShow = select && data ? [current ? shown.findIndex((x) => isCurrent(x, current)) : -1, renaming ? shown.findIndex((x) => x.id === renaming.id) : -1, up ? shown.length - 1 : -1] : [];
  const drawnNow = gridKeptOf(drawnKept, gridKey, mustShow);
  if (select && drawnNow !== drawnKept) setDrawnKept(drawnNow); // React's "adjust state while rendering": the count kept for the view
  const drawn = select ? gridDrawnOf(shown.length, drawnNow) : shown.length;
  const allDrawn = drawn >= shown.length;
  const shownLen = useRef(0);
  useEffect(() => {
    shownLen.current = shown.length;
  });
  const drawMore = useCallback(() => setDrawnKept((k) => (k ? gridMoreOf(shownLen.current, k) : k)), [setDrawnKept]);
  // the tiles' callbacks, one stable object (a memoised tile never redraws for a new closure); the latest wiring read at the event
  const tileWire = useRef<TileWire | null>(null);
  useEffect(() => {
    tileWire.current = {
      open: (id) => {
        const it = items.find((x) => x.id === id);
        if (it) pick(it);
      },
      enter: enterSelect,
      toggle,
      drag: (id, e) => dragTile(id, e),
      menu: (id, e) => (tileMenu ? tileMenu(e, id) : false),
      retry: (id) => o.onRetry?.(id),
      draft: (id, v) => setRenaming({ id, draft: v }),
      save: () => void saveRename(),
    };
  });
  const [tileActs] = useState<TileWire>(() => ({
    open: (id) => tileWire.current?.open(id),
    enter: (id) => tileWire.current?.enter(id),
    toggle: (id) => tileWire.current?.toggle(id),
    drag: (id, e) => tileWire.current?.drag(id, e),
    menu: (id, e) => tileWire.current?.menu(id, e) ?? false,
    retry: (id) => tileWire.current?.retry(id),
    draft: (id, v) => tileWire.current?.draft(id, v),
    save: () => tileWire.current?.save(),
  }));

  // the page's grid (the Library page, her section) — Trending's Select mode: a memoised tile of primitives (LibTile)
  const tiles = (select && page && inAllOutfits ? [] : drawn < shown.length ? shown.slice(0, drawn) : shown).map((it) => {
    const slug = librarySlug(it);
    const cur = isCurrent(it, current);
    const on = sel.has(it.id);
    const editing = renaming?.id === it.id;
    const by = saverName(team.mode, it.uploaded_by, people);
    if (select) {
      return (
        <LibTile
          key={it.id}
          id={it.id}
          src={thumbUrl(it.url, 200)}
          slug={slug}
          by={by}
          byTip={by ? `${LIB_COPY.addedBy}: ${saverRowOf(by, it.created_at)}` : null}
          dt={savedOnDate(it.created_at)}
          cur={cur}
          on={on}
          selecting={selecting}
          phone={phone}
          draft={editing ? (renaming?.draft ?? "") : null}
          paint={paint}
          clean={o.cleanOf ? (o.cleanOf(it.id) ?? null) : undefined}
          drags={dragTiles}
          menu={!!tileMenu}
          acts={tileActs}
        />
      );
    }
    const on_ = savedOnDate(it.created_at);
    const img = (
      <>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={thumbUrl(it.url, 200)} alt={slug} loading="lazy" decoding="async" draggable={false} onError={thumbFallback} />
        {by && (
          <span className="by" title={`${LIB_COPY.addedBy}: ${saverRowOf(by, it.created_at)}`}>
            <span className="nm">{by}</span>
            {on_ && <span className="dt">· {on_}</span>}
          </span>
        )}
      </>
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

  /** the kind chips over Pictures — All · Clothing · Backgrounds · Misc (the open one lit); `phone` = the second row's buttons */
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
        {/* RD1n: the pictures (or her id → her name) not read yet → skeletons, never an empty grid */}
        {!data || pendingChar ? <SkeletonCells /> : tiles}
        {allDrawn && pending}
        {allDrawn && uploadTile}
      </div>
      {data && !pendingChar && !allDrawn && <DrawMore n={drawn} onMore={drawMore} />}
      {data && empty && !pendingChar && filtering && <NothingMatches onClear={() => nav?.go({ kind: null, q: "", filters: FILTERS_NONE })} />}
      {data && empty && !pendingChar && !filtering && (
        <div className="lib-empty">{searching ? LIB_COPY.emptySearch : charFolder ? (o.emptyLinked ?? LIB_COPY.nothingLinked) : LIB_COPY.emptyFolder}</div>
      )}
    </div>
  );

  // the sub-header's menus (one at a time; the set bar's only while the tiles toggle): Tag as (Pictures), Move to (her
  // folders), Add to… (every character's folders — the phone page's only; the desktop drags onto her rows)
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
          // Move to never unlinks; the set moved — Select mode is left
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
        // in her folder a link is removed, never the picture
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

  /** the New folder field under one of her folders (Enter makes it, Esc / an empty blur drops it) */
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

  /** the desktop tree (the characters' folders under "Characters", then Pictures); `extra` = the frame's own class.
   *  RD4 (2026-12-07): with 30 models the list is long — All outfits (top) and Pictures (bottom) stay put outside its
   *  scroll, and past 8 models « Search models » sits under "Characters" (her rows shown only for the names that match). */
  const herRows = tree.characters.filter((f) => f.role === "her");
  const treeSearch = showModelSearch(herRows.length);
  const treeHits = treeSearch && treeQ.trim() ? new Set(filterModels(herRows.map((f) => ({ id: f.character ?? "", name: f.label })), treeQ).map((m) => m.id)) : null;
  const treeChars = treeHits ? tree.characters.filter((f) => !!f.character && treeHits.has(f.character)) : tree.characters;
  const treeNav = (extra?: string) => (
    <nav className={cls("lib-tree", extra)} aria-label={LIB_COPY.folders}>
      {/* RD1k: Library › All outfits — every model's outfits, above Characters (the page only) */}
      {page && (
        <button
          type="button"
          className={cls("lib-frow libp-allrow", isAllOutfitsFolder(folder) && "on")}
          aria-current={isAllOutfitsFolder(folder) ? "true" : undefined}
          data-folder={ALL_OUTFITS_FOLDER}
          {...tipAttrs({ name: LIB_COPY.allOutfits, say: LIB_COPY.allOutfitsTip })}
          onClick={() => openFolder(ALL_OUTFITS_FOLDER)}
        >
          {Ic.hanger()}
          <span className="n">{LIB_COPY.allOutfits}</span>
        </button>
      )}
      {(tree.characters.length > 0 || !rosterReady) && <span className="lib-tgrp">{LIB_COPY.characters}</span>}
      {treeSearch && <ModelSearchField q={treeQ} onQ={setTreeQ} className="lib-tsearch" autoFocus={false} />}
      <div className="list" onScroll={page ? () => setFolderMenu(null) : undefined}>
        {/* RD1n: the characters not read yet → skeleton rows, never "no Characters" */}
        {!rosterReady && !tree.characters.length
          ? [0, 1, 2].map((i) => (
              <span key={i} className="lib-frow lib-skrow" aria-hidden="true" data-skeleton="">
                <span className="rs-skel" />
              </span>
            ))
          : treeChars.flatMap(charRow)}
        {treeHits && !treeChars.length && <NoModelMatch />}
      </div>
      <TreeRow f={tree.pictures} on={folder === null} onClick={() => openFolder(null)} />
    </nav>
  );

  /** the phone's sideways buttons, row 1: the characters (her Clean's count; lit while any folder of hers is open), then
   *  Pictures; `extra` = the frame's own class */
  const folderButtons = (extra?: string) => (
    <nav className={cls("lib-fbtns", extra)} aria-label={LIB_COPY.folders}>
      {page && <FolderButton label={LIB_COPY.allOutfits} icon={Ic.hanger()} count={0} on={isAllOutfitsFolder(folder)} onClick={() => openFolder(ALL_OUTFITS_FOLDER)} />}
      {!rosterReady &&
        !tree.characters.length &&
        [0, 1].map((i) => (
          <span key={i} className="lib-fbtn lib-skbtn" aria-hidden="true" data-skeleton="">
            <span className="rs-skel" />
          </span>
        ))}
      {tree.characters
        .filter((f) => f.role === "her")
        .map((f) => (
          <FolderButton key={f.path} label={f.label} icon={Ic.person()} count={f.count} on={!!f.character && characterIdOf(folder) === f.character} onClick={() => openFolder(f.path)} />
        ))}
      <FolderButton label={LIB_COPY.pictures} icon={Ic.all()} count={items.length} on={folder === null} onClick={() => openFolder(null)} />
    </nav>
  );

  /** the phone's row 2: a character open → her folders (Raw · her raw folders · Clean · her style folders — the open one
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

  /** the sub-header's line outside Manage: the heading · the count · spacer · the hint (null = none); the phone page:
   *  Delete folder (an empty folder of hers) or New folder (her Raw / Clean) in place of the count */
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
  /** the phone's New folder field (under the sub-header while it is open) */
  const phoneNewField = phone && newFolder ? newFolderField(0, "ph") : null;
  const manageLabel = <span className="h tnum">{LIB_COPY.selectLabel(sel.size)}</span>;

  return {
    data,
    items,
    rows,
    /** the one tree */
    tree,
    view,
    folder,
    kind: view.kind,
    /** the open character's folder (her), else null; `open` adds the link path the view shows */
    charFolder,
    open,
    /** Add to…'s folders (every character's; her character page: her Clean ones) and Move to's (the open character's) */
    choices,
    herChoices,
    scope,
    /** where an upload / a drop lands, in the view's words ("Pictures", "Backgrounds", "Anna Lush / Clean / gym girl") */
    uploadWords: viewWords(uploadViewOf(view), roster),
    q,
    searching,
    /** FL2: the page's filters — All outfits' view filters its own cards by them (`key` = one state, one text) */
    filters: { on: filtering, passes, key: filtering ? `${filtersKeyOf(flt)}@${today}` : "", clear: () => setFilters(FILTERS_NONE) },
    shown,
    heading,
    manage,
    sel,
    busy,
    toggleManage,
    /** Select mode (the page, her section): on while the set holds a picture; the set bar's numbers, live rule and verbs */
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
    /** DN3: the grid's selection host (the set bar's Delete drops what it deleted) */
    menuHost,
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
    moveDone,
    makeFolder,
    startNewFolder,
    deleteFolderAt,
    canDelete,
    toggleFolderMenu,
    folderMenu,
    closeFolderMenu: () => setFolderMenu(null),
    parts: { searchField, filtersButton, grid, moveMenu, actions, fileInput, treeNav, folderButtons, subButtons, subLine, manageLabel, phoneNewField, newFolderField },
  };
}

export type LibraryBody = ReturnType<typeof useLibraryBody>;

/** the picture under the pointer (its tile's data-id) — the paint's finder */
const tileIdOf = (el: Element): string | null => el.closest(".lib-tile[data-id]")?.getAttribute("data-id") ?? null;

/** a tile of the page's grid in Trending's Select mode — the same gestures as Trending and the Feed (src/lib/ui/useHold.ts):
 *  outside the mode a click opens the detail; the hover box (desktop: the checkbox at the top-left — it fades in on hover /
 *  keyboard focus, library.css), Space or a hold (450 ms) enter it with this picture picked. In the mode a click / a tap / a
 *  hold toggles (the detail stays shut). A MOUSE press that moves past 8 px paints: this picture first (its hold's action),
 *  then every picture the pointer enters takes the same value (usePaint, in the grid). Touch never paints (a drag scrolls).
 *  `onDrag` (the desktop page): the picture — or the selection it is part of — onto her rows. Which a mouse press is, a drag
 *  or a paint: useHold.ts dragAction, Saved's rule (SD2) — a selected tile's picture drags the whole selection, its checkbox
 *  paints, an unselected tile paints before the hold's 450 ms and drags alone after it. On the desktop a hold in the mode
 *  does nothing by itself, so a held drag of the selection keeps it whole. One element in both modes: a paint that enters the mode keeps
 *  the pointer on the pressed tile. */
function SelectTile({ id, slug, img, caption, cur, on, selecting, phone, editing, paint, badge, onDrag, onOpen, onEnter, onToggle, onMenu }: {
  id: string;
  slug: string;
  img: ReactNode;
  caption: ReactNode;
  cur: boolean;
  on: boolean;
  selecting: boolean;
  phone: boolean;
  editing: boolean;
  /** the grid's paint (null: a drag does nothing) */
  paint: Paint | null;
  /** RD2b: the Clean outfits badge, bottom-left on the picture */
  badge?: ReactNode;
  onDrag?: (e: DragEvent<HTMLElement>) => void;
  onOpen: () => void;
  onEnter: () => void;
  onToggle: () => void;
  /** RD5a: the right-click menu (a mouse / keyboard context menu; a touch hold keeps selecting) */
  onMenu?: (e: { clientX: number; clientY: number }) => boolean;
}) {
  // the hold's action (holdAction: in the mode the toggle, outside it the way in) and the value a paint from here sets
  const act = editing ? null : selecting ? onToggle : onEnter;
  const value = editing ? null : paintAction({ select: selecting, may: true, enter: true, picked: on });
  const startPaint =
    paint && act && value !== null
      ? (p: HoldPointer) => {
          act();
          paint.start(id, value, p);
        }
      : null;
  const drags = !!onDrag && !phone;
  // SD2: the mouse press on a tile that drags, for dragAction (null = none, or touch / pen)
  const press = useRef<DragPress | null>(null);
  // the desktop's hold in the mode is armed (a paint needs it) but does nothing: the release clicks as usual
  const held = act && !phone && selecting ? () => holdOnDragTile(press.current, () => false) : act;
  const hold = useHold(held, {
    paint: startPaint && drags ? (p) => (dragAction(press.current, performance.now()) === "drag" ? false : startPaint(p)) : startPaint,
  });
  // RD5a: the last press's pointer — a touch hold's contextmenu stays the hold's (useHold), never the picture menu
  const lastPointer = useRef<string>("mouse");
  const keys = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (editing) return;
    if (selecting && (e.key === " " || e.key === "Enter")) {
      e.preventDefault();
      onToggle();
    } else if (!selecting && e.key === " ") {
      // Space picks (the mode on with this picture), Enter opens
      e.preventDefault();
      onEnter();
    } else if (!selecting && e.key === "Enter") {
      e.preventDefault();
      onOpen();
    }
  };
  return (
    <div className="lib-cell">
      <div
        role="button"
        tabIndex={0}
        className={cls("lib-tile", selecting && "manage", selecting ? on && "on" : cur && "cur")}
        aria-pressed={selecting ? on : undefined}
        title={slug}
        data-id={id}
        draggable={drags && !editing ? true : undefined}
        onDragStart={
          drags && !editing
            ? (e) => {
                // a paint, not a drag onto a folder (the clock read here: Chrome builds dragstart from the mousedown, so its
                // timeStamp is the press's own)
                if (dragAction(press.current, performance.now()) === "paint") {
                  e.preventDefault();
                  return;
                }
                onDrag?.(e);
              }
            : undefined
        }
        onClick={(e) => {
          if (editing) return;
          if (selecting) onToggle();
          else if (!phone && (e.target as Element).closest?.("[data-pickbox]")) onEnter();
          else onOpen();
        }}
        onKeyDown={keys}
        onKeyUp={(e) => e.key === " " && e.preventDefault()}
        {...hold}
        onPointerDown={(e) => {
          press.current = drags && !editing ? dragPressOf(e, selecting && on, performance.now()) : null;
          lastPointer.current = e.pointerType;
          hold.onPointerDown(e);
        }}
        onContextMenu={(e) => {
          hold.onContextMenu(e);
          if (!onMenu || lastPointer.current === "touch") return;
          // RD5b: the keyboard's menu key (no pointer) → anchored to the focused tile
          const at = menuPointOf(e, e.currentTarget.getBoundingClientRect());
          if (onMenu({ clientX: at.x, clientY: at.y })) e.preventDefault();
        }}
      >
        <span className="pic">
          {img}
          {selecting ? <span className="box" data-selbox={drags ? "" : undefined}>{on && Ic.tick(phone ? 13 : 12)}</span> : !phone && <span className="box hov" aria-hidden="true" data-pickbox="" title={LIB_COPY.select} />}
          {badge}
        </span>
        {caption}
      </div>
    </div>
  );
}

/** OP10: a tile's callbacks, by picture id — one stable object for the whole grid (useLibraryBody's tileActs) */
type TileWire = {
  open: (id: string) => void;
  enter: (id: string) => void;
  toggle: (id: string) => void;
  drag: (id: string, e: DragEvent<HTMLElement>) => void;
  menu: (id: string, e: { clientX: number; clientY: number }) => boolean;
  retry: (id: string) => void;
  draft: (id: string, v: string) => void;
  save: () => void;
};

/** OP10 (LIB-2): the page grid's tile — memoised on primitives (the Clean state is the same object while it does not change),
 *  so a select, a hover, an open detail or a Clean poll redraws only the tiles whose own values changed. It draws what the
 *  grid drew before (the thumb, the « added by » tag, the caption or the rename field, the badge) through SelectTile. */
const LibTile = memo(function LibTile({ id, src, slug, by, byTip, dt, cur, on, selecting, phone, draft, paint, clean, drags, menu, acts }: {
  id: string;
  src: string;
  slug: string;
  by: string | null;
  byTip: string | null;
  dt: string | null;
  cur: boolean;
  on: boolean;
  selecting: boolean;
  phone: boolean;
  /** the rename's draft (this picture's caption is the field); null = not renaming it */
  draft: string | null;
  paint: Paint | null;
  /** undefined = the grid shows no badges; null = none for this picture */
  clean: CleanItem | null | undefined;
  drags: boolean;
  menu: boolean;
  acts: TileWire;
}) {
  const editing = draft !== null;
  const img = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={slug} loading="lazy" decoding="async" draggable={false} onError={thumbFallback} />
      {by && (
        <span className="by" title={byTip ?? undefined}>
          <span className="nm">{by}</span>
          {dt && <span className="dt">· {dt}</span>}
        </span>
      )}
    </>
  );
  const caption = editing ? (
    <input
      className="lib-rename"
      autoFocus
      aria-label={LIB_COPY.rename}
      value={draft}
      onChange={(e) => acts.draft(id, e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === "Enter") acts.save();
      }}
      onBlur={() => acts.save()}
    />
  ) : (
    <span className={cls("cap", !selecting && cur && "ink")}>{slug}</span>
  );
  return (
    <SelectTile
      id={id}
      slug={slug}
      img={img}
      caption={caption}
      cur={cur}
      on={on}
      selecting={selecting}
      phone={phone}
      editing={editing}
      paint={paint}
      badge={clean === undefined ? undefined : <CleanBadge st={clean} onRetry={() => acts.retry(id)} />}
      onDrag={drags && !editing ? (e) => acts.drag(id, e) : undefined}
      onOpen={() => acts.open(id)}
      onEnter={() => acts.enter(id)}
      onToggle={() => acts.toggle(id)}
      onMenu={menu && !editing ? (e) => acts.menu(id, e) : undefined}
    />
  );
});

/** OP10: the end of a partly drawn grid — once it comes within GRID_AHEAD_PX of its scroller's edge, `onMore` (more tiles).
 *  Observed against the nearest scrolling ancestor (a tile out of a scroller is clipped, so the window would never see it);
 *  `n` re-arms it after each step (a screen that still shows the end asks again). */
function DrawMore({ n, onMore }: { n: number; onMore: () => void }) {
  const end = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = end.current;
    if (!el || typeof IntersectionObserver !== "function") return;
    let root: Element | null = el.parentElement;
    while (root && !/(auto|scroll)/.test(getComputedStyle(root).overflowY)) root = root.parentElement;
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && onMore(), { root, rootMargin: `${GRID_AHEAD_PX}px 0px` });
    io.observe(el);
    return () => io.disconnect();
  }, [n, onMore]);
  return <div ref={end} className="lib-more" aria-hidden="true" data-drawn={n} />;
}

/** a tree row as a drop target (one of her folder rows on the page — dragged tiles move or are added there) */
export type TreeRowDrop = { onDragOver: (e: DragEvent) => void; onDragLeave: (e: DragEvent) => void; onDrop: (e: DragEvent) => void };

/** RD1b: `title` = its hover tip; `tail` = what ends the row (the Studio's Save to Library picker: the ✓ of the pick) */
export function TreeRow({ f, on, over = false, drop, onClick, title, tail }: { f: LibFolder; on: boolean; over?: boolean; drop?: TreeRowDrop; onClick: () => void; title?: string; tail?: ReactNode }) {
  return (
    <button
      type="button"
      className={cls("lib-frow", on && "on", over && "over")}
      style={{ paddingLeft: 8 + f.depth * 18 }}
      aria-current={on ? "true" : undefined}
      title={title}
      data-folder={f.path}
      onClick={onClick}
      onDragOver={drop?.onDragOver}
      onDragLeave={drop?.onDragLeave}
      onDrop={drop?.onDrop}
    >
      {f.role === "pictures" ? Ic.all() : f.role === "her" ? Ic.person() : f.agent ? Ic.agent() : Ic.folder()}
      <span className="n">{f.label}</span>
      {tail}
    </button>
  );
}

/** RD1n: the grid while its reads are pending — the site's skeleton sheen (.rs-skel, rs.css §7) in the tile's own box, so the
 *  grid never reads "empty" before the data has arrived */
export function SkeletonCells({ n = 14 }: { n?: number }) {
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="lib-cell" aria-hidden="true" data-skeleton="">
          <div className="lib-tile lib-skel">
            <span className="pic">
              <span className="rs-skel" />
            </span>
            <span className="cap">
              <span className="lib-skline">
                <span className="rs-skel" />
              </span>
            </span>
          </div>
        </div>
      ))}
    </>
  );
}

/** RD1n: a count not read yet — a short sheen in place of the number (never a false "0") */
export function SkeletonCount() {
  return (
    <span className="k lib-skk" aria-hidden="true">
      <span className="rs-skel" />
    </span>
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

/** "Add to…" / Move to: her folders (or every character's) on the popup glass, a tick on the one the pictures are in
 *  (addToRow — every row a toggle). `short` = one character's folders: the row reads "Clean · gym girl" (her name left
 *  out). `className` = the frame's (the detail's libp-dmenu look). */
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
  // RD4: every character's folders (not `short`) past 8 models — « Search models » on top, the models whose folders hold
  // the pictures first (the order taken when it opens), then by name; the rows scroll under the field
  const models = short ? [] : [...new Map(choices.map((ch) => [ch.character, { id: ch.character, name: ch.name }])).values()];
  const search = showModelSearch(models.length);
  const [q, setQ] = useState("");
  const [order] = useState<string[]>(() => {
    if (!search) return [];
    const on = new Set(choices.filter((ch) => rowOf(ch).on).map((ch) => ch.character));
    return [...models].sort((a, b) => Number(on.has(b.id)) - Number(on.has(a.id)) || byName(a, b)).map((m) => m.id);
  });
  const hits = search && q.trim() ? new Set(filterModels(models, q).map((m) => m.id)) : null;
  const pos = new Map(order.map((id, i) => [id, i]));
  const list = (search ? [...choices].sort((a, b) => (pos.get(a.character) ?? 1e9) - (pos.get(b.character) ?? 1e9)) : choices).filter((ch) => !hits || hits.has(ch.character));
  return (
    <>
      <button type="button" className="lib-menu-scrim" aria-label={LIB_COPY.close} onClick={onClose} />
      <div className={cls("lib-menu hl-pop libp-amenu", className)} role="menu" aria-label={label}>
        {search && <ModelSearchField q={q} onQ={setQ} />}
        <div className="ml-rows">
        {list.map((ch) => {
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
        {hits && !list.length && <NoModelMatch />}
        </div>
      </div>
    </>
  );
}

/** Tag as: the three kinds (Clothing · Backgrounds · Misc), a tick on `current` (the picture's kind; the selection's when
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

/** where a folder row's menu sits — fixed at its "…" (under it; over it near the window's foot). */
export type MenuAt = { top: number | "auto"; bottom?: number; right: number };

/** a folder row's menu (the page's "…" — the popup glass, the tree's 30 px rows, over a transparent scrim): Delete
 *  folder, live only while the folder holds no picture (`empty` — canDeleteFolder), else off with its title; her Raw /
 *  Clean rows' menu has New folder instead (`onNew`). Fixed at the "…" (`at`; the tree's list scrolls — a scroll closes
 *  it). There is no folder rename in the Library. */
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

/** a character's folder (from the tree's path) → { id, path } — the frames' small helper (her row → her Clean). */
export const herFolderOf = (path: string | null | undefined) => readCharacterFolder(path);
