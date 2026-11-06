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
// CH1 (2026-11-05 — opus5-changes/2026-11-05-character-library-voices-ch1/BRIEF.md §1): a picture's detail (its state, its
// menus, Used in, the body) moved to LibraryDetail.tsx as it was — the Character page's Library section (CharacterFolder.tsx)
// draws the same one; this page's markup and behaviour are unchanged.
// LB5 (2026-11-06 — opus5-changes/2026-11-06-library-flat-lb5/BRIEF.md; docs/LIBRARY.md "Flat (LB5)"): the body draws the ONE tree
// (`page` — the characters, each with Raw · Clean · her folders, then Pictures; no Everything, no New folder at the foot). The URL
// gains &kind= (the Pictures chip — rewritten in place like the search); the header's meta is the Library's pictures ("545
// pictures" — no folder count); the crumb reads "Library / Pictures", "Library / Anna Lush / Clean / gym girl". The phone: the
// folder buttons are the top level (the characters, Pictures) and a second row under them (her Raw · Clean · her folders, or the
// kind chips) at the top of the scroller; New folder / Delete folder in the sub-header for her folders.
// LB6 (2026-11-06 — opus5-changes/2026-11-06-library-cuts-lb6/BRIEF.md; docs/LIBRARY.md "Cuts and Select (LB6)"; Daniel: "remove Add
// to, and remove the Default for" · "I should also be able to select multiple clothes just like on Trending"): no ★ chip, no Default
// for…, the detail's Add to… on the phone only (the desktop drags a tile onto her rows). Manage is GONE — Trending's Select mode
// (VT2) replaces it one for one: the hover box on a tile (desktop) or the hold (the phone) enters it; the set bar (LibrarySelect.tsx
// LibSetBar) sits at the right end of header row 1 after Upload — the selection pill (Select all {n} · `{n} selected` · × Clear) ·
// the tools pill (Rename · Tag as / Move to · Remove / Remove from <name>) · Done; row 2 keeps the heading · the count. The phone: the
// summary line (LibPhoneSummary) in place of the sub-header line, the bottom bar (LibPhoneBar: Clear · the verbs · Add to…), the tab
// bar hidden. Entering the mode closes the detail; Esc, Done, Clear or the empty set leave it.

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Sheet from "@/components/shell/Sheet";
import { useHideTabBar } from "@/components/shell/phoneSlots";
import { useIsPhone } from "@/lib/useIsPhone";
import type { WardrobeItem, WardrobeUse } from "@/lib/wardrobe";
import { displayNameOf } from "@/lib/wardrobeDescribe";
import { Ic, cls, useLibraryBody, useLibraryData, type LibraryBodyOptions, type LibraryNav, type LibraryPreload } from "./LibraryBody";
import { DetailPanel, useLibraryDetail, type DetailMenu } from "./LibraryDetail";
import { LibPhoneBar, LibPhoneSummary, LibSetBar } from "./LibrarySelect";
import { LIB_COPY, librarySearch, pagePathLabels, readLibraryUrl, type LibraryUrl } from "./libraryModel";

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
  /** the golden: LB6 — Select mode on at first with these pictures (`sel`) and a menu of the bar open; LB4: a folder row's menu open;
   *  LB5: the New folder field open (Manage's `manage` is the window's only) */
  start?: Omit<NonNullable<LibraryBodyOptions["start"]>, "manage">;
  /** LB3 (the golden): the drop overlay shown, as while files are dragged over the page */
  dropping?: boolean;
};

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
  // LB5: the Pictures chip, kept for the view it was chosen in (the chip rewrites the URL in place, as the search does)
  const [kindDraft, setKindDraft] = useState<{ folder: string | null; v: LibraryUrl["kind"] } | null>(null);
  const kind = kindDraft && kindDraft.folder === url.folder ? kindDraft.v : url.kind;
  const nav: LibraryNav = {
    folder: url.folder,
    kind,
    q,
    go: (next) => {
      const folder = next.folder !== undefined ? next.folder : url.folder;
      const k = next.kind !== undefined ? next.kind : folder !== url.folder ? null : kind;
      const u = { folder, kind: k, q: next.q !== undefined ? next.q : q };
      if (next.q !== undefined) setQDraft({ folder, v: next.q });
      if (next.kind !== undefined || folder !== url.folder) setKindDraft({ folder, v: k });
      if (folder !== url.folder) router.push(to(librarySearch(u)), { scroll: false });
      else window.history.replaceState(null, "", to(librarySearch(u)));
    },
  };

  const lib = useLibraryData(preload);
  // ── a picture's detail (LibraryDetail.tsx — the Character page's Library section draws the same) ──
  const detail = useLibraryDetail({ lib, phone, open: firstOpen, menu: firstMenu, uses: givenUses });
  const closeDetail = detail.close;
  const body = useLibraryBody({
    lib,
    phone,
    none: false,
    current: detail.openId,
    tick: false,
    nav,
    onTile: detail.open,
    // Esc: the detail's menu, its rename, then the detail; nothing open → not taken
    onEscape: detail.onEscape,
    grabEsc: false,
    // LB5: the page's own parts (the drag onto her folders, the rows' "…", the phone's folder buttons)
    page: true,
    // LB6: Trending's Select mode in place of Manage; entering it closes the detail
    select: true,
    onSelect: closeDetail,
    start,
  });
  const { data, items, folder, selecting, browse } = body;
  const { searchField, grid, fileInput, treeNav, folderButtons, subButtons, subLine, phoneNewField } = body.parts;
  useHideTabBar(phone && selecting);

  const openItem = detail.openId ? (items.find((x) => x.id === detail.openId) ?? null) : null;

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

  // ── the detail's body (the panel's and the phone sheet's): LibraryDetail.tsx ──
  const detailBody = (it: WardrobeItem) => detail.render(body, it);

  if (phone) {
    return (
      <div className={cls("libp-root phone", selecting && "sel")} data-testid="library-page" data-select={selecting ? "on" : undefined}>
        <div className="tr-sub libp-psub">{folderButtons()}</div>
        <div className="tr-scroll libp-scroll">
          {subButtons("libp-psub2")}
          <div className="lib-searchrow">{searchField}</div>
          {selecting ? (
            <LibPhoneSummary body={body} />
          ) : (
            <div className="lib-sub libp-psubl">
              {subLine(null)}
              <button type="button" className="lib-btn" onClick={browse}>
                {Ic.upload()}
                {LIB_COPY.upload}
              </button>
            </div>
          )}
          {phoneNewField}
          {grid}
        </div>
        {selecting && <LibPhoneBar body={body} />}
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

  // LB5: the view's words ("Library / Pictures", "Library / Anna Lush / Clean / gym girl"); a search keeps them (it searches
  // inside the view); "Library" goes up to Pictures
  const crumb = pagePathLabels(folder, lib.roster);
  const up = folder !== null;
  return (
    <div className={cls("libp-root", openItem && "detail")} data-testid="library-page" data-select={selecting ? "on" : undefined}>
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
          <span className="tr-meta">{data ? LIB_COPY.meta(items.length) : ""}</span>
          <span className="sp" />
          {searchField}
          <button type="button" className="lib-btn" onClick={browse}>
            {Ic.upload()}
            {LIB_COPY.upload}
          </button>
          {selecting && <LibSetBar body={body} />}
        </div>
        <div className="tr-h2 libp-h2">{subLine(null)}</div>
      </div>
      {treeNav("libp-tree")}
      <div className="tr-scroll libp-scroll">{grid}</div>
      {openItem && (
        <DetailPanel className="libp-detail" it={openItem} onClose={closeDetail}>
          {detailBody(openItem)}
        </DetailPanel>
      )}
      {fileInput}
      {dropOverlay}
    </div>
  );
}
