"use client";

// The Library tab (LB1, 2026-11-04 — opus5-changes/2026-11-04-library-tab/BRIEF.md; docs/LIBRARY.md). Daniel: "we need
// library for clothing / background / misc items … it's basically Saved but for other stuff that's not content … Library
// should be a shared thing where we store whatever references we need". The wardrobe as a page, built from the pick
// window's parts (LibraryBody.tsx — the same tree, search, grid, Upload, Manage, New folder); the window stays for picks.
// Desktop (Saved's shape — trending.css's bands, Saved's 260 pane; the window's tokens inside):
//   - header row 1 (top 48, 52): the crumb `Library` (+ / Clothing / street while a folder is open — `Library` then goes up
//     to Everything) · the meta "{n} pictures in {m} folders" · spacer · the search (240) · Upload · Manage / Done
//   - header row 2 (top 100, 44, the hairline): the window's sub-header — the heading · the count; managing "{n} selected"
//     · Rename · Move to · Remove (the menu drops under it)
//   - left: the window's tree (Everything, the folders — Clothing · Backgrounds · Misc, libraryModel.topFolderWord —, New
//     folder); right: the window's grid (as many columns as fit, ≥ 132 px a tile), no None tile, the ★ chip on a picture
//     that is some character's default outfit ("★ Elena"), the Upload tile last
//   - a picture's detail: a click on a tile opens the right panel (360; the grid narrows; the tile ringed): the picture, its
//     name (displayNameOf), the Name (the slug Rename edits) and Folder rows, the derived line, the labels as rows
//     (labelRowsOf), the tags as words, "Default for" (who wears it), then Default for… (an outfit: the characters' menu —
//     a toggle; the PATCH /api/characters default_outfit_id), Open original, and Rename · Move to · Remove for that one
//     picture (the window's writes). Labels and tags are read-only (Daniel's rule: the agent's tools write them). × or Esc
//     closes it (a rename or a menu first); Manage closes it.
//   - LB2 (2026-11-04): between the rows and the actions, "Used in" — the runs the picture was used in (GET
//     /api/wardrobe/uses, read each time the open picture changes; nothing while it loads or when the read fails), one row
//     a run "<name> · 4 Nov" linking to its History page; none → "Not used in a run yet". The phone sheet draws the same.
// Phone (≤ 700 px, as the window does it): the root strip reading "Library" (NV1, 2026-11-05: the Library is a Media tab
//   root — the bar's Media sheet opens it; until NV1 it was a pushed screen from the account menu), a 44 px second bar of
//   the window's sideways folder buttons, the search row, the 40 px sub-header (heading · count · Upload · Manage), the
//   3-across 3:4 grid; Manage hides the tab bar and shows the window's bottom bar (Rename · Move to · Remove · Done); the
//   detail is a tall sheet (its menus inline, 44 px rows).
// The URL: /library?folder=<path>&q= (Saved's way: a folder pushes, the search rewrites in place).
// LB3 (2026-11-05 — opus5-changes/2026-11-05-library-characters-lb3/BRIEF.md; docs/LIBRARY.md "The tree, the characters'
// folders and the links (LB3)" + "Drag-and-drop upload"; Daniel: "the model directories come first, and under them it's
// everything … the whole thing should just be a big drag and drop"): the body draws the page's tree (`characterFolders` —
// the characters' folders, then Everything with Clothing's folders hoisted, Backgrounds, Misc; ?folder=character:<id>); the
// crumb and the detail's Folder row read the page's words (pagePathLabels: "Library / street", "Backgrounds / rooms", her
// name). The detail gains **Add to…** (the characters, a tick on the folders it is in — a toggle; her default outfit is in
// her folder without a link: that row is shown, not a toggle) and, in a character's folder, **Remove from <name>** in place
// of Remove (a link is removed, never the picture). The WHOLE page is a drop zone for files (window listeners while the page
// is open; only a drag that carries "Files" — a dragged tile never does): a quiet overlay over the pane and the grid
// "Drop to upload to <folder>" (the open folder's words), and a drop runs the Upload tile's path (body.addFiles).

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Sheet from "@/components/shell/Sheet";
import { useHideTabBar } from "@/components/shell/phoneSlots";
import { toast } from "@/components/ui/feedback";
import { updateCharacter } from "@/lib/characters";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { useIsPhone } from "@/lib/useIsPhone";
import { fetchWardrobeUses, librarySlug, normalizeFolder, type WardrobeItem, type WardrobeUse } from "@/lib/wardrobe";
import { displayNameOf } from "@/lib/wardrobeDescribe";
import { CharacterMenu, FolderMenu, Ic, cls, errText, useLibraryBody, useLibraryData, type LibraryNav, type LibraryPreload } from "./LibraryBody";
import {
  LIB_COPY,
  addToRow,
  canBeDefault,
  defaultPatchOf,
  defaultsByItem,
  isLinked,
  labelRowsOf,
  librarySearch,
  pagePathLabels,
  readLibraryUrl,
  starChip,
  tagsLine,
  usedInHref,
  usedInLine,
  type LibCharacter,
} from "./libraryModel";

export type LibraryPageProps = {
  /** the data to start from instead of the first read (scripts/library-ui-golden.mts) */
  preload?: LibraryPreload;
  /** the phone layout whatever the width (the golden); absent = the width decides */
  phone?: boolean;
  /** the picture whose detail is open at first (the golden) */
  open?: string;
  /** LB2: a picture's "Used in" to show instead of the read (the golden): item id → its uses */
  uses?: Readonly<Record<string, readonly WardrobeUse[]>>;
  /** LB3 (the golden): the detail's menu open at first */
  menu?: DetailMenu;
  /** LB3 (the golden): Manage on at first with these pictures selected (and its Add to… open) */
  start?: { manage?: boolean; sel?: readonly string[]; addOpen?: boolean };
  /** LB3 (the golden): the drop overlay shown, as while files are dragged over the page */
  dropping?: boolean;
};

/** "Default for…": the character's default outfit becomes this picture — or none when it already was (a toggle) — through
 *  PATCH /api/characters {id, default_outfit_id}. → the character as the server answered. */
export async function writeDefaultFor(c: LibCharacter, itemId: string): Promise<LibCharacter> {
  const patch = defaultPatchOf(c, itemId);
  const out = await updateCharacter(patch.id, { default_outfit_id: patch.default_outfit_id });
  return { id: out.id, name: out.name, default_outfit_id: out.default_outfit_id ?? null };
}

type DetailMenu = "move" | "default" | "add" | null;

export default function LibraryPage({ preload, phone: forcePhone, open: firstOpen, uses: givenUses, menu: firstMenu, start, dropping: forceDropping }: LibraryPageProps) {
  const router = useRouter();
  const pathname = usePathname() ?? "/library";
  const params = useSearchParams();
  const qs = params?.toString() ?? "";
  const isPhone = useIsPhone();
  const phone = forcePhone ?? isPhone;
  const url = useMemo(() => readLibraryUrl(new URLSearchParams(qs)), [qs]);

  // ── the URL (Saved's way): the search typed is kept for the folder it was typed in; a folder pushes ──
  const [qDraft, setQDraft] = useState<{ folder: string | null; v: string } | null>(null);
  const q = qDraft && qDraft.folder === url.folder ? qDraft.v : url.q;
  const to = (s: string) => `${pathname}${s ? `?${s}` : ""}`;
  const nav: LibraryNav = {
    folder: url.folder,
    q,
    go: (next) => {
      const folder = next.folder !== undefined ? next.folder : url.folder;
      const u = { folder, q: next.q !== undefined ? next.q : q };
      if (next.q !== undefined) setQDraft({ folder, v: next.q });
      if (folder !== url.folder) router.push(to(librarySearch(u)), { scroll: false });
      else window.history.replaceState(null, "", to(librarySearch(u)));
    },
  };

  // ── a picture's detail ──
  const [openId, setOpenId] = useState<string | null>(firstOpen ?? null);
  const [menu, setMenu] = useState<DetailMenu>(firstMenu ?? null);
  const [draft, setDraft] = useState<string | null>(null);
  // the rename's draft, synchronously (a blur after Esc must not save it)
  const draftRef = useRef<string | null>(null);
  const detail = useRef({ openId, menu });
  useEffect(() => {
    detail.current = { openId, menu };
  });
  const setRename = (v: string | null) => {
    draftRef.current = v;
    setDraft(v);
  };
  const closeDetail = () => {
    setOpenId(null);
    setMenu(null);
    setRename(null);
  };

  // ── LB2: the open picture's "Used in" — read each time the open picture changes; null = loading / not read (nothing shown)
  const [usesRead, setUsesRead] = useState<{ id: string; list: readonly WardrobeUse[] | null } | null>(null);
  useEffect(() => {
    if (!openId || givenUses?.[openId]) return;
    let live = true;
    fetchWardrobeUses(openId).then(
      (list) => live && setUsesRead({ id: openId, list }),
      () => live && setUsesRead({ id: openId, list: null }),
    );
    return () => {
      live = false;
    };
  }, [openId, givenUses]);
  const openUses: readonly WardrobeUse[] | null = openId ? (givenUses?.[openId] ?? (usesRead?.id === openId ? usesRead.list : null)) : null;

  const lib = useLibraryData(preload);
  const defaults = useMemo(() => defaultsByItem(lib.roster), [lib.roster]);
  const body = useLibraryBody({
    lib,
    phone,
    none: false,
    current: openId,
    tick: false,
    nav,
    chipOf: (it) => starChip(defaults.get(it.id)),
    onTile: (it) => {
      if (!it) return;
      setOpenId(it.id);
      setMenu(null);
      setRename(null);
    },
    // Esc: the detail's menu, its rename, then the detail; nothing open → not taken
    onEscape: () => {
      const d = detail.current;
      if (d.menu) setMenu(null);
      else if (draftRef.current !== null) setRename(null);
      else if (d.openId) closeDetail();
      else return false;
      return true;
    },
    grabEsc: false,
    // a move, a rename or a removal can change a character's default (a removal clears it): read the characters again
    onChange: () => lib.readRoster(),
    // LB3: the characters' folders first, then Everything; the links' parts
    characterFolders: true,
    start,
  });
  const { data, items, tree, folder, searching, manage, busy, browse, charFolder } = body;
  const { searchField, grid, moveMenu, actions, fileInput, treeNav, folderButtons, subLine, manageLabel } = body.parts;
  useHideTabBar(phone && manage);

  const openItem = openId ? (items.find((x) => x.id === openId) ?? null) : null;
  const onManage = () => {
    body.toggleManage();
    closeDetail();
  };

  // ── LB3: the whole page is a drop zone for files (a drag that carries "Files"; a dragged tile never does) ──
  const [dropping, setDropping] = useState(!!forceDropping);
  const addFiles = useRef(body.addFiles);
  useEffect(() => {
    addFiles.current = body.addFiles;
  });
  useEffect(() => {
    let depth = 0; // dragenter / dragleave pairs: the overlay goes when the last one left
    const carriesFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
    const enter = (e: DragEvent) => {
      if (!carriesFiles(e)) return;
      e.preventDefault();
      depth++;
      setDropping(true);
    };
    const over = (e: DragEvent) => {
      if (!carriesFiles(e)) return;
      e.preventDefault(); // a drop is taken here (the browser would open the file instead)
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    };
    const leave = (e: DragEvent) => {
      if (!carriesFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (!depth) setDropping(false);
    };
    const drop = (e: DragEvent) => {
      if (!carriesFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDropping(false);
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (files.length) void addFiles.current(files);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, []);
  const dropOverlay = dropping ? (
    <div className="libp-drop" data-drop="" aria-hidden="true">
      <span className="w">{LIB_COPY.dropTo(body.uploadWords)}</span>
    </div>
  ) : null;

  async function chooseDefault(c: LibCharacter, it: WardrobeItem) {
    setMenu(null);
    try {
      const next = await writeDefaultFor(c, it.id);
      lib.setRoster((r) => r.map((x) => (x.id === next.id ? next : x)));
      toast({ kind: "ok", title: next.default_outfit_id ? LIB_COPY.defaultSet(c.name) : LIB_COPY.defaultCleared(c.name) });
    } catch (e) {
      toast({ title: LIB_COPY.defaultFailed, detail: errText(e) });
    }
  }

  function saveRename(it: WardrobeItem) {
    const d = draftRef.current;
    setRename(null);
    if (d !== null) void body.renameItem(it.id, d);
  }

  async function removeOne(it: WardrobeItem) {
    const gone = await body.removeIds([it.id]);
    if (gone.includes(it.id)) closeDetail();
  }

  /** LB3 — Add to…: the picture's link to the character toggled (POST /api/wardrobe/links) */
  function chooseAddTo(c: LibCharacter, it: WardrobeItem, link: boolean) {
    setMenu(null);
    void body.linkIds([it.id], c, link);
  }

  // ── the detail's body (the panel's and the phone sheet's) ──
  const detailBody = (it: WardrobeItem): ReactNode => {
    const slug = librarySlug(it);
    const title = displayNameOf(it);
    const line = (it.description ?? "").trim();
    const rows = labelRowsOf(it.labels);
    const tags = tagsLine(it.tags);
    const wearers = defaults.get(it.id) ?? [];
    // LB3: the page's words — Clothing's folders under Everything ("street"), Backgrounds / Misc by their word
    const where = pagePathLabels(normalizeFolder(it.folder) ?? it.folder).join(" / ") || LIB_COPY.everything;
    const linkable = lib.roster.some((c) => !!c.id);
    const ar = it.width && it.height ? `${it.width} / ${it.height}` : undefined;
    const kv = (key: string, label: string, value: ReactNode) => (
      <div className="kv" key={key} data-row={key}>
        <span className="l">{label}</span>
        <span className="v">{value}</span>
      </div>
    );
    const defaultMenu = (
      <>
        <button type="button" className="lib-menu-scrim" aria-label={LIB_COPY.close} onClick={() => setMenu(null)} />
        <div className="lib-menu hl-pop libp-dmenu" role="menu" aria-label={LIB_COPY.defaultFor}>
          {lib.roster.map((c) => {
            const on = c.default_outfit_id === it.id;
            return (
              <button
                key={c.id || c.name}
                type="button"
                role="menuitemcheckbox"
                aria-checked={on}
                className={cls("row", on && "on")}
                title={on ? LIB_COPY.defaultClear : undefined}
                data-character={c.id}
                onClick={() => void chooseDefault(c, it)}
              >
                <span className="st" aria-hidden="true">
                  {on ? "★" : ""}
                </span>
                <span className="n">{c.name}</span>
                {on && <span className="x">{LIB_COPY.defaultClear}</span>}
              </button>
            );
          })}
        </div>
      </>
    );
    return (
      <div className={cls("libp-dbody", phone && "ph")} data-detail={it.id}>
        <div className="pic" style={ar ? { aspectRatio: ar } : undefined}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={thumbUrl(it.url, 400)} alt={slug} decoding="async" draggable={false} onError={thumbFallback} />
        </div>
        <div className="kvs">
          {kv(
            "name",
            LIB_COPY.name,
            draft !== null ? (
              <input
                className="libp-rename"
                autoFocus
                aria-label={LIB_COPY.rename}
                value={draft}
                onChange={(e) => setRename(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") saveRename(it);
                }}
                onBlur={() => saveRename(it)}
              />
            ) : (
              slug
            ),
          )}
          {kv("folder", LIB_COPY.folder, where)}
          {line && line !== title && kv("description", LIB_COPY.description, line)}
          {rows.map((r) => kv(r.key, r.label, r.value))}
          {tags && kv("tags", LIB_COPY.tags, tags)}
          {wearers.length > 0 && kv("default", LIB_COPY.defaultOf, wearers.join(", "))}
        </div>
        <p className="note">{rows.length || tags ? LIB_COPY.labelsNote : LIB_COPY.noLabels}</p>
        {openUses && (
          <div className="libp-uses" data-uses={openUses.length}>
            <span className="l">{LIB_COPY.usedIn}</span>
            {openUses.length ? (
              <ul>
                {openUses.map((u) => (
                  <li key={u.runId}>
                    <Link href={usedInHref(u.runId)} data-run={u.runId} data-status={u.status || undefined}>
                      {usedInLine(u)}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <span className="none">{LIB_COPY.notUsed}</span>
            )}
          </div>
        )}
        <div className="acts">
          {canBeDefault(it) && lib.roster.length > 0 && (
            <div className="wrap">
              <button type="button" className="lib-act move" aria-expanded={menu === "default"} onClick={() => setMenu((m) => (m === "default" ? null : "default"))}>
                {LIB_COPY.defaultFor}
                {Ic.chev()}
              </button>
              {menu === "default" && defaultMenu}
            </div>
          )}
          {linkable && (
            <div className="wrap">
              <button
                type="button"
                className="lib-act move"
                style={{ opacity: busy ? 0.35 : 1 }}
                disabled={busy}
                aria-expanded={menu === "add"}
                data-add-to=""
                onClick={() => setMenu((m) => (m === "add" ? null : "add"))}
              >
                {LIB_COPY.addTo}
                {Ic.chev()}
              </button>
              {menu === "add" && (
                <CharacterMenu roster={lib.roster} rowOf={(c) => addToRow([it], c)} onPick={(c, link) => chooseAddTo(c, it, link)} onClose={() => setMenu(null)} className="libp-dmenu" />
              )}
            </div>
          )}
          <a className="lib-act" href={it.url} target="_blank" rel="noopener noreferrer">
            {LIB_COPY.openOriginal}
          </a>
        </div>
        <div className="acts">
          <button type="button" className="lib-act" style={{ opacity: busy ? 0.35 : 1 }} disabled={busy} onClick={() => setRename(slug)}>
            {LIB_COPY.rename}
          </button>
          <div className="wrap">
            <button
              type="button"
              className="lib-act move"
              style={{ opacity: busy ? 0.35 : 1 }}
              disabled={busy}
              aria-expanded={menu === "move"}
              onClick={() => setMenu((m) => (m === "move" ? null : "move"))}
            >
              {LIB_COPY.moveTo}
              {Ic.chev()}
            </button>
            {menu === "move" && (
              <FolderMenu
                tree={body.moveTree}
                onPick={(path) => {
                  setMenu(null);
                  void body.moveIds([it.id], path);
                }}
                onClose={() => setMenu(null)}
              />
            )}
          </div>
          {charFolder ? (
            // LB3: in her folder a link is removed, never the picture (her default outfit alone has no link to remove)
            <button
              type="button"
              className="lib-act"
              style={{ opacity: busy || !isLinked(it, charFolder) ? 0.35 : 1 }}
              disabled={busy || !isLinked(it, charFolder)}
              title={isLinked(it, charFolder) ? undefined : LIB_COPY.defaultStays(charFolder.name)}
              data-unlink=""
              onClick={() => void body.linkIds([it.id], charFolder, false)}
            >
              {LIB_COPY.removeFrom(charFolder.name)}
            </button>
          ) : (
            <button type="button" className="lib-act" style={{ opacity: busy ? 0.35 : 1 }} disabled={busy} onClick={() => void removeOne(it)}>
              {LIB_COPY.remove}
            </button>
          )}
        </div>
      </div>
    );
  };

  if (phone) {
    return (
      <div className={cls("libp-root phone", manage && "manage")} data-testid="library-page">
        <div className="tr-sub libp-psub">{folderButtons()}</div>
        <div className="tr-scroll libp-scroll">
          <div className="lib-searchrow">{searchField}</div>
          <div className="lib-sub libp-psubl">
            {manage ? (
              manageLabel
            ) : (
              <>
                {subLine(null)}
                <button type="button" className="lib-btn" onClick={browse}>
                  {Ic.upload()}
                  {LIB_COPY.upload}
                </button>
                <button type="button" className="lib-btn" aria-pressed="false" onClick={onManage}>
                  {LIB_COPY.manage}
                </button>
              </>
            )}
          </div>
          {grid}
        </div>
        {manage && (
          <div className="lib-bar libp-bar">
            <span className="hl-glass up" aria-hidden="true" />
            {actions}
            <button type="button" className="lib-bbtn on" aria-pressed="true" onClick={onManage}>
              {LIB_COPY.done}
            </button>
            {moveMenu}
          </div>
        )}
        {openItem && (
          <Sheet title={displayNameOf(openItem)} closeLabel={LIB_COPY.close} onClose={closeDetail} tall>
            {detailBody(openItem)}
          </Sheet>
        )}
        {fileInput}
        {dropOverlay}
      </div>
    );
  }

  // LB3: the page's words ("Library / street", "Library / Backgrounds / rooms", "Library / Anna Lush"); a search in her folder
  // keeps her name
  const crumb = searching && !charFolder ? [] : pagePathLabels(folder ?? "", lib.roster);
  const up = crumb.length > 0;
  return (
    <div className={cls("libp-root", openItem && "detail")} data-testid="library-page">
      <div className="tr-heads libp-heads">
        <div className="tr-h1">
          <nav className="libp-crumb" aria-label={LIB_COPY.where}>
            <button type="button" className={cls("t", up && "up")} onClick={() => up && body.openFolder(null)}>
              {LIB_COPY.title}
            </button>
            {crumb.map((c, i) => (
              <span key={`${i}:${c}`} className="c">
                <span className="sl">/</span>
                <span className={i === crumb.length - 1 ? "h" : "p"}>{c}</span>
              </span>
            ))}
          </nav>
          <span className="tr-meta">{data ? LIB_COPY.meta(items.length, tree.length) : ""}</span>
          <span className="sp" />
          {searchField}
          <button type="button" className="lib-btn" onClick={browse}>
            {Ic.upload()}
            {LIB_COPY.upload}
          </button>
          <button type="button" className={cls("lib-btn", manage && "on")} aria-pressed={manage} onClick={onManage}>
            {manage ? LIB_COPY.done : LIB_COPY.manage}
          </button>
        </div>
        <div className="tr-h2 libp-h2">
          {manage ? (
            <>
              {manageLabel}
              <span className="sp" />
              {actions}
            </>
          ) : (
            subLine(null)
          )}
          {moveMenu}
        </div>
      </div>
      {treeNav("libp-tree")}
      <div className="tr-scroll libp-scroll">{grid}</div>
      {openItem && (
        <aside className="libp-detail" aria-label={LIB_COPY.picture}>
          <div className="hd">
            <span className="t" title={displayNameOf(openItem)}>
              {displayNameOf(openItem)}
            </span>
            <button type="button" className="lib-x" title={LIB_COPY.closeTip} aria-label={LIB_COPY.close} onClick={closeDetail}>
              {Ic.close()}
            </button>
          </div>
          {detailBody(openItem)}
        </aside>
      )}
      {fileInput}
      {dropOverlay}
    </div>
  );
}
