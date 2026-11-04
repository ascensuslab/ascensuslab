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

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { confirm } from "@/components/ui/Dialog";
import { toast } from "@/components/ui/feedback";
import { fetchCharacters, type CharacterWithAssets } from "@/lib/characters";
import { invalidate } from "@/lib/clientCache";
import { parallel } from "@/lib/parallel";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { uploadFile } from "@/lib/uploadClient";
import {
  LIBRARY_KEY,
  addWardrobeItem,
  createLibraryFolder,
  fetchLibrary,
  kindOfFolder,
  librarySlug,
  moveWardrobeItem,
  normalizeFolder,
  removeWardrobeItem,
  wardrobeScope,
  type WardrobeFolderRow,
  type WardrobeItem,
} from "@/lib/wardrobe";
import {
  LIB_COPY,
  folderPictures,
  headingOf,
  isCurrent,
  libraryTree,
  manageLive,
  newFolderPath,
  openFolderOf,
  phoneFolderParts,
  searchPictures,
  uploadCaptionOf,
  uploadFolderOf,
  type LibCharacter,
  type LibFolder,
} from "./libraryModel";

export const cls = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(" ");
export const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** A picture's natural size from its (object) URL; null when it can't be read. */
function imageSize(src: string): Promise<{ w: number; h: number } | null> {
  return new Promise((resolve) => {
    const img = new window.Image();
    img.onload = () => resolve(img.naturalWidth > 0 ? { w: img.naturalWidth, h: img.naturalHeight } : null);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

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
};

/** The data a golden starts from instead of the first read (the window's `characters` are names; the page's golden also
 *  gives `roster` — the characters with their default outfits). */
export type LibraryPreload = { items: WardrobeItem[]; folders: WardrobeFolderRow[]; characters: string[]; roster?: LibCharacter[] };

const rosterOf = (cs: readonly CharacterWithAssets[]): LibCharacter[] =>
  cs.map((c) => ({ id: c.id, name: c.name, default_outfit_id: c.default_outfit_id ?? null }));

/** The Library's data: every picture + the folders that exist without pictures, read once and again after a change; the
 *  characters (their names order the tree; the page also reads their default outfits — LB1). */
export function useLibraryData(preload?: LibraryPreload) {
  const [data, setData] = useState<{ items: WardrobeItem[]; folders: WardrobeFolderRow[] } | null>(
    preload ? { items: preload.items, folders: preload.folders } : null,
  );
  const [roster, setRoster] = useState<LibCharacter[]>(
    () => preload?.roster ?? (preload?.characters ?? []).map((name) => ({ id: "", name, default_outfit_id: null })),
  );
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
      .catch(() => {});
  }, []);
  useEffect(() => {
    queueMicrotask(() => void refresh());
    readRoster();
  }, [refresh, readRoster]);
  return { data, chars, roster, setRoster, refresh, readRoster };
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
};

export function useLibraryBody(o: LibraryBodyOptions) {
  const { phone, lib, want, current, none, nav, chipOf, tick = true } = o;
  const { data, chars, refresh } = lib;
  const items = useMemo(() => data?.items ?? [], [data]);
  const tree = useMemo(() => libraryTree(items, data?.folders ?? [], chars), [items, data, chars]);
  // the open folder: null = Everything; undefined = not chosen yet (the first read decides — openFolderOf). The page's comes
  // from its URL: a folder the tree does not have (once read) is Everything.
  const [chosen, setChosen] = useState<string | null | undefined>(undefined);
  const [qState, setQState] = useState("");
  const folder = nav
    ? nav.folder !== null && data && !tree.some((f) => f.path === nav.folder)
      ? null
      : nav.folder
    : chosen === undefined
      ? data
        ? openFolderOf(tree, items, want, current)
        : null
      : chosen;
  const q = nav ? nav.q : qState;
  const setQ = (v: string) => (nav ? nav.go({ q: v }) : setQState(v));
  const [manage, setManage] = useState(false);
  const [sel, setSel] = useState<ReadonlySet<string>>(() => new Set());
  const [renaming, setRenaming] = useState<{ id: string; draft: string } | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const [newFolder, setNewFolder] = useState<string | null>(null);
  const [up, setUp] = useState<Up | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const uid = useRef(0);
  const state = useRef({ renaming, moveOpen, newFolder });
  const esc = useRef({ onEscape: o.onEscape, grab: o.grabEsc });
  useEffect(() => {
    state.current = { renaming, moveOpen, newFolder };
    esc.current = { onEscape: o.onEscape, grab: o.grabEsc };
  });

  const searching = q.trim().length > 0;
  const shown = useMemo(() => searchPictures(items, q) ?? folderPictures(items, folder), [items, q, folder]);
  const heading = headingOf(folder, q);
  const live = manageLive(sel.size);
  const showNone = none && !manage && !searching;
  const empty = shown.length === 0;

  // Esc (capture: the page under the window never sees it): a rename, the Move-to menu, a new-folder field first, then the
  // frame's own (the window closes; the page closes its detail)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (document.querySelector(".rs-modal-ov")) return; // a confirm owns its Esc
      const s = state.current;
      const own = !!s.renaming || s.moveOpen || s.newFolder !== null;
      if (own || esc.current.grab) {
        e.preventDefault();
        e.stopPropagation();
      }
      if (s.renaming) setRenaming(null);
      else if (s.moveOpen) setMoveOpen(false);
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
  };

  // ── writes (the old wardrobe finder's logic, kept) ──
  async function addFiles(files: File[]) {
    const pics = files.filter((f) => f.type.startsWith("image/"));
    if (pics.length < files.length) toast({ title: "Pictures only", detail: `${files.length - pics.length} skipped` });
    if (!pics.length) return;
    const into = uploadFolderOf(folder);
    const kind = kindOfFolder(into);
    if (nav) {
      // the new pictures land in the folder: show it (the page: one URL write)
      if (searching || folder === null) nav.go({ ...(folder === null ? { folder: into } : {}), ...(searching ? { q: "" } : {}) });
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
    const failed: string[] = [];
    await parallel(batch, 3, async ({ file, preview, uid: id }) => {
      try {
        const size = await imageSize(preview);
        const url = await uploadFile(file, { scope: wardrobeScope(kind) });
        await addWardrobeItem({ kind, folder: into, url, name: file.name, width: size?.w ?? null, height: size?.h ?? null });
      } catch (e) {
        failed.push(`${file.name}: ${errText(e)}`);
      } finally {
        setUp((u) => (u ? { ...u, done: u.done + 1, previews: u.previews.filter((p) => p.uid !== id) } : u));
      }
    });
    await changed();
    setUp((u) => (u && u.done >= u.total ? null : u));
    for (const b of batch) URL.revokeObjectURL(b.preview);
    if (failed.length) toast({ title: "Upload failed", detail: failed.join(" · ") });
  }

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
    const path = newFolderPath(folder, draft);
    if (!path) return;
    try {
      await createLibraryFolder(path);
      await changed();
      openFolder(path);
    } catch (e) {
      toast({ title: "The folder could not be made", detail: errText(e) });
    }
  }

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
        <button type="button" className={cls("lib-tile", cur && "cur")} title={slug} data-id={it.id} onClick={() => pick(it)}>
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
        <span className="cap faint">{uploadCaptionOf(folder)}</span>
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
      {data && empty && <div className="lib-empty">{searching ? LIB_COPY.emptySearch : LIB_COPY.emptyFolder}</div>}
    </div>
  );

  const moveMenu = moveOpen ? <FolderMenu tree={tree} onPick={(path) => void moveTo(path)} onClose={() => setMoveOpen(false)} /> : null;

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
        onClick={() => setMoveOpen((o) => !o)}
      >
        {LIB_COPY.moveTo}
        {Ic.chev()}
      </button>
      <button
        type="button"
        className="lib-act"
        style={{ opacity: live.remove && !busy ? 1 : 0.35 }}
        disabled={!live.remove || busy}
        onClick={() => void removeIds([...sel])}
      >
        {LIB_COPY.remove}
      </button>
    </>
  );

  const fileInput = <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={onFiles} />;

  /** the desktop tree (Everything, the folders, New folder at the foot); `extra` = the frame's own class */
  const treeNav = (extra?: string) => (
    <nav className={cls("lib-tree", extra)} aria-label={LIB_COPY.folders}>
      <div className="list">
        <TreeRow f={null} on={!searching && folder === null} onClick={() => openFolder(null)} />
        {tree.map((f) => (
          <TreeRow key={f.path} f={f} on={!searching && folder === f.path} onClick={() => openFolder(f.path)} />
        ))}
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
      <FolderButton label={LIB_COPY.everything} icon={Ic.all()} count={items.length} on={!searching && folder === null} onClick={() => openFolder(null)} />
      {tree.map((f) => {
        const parts = phoneFolderParts(f.path);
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
      {data && <span className="c tnum">{LIB_COPY.count(shown.length)}</span>}
      <span className="sp" />
      {hint !== null && <span className="hint">{hint}</span>}
    </>
  );
  const manageLabel = <span className="h tnum">{LIB_COPY.selectLabel(sel.size)}</span>;

  return {
    data,
    items,
    tree,
    folder,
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
    renameItem,
    moveIds,
    removeIds,
    parts: { searchField, grid, moveMenu, actions, fileInput, treeNav, folderButtons, subLine, manageLabel },
  };
}

export type LibraryBody = ReturnType<typeof useLibraryBody>;

export function TreeRow({ f, on, onClick }: { f: LibFolder | null; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className={cls("lib-frow", on && "on")}
      style={{ paddingLeft: 8 + (f?.depth ?? 0) * 18 }}
      aria-current={on ? "true" : undefined}
      data-folder={f?.path ?? ""}
      onClick={onClick}
    >
      {f === null ? Ic.all() : f.agent ? Ic.agent() : Ic.folder()}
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
