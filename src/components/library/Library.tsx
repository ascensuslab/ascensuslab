"use client";

// The Library (Hairline U5, 2026-10-12 — round 7 CHANGES §7 "Library" (all of it); the phone package CHANGES §4
// "Library (P-Library.dc.html)"; docs/HAIRLINE_PLAN.md D16 "Outfit names show the Library slug").
// The wardrobe (outfits, backgrounds, props) in folders, one window: a folder tree, search, upload, Manage. One click on
// a picture (or None) picks it for the row / node that opened the Library and closes the window. It replaces the old
// wardrobe finder (deleted in U8); its logic is kept (upload = the presign upload into the open folder, three at a time; move = a row
// update; remove = the ROW only — the file stays in storage: originals are sacred), restyled.
//   Desktop: the modal 1040 × 700 centred on the popup glass over a blurred scrim (the scrim is not a control), the
//   54 px header (title · the context line · search 240 · Upload · Manage / Done · Close), the 230 px tree (Everything,
//   the folders — libraryModel.libraryTree — 18 px a level, the sparkle on the agent's, New folder at the foot), the
//   content (the 46 px sub-header: "{folder} · n pictures · Click to pick" / Results for “q” / the Manage label +
//   Rename · Move to · Remove), the grid repeat(7) gap 12 / 6: None first (picking, not searching), the 9:16 tiles with
//   the slug, the current pick ringed + ticked, the Upload tile last ("to {folder}"), the empty line under it.
//   Phone (≤ 700 px): the tall sheet from top 44 (grabber · header · search 44 · the sideways folder buttons with
//   counts · the 40 px sub-header · the 3-across 3:4 grid · the 80 px bottom bar: Upload | Manage, managing: Rename ·
//   Move to · Remove · Done); the scrim closes it.
// Esc closes (a rename or the Move-to menu takes Esc first; a confirm owns its own). Behaviour not drawn and chosen
// here (NOTES): Rename edits the one selected picture's name inline (Enter saves, Esc cancels); Move to opens a folder
// menu on the popup glass; Remove asks first (LIB_COPY.removeBody says the file stays); New folder is an inline field
// (a wardrobe_folders row inside the open folder); the Upload tile counts "2 of 5" while files go up.

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { confirm } from "@/components/ui/Dialog";
import { toast } from "@/components/ui/feedback";
import { fetchCharacters } from "@/lib/characters";
import { invalidate } from "@/lib/clientCache";
import { parallel } from "@/lib/parallel";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { uploadFile } from "@/lib/uploadClient";
import { useIsPhone } from "@/lib/useIsPhone";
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
  type LibFolder,
} from "./libraryModel";

export type LibraryProps = {
  /** the row / node being picked for — the context line "Picking an outfit for {for}" (absent = no context line) */
  for?: string;
  /** the folder to open in (absent or unknown → the current pick's folder, else "outfits") */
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
  preload?: { items: WardrobeItem[]; folders: WardrobeFolderRow[]; characters: string[] };
};

const cls = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(" ");
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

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
const Ic = {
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

/** The Library's data: every picture + the folders that exist without pictures, read once and again after a change. */
function useLibraryData(preload?: LibraryProps["preload"]) {
  const [data, setData] = useState<{ items: WardrobeItem[]; folders: WardrobeFolderRow[] } | null>(
    preload ? { items: preload.items, folders: preload.folders } : null,
  );
  const [chars, setChars] = useState<string[]>(preload?.characters ?? []);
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
  useEffect(() => {
    queueMicrotask(() => void refresh());
    fetchCharacters()
      .then((cs) => setChars(cs.map((c) => c.name)))
      .catch(() => {});
  }, [refresh]);
  return { data, chars, refresh };
}

type Up = { total: number; done: number; previews: { uid: number; url: string }[] };

export default function Library({ for: forWhat, folder: want, current, none = true, onPick, onClose, onChange, preload }: LibraryProps) {
  const phone = useIsPhone();
  const { data, chars, refresh } = useLibraryData(preload);
  const items = useMemo(() => data?.items ?? [], [data]);
  const tree = useMemo(() => libraryTree(items, data?.folders ?? [], chars), [items, data, chars]);
  // the open folder: null = Everything; undefined = not chosen yet (the first read decides — openFolderOf)
  const [chosen, setChosen] = useState<string | null | undefined>(undefined);
  const folder = chosen === undefined ? (data ? openFolderOf(tree, items, want, current) : null) : chosen;
  const [q, setQ] = useState("");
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
  useEffect(() => {
    state.current = { renaming, moveOpen, newFolder };
  });

  const searching = q.trim().length > 0;
  const shown = useMemo(() => searchPictures(items, q) ?? folderPictures(items, folder), [items, q, folder]);
  const heading = headingOf(folder, q);
  const live = manageLive(sel.size);
  const showNone = none && !manage && !searching;
  const empty = shown.length === 0;

  // Esc (capture: the page under the Library never sees it): a rename, the Move-to menu, a new-folder field first
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (document.querySelector(".rs-modal-ov")) return; // a confirm owns its Esc
      e.preventDefault();
      e.stopPropagation();
      const s = state.current;
      if (s.renaming) setRenaming(null);
      else if (s.moveOpen) setMoveOpen(false);
      else if (s.newFolder !== null) setNewFolder(null);
      else onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const changed = async () => {
    await refresh(true);
    onChange?.();
  };

  const openFolder = (path: string | null) => {
    setChosen(path);
    setQ(""); // CHANGES §7 "Behaviour": opening a folder clears the search
    setMoveOpen(false);
  };

  const pick = (it: WardrobeItem | null) => {
    if (manage) return;
    onPick?.(it);
    onClose();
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
    if (searching) setQ(""); // the new pictures land in the folder: show it
    if (chosen === undefined || chosen === null) setChosen(into);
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

  async function saveRename() {
    const r = renaming;
    if (!r) return;
    setRenaming(null);
    const it = items.find((x) => x.id === r.id);
    const name = r.draft.trim();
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

  async function moveTo(path: string) {
    setMoveOpen(false);
    const ids = [...sel].filter((id) => {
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

  async function removeSelected() {
    const ids = [...sel];
    if (!ids.length) return;
    const first = items.find((x) => x.id === ids[0]);
    const ok = await confirm({
      title: LIB_COPY.removeTitle(ids.length, first ? librarySlug(first) : ""),
      body: LIB_COPY.removeBody(ids.length),
      confirmLabel: LIB_COPY.removeOk,
      cancelLabel: LIB_COPY.removeKeep,
      danger: true,
    });
    if (!ok) return;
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
  const contextLine = forWhat ? (
    <span className="lib-ctx">
      {LIB_COPY.pickingFor}
      <span className="who">{forWhat}</span>
    </span>
  ) : null;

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
            {cur && <span className="badge">{Ic.tick(phone ? 12 : 11)}</span>}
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

  const moveMenu = moveOpen ? (
    <>
      <button type="button" className="lib-menu-scrim" aria-label={LIB_COPY.close} onClick={() => setMoveOpen(false)} />
      <div className="lib-menu hl-pop" role="menu" aria-label={LIB_COPY.moveTo}>
        {tree.map((f) => (
          <button
            key={f.path}
            type="button"
            role="menuitem"
            className="row"
            style={{ paddingLeft: 8 + f.depth * 18 }}
            onClick={() => void moveTo(f.path)}
          >
            {f.agent ? Ic.agent() : Ic.folder()}
            <span className="n">{f.name}</span>
          </button>
        ))}
      </div>
    </>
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
        onClick={() => void removeSelected()}
      >
        {LIB_COPY.remove}
      </button>
    </>
  );

  const fileInput = <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={onFiles} />;

  if (phone) {
    // the phone (phone CHANGES §4): the tall sheet; the folder tree becomes one sideways row of buttons with counts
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
          <nav className="lib-fbtns" aria-label={LIB_COPY.folders}>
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
          <div className="lib-sub">
            {manage ? (
              <span className="h tnum">{LIB_COPY.selectLabel(sel.size)}</span>
            ) : (
              <>
                <span className="h">{heading}</span>
                {data && <span className="c tnum">{LIB_COPY.count(shown.length)}</span>}
                <span className="sp" />
                <span className="hint">{LIB_COPY.hintPhone}</span>
              </>
            )}
          </div>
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
          <nav className="lib-tree" aria-label={LIB_COPY.folders}>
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
          <div className="lib-content">
            <div className="lib-sub">
              {manage ? (
                <>
                  <span className="h tnum">{LIB_COPY.selectLabel(sel.size)}</span>
                  <span className="sp" />
                  {actions}
                </>
              ) : (
                <>
                  <span className="h">{heading}</span>
                  {data && <span className="c tnum">{LIB_COPY.count(shown.length)}</span>}
                  <span className="sp" />
                  <span className="hint">{LIB_COPY.hint}</span>
                </>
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

function TreeRow({ f, on, onClick }: { f: LibFolder | null; on: boolean; onClick: () => void }) {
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
      <span className="n">{f === null ? LIB_COPY.everything : f.name}</span>
    </button>
  );
}

function FolderButton({ label, icon, count, on, onClick }: { label: React.ReactNode; icon: React.ReactNode; count: number; on: boolean; onClick: () => void }) {
  return (
    <button type="button" className={cls("lib-fbtn", on && "on")} aria-pressed={on} onClick={onClick}>
      {icon}
      <span className="n">{label}</span>
      {count > 0 && <span className="k tnum">{count}</span>}
    </button>
  );
}
