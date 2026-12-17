"use client";

// The Library tab (docs/LIBRARY.md): a shared place for clothing / background / misc reference pictures — the wardrobe
// as a page, built from the pick window's parts (LibraryBody.tsx — the same tree, search, grid, Upload); the window
// stays for picks.
// Desktop (Saved's shape — trending.css's bands, Saved's 260 pane):
//   - header row 1: the crumb ("Library / Pictures", "Library / Anna Lush / Clean / gym girl") · the meta ("545
//     pictures") · spacer · the search · Upload; in Select mode the set bar (LibrarySelect.tsx LibSetBar: Select all
//     {n} · `{n} selected` · × Clear · Rename · Tag as / Move to · Remove / Remove from <name> · Done)
//   - header row 2: the heading · the count
//   - left: the ONE tree (the characters, each with Raw · Clean · her folders, then Pictures); right: the grid (as many
//     columns as fit, ≥ 132 px a tile), the Upload tile last
//   - a picture's detail (LibraryDetail.tsx — the Character page's Library section draws the same): a click on a tile
//     opens the right panel (360; the grid narrows; the tile ringed). × or Esc closes it.
//   - Select mode (Trending's): the hover box on a tile (desktop) or the hold (the phone) enters it; entering it closes
//     the detail; Esc, Done, Clear or the empty set leave it. The desktop drags tiles onto her folder rows; Add to… is
//     the phone's only.
//   - the WHOLE page is a drop zone for files (window listeners while the page is open; only a drag that carries
//     "Files" — a dragged tile never does): a quiet overlay "Drop to upload to <folder>", and a drop runs the Upload
//     tile's path (body.addFiles).
// Phone (≤ 700 px): the root strip reading "Library" (a Media tab root), the folder buttons (the characters, Pictures)
//   and a second row (her Raw · Clean · her folders, or the kind chips), the search row, the sub-header (heading · count
//   · Upload; New folder / Delete folder for her folders), the 3-across 3:4 grid; in Select mode the summary line
//   (LibPhoneSummary) and the bottom bar (LibPhoneBar: Clear · the verbs · Add to…), the tab bar hidden; the detail is a
//   tall sheet.
// The URL: /library?folder=<path>&kind=&q= (Saved's way: a folder pushes, the chip and the search rewrite in place).
// RD2b (2026-12-07, Adam): Clean outfits — the page's ONE useCleanBatches (CleanPanel.tsx): « Clean outfits (N) » in her Raw
//   (and her raw folders; never Done, never Clean) on the set bar and the phone's bottom bar, and in All outfits' Raw tab
//   (AllOutfits.tsx); the panel; the tiles' badges; the detail's « Clean outfit »; the progress line beside the meta (the
//   phone: over the grid). Done pictures → the Library read again in place.
// RD5b (2026-12-07, Adam): the detail's pair block (a Clean outfit's « Raw photo », a Raw / Done photo's « Clean outfit » —
//   All outfits from its pair index, a model's folder from the reads below; a thumbnail → the side by side Lightbox, its ↗ →
//   that picture in the panel) and « View larger » (the panel's picture, or the right-click menu's first row) — THE site
//   Lightbox over the grid shown (← → in its order and filters; a known pair → « Compare with raw photo / clean outfit »);
//   closing it leaves the panel on the picture last shown (when the panel was open). Pure part: pairViewModel.ts.

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useScrollPlace } from "@/lib/ui/useScrollPlace";
import Sheet from "@/components/shell/Sheet";
import HoverTips from "@/components/ui/HoverTips";
import { useHideTabBar } from "@/components/shell/phoneSlots";
import { useIsPhone } from "@/lib/useIsPhone";
import { isRawTodoPath, type WardrobeItem, type WardrobeUse } from "@/lib/wardrobe";
import { Ic, cls, useLibraryBody, useLibraryData, type LibraryBodyOptions, type LibraryNav, type LibraryPreload } from "./LibraryBody";
import { peopleRowsOf, pickedPerson } from "@/lib/filters/people";
import { useTeam } from "@/lib/useTeam";
import AddedByDrop from "./AddedByDrop";
import { DetailPanel, useLibraryDetail, type AllOutfitsContext, type DetailMenu } from "./LibraryDetail";
import { LibPhoneBar, LibPhoneSummary, LibSetBar } from "./LibrarySelect";
import { LIB_COPY, detailTitleOf, doneActionOf, isCleanPhoto, librarySearch, openCharacterOf, pagePathLabels, readLibraryUrl, readOpenParam, type LibCharacter, type LibraryUrl } from "./libraryModel";
import { useCleanBatches } from "./CleanPanel";
import { CleanButton, CleanProgress } from "./cleanBatch";
import { cleanButtonOf, cleanEligibleOf } from "./cleanBatchModel";
import { useAllOutfits } from "./AllOutfits";
import { DeleteButton, usePictureMenu, usePictureOps } from "./PictureMenu";
import type { MenuPlace, PictureStatus } from "./pictureMenuModel";
import { isAllOutfitsFolder } from "@/lib/wardrobeAllOutfits";
import { pairPicsOfIndex, pairSideOf } from "./pairViewModel";
import { useDetailActions, useDetailPairs, type PairOf } from "./useDetailExtras";

export type LibraryPageProps = {
  /** the data to start from instead of the first read (scripts/library-ui-golden.mts) */
  preload?: LibraryPreload;
  /** the phone layout whatever the width (the golden); absent = the width decides */
  phone?: boolean;
  /** the picture whose detail is open at first (the golden) */
  open?: string;
  /** a picture's "Used in" to show instead of the read (the golden): item id → its uses */
  uses?: Readonly<Record<string, readonly WardrobeUse[]>>;
  /** the golden: the detail's menu open at first */
  menu?: DetailMenu;
  /** the golden: Select mode on at first with these pictures (`sel`) and a menu of the bar open; a folder row's menu
   *  open; the New folder field open (`manage` is the window's only) */
  start?: Omit<NonNullable<LibraryBodyOptions["start"]>, "manage">;
  /** the golden: the drop overlay shown, as while files are dragged over the page */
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
  // KS1: each Library view (its folder, its query) keeps its place — a folder gone back to, the browser's Back, lands
  // where it was left
  const placeRef = useScrollPlace(`library:${phone ? "phone" : "desk"}:${url.folder ?? ""}:${url.kind ?? ""}:${url.q}`);

  // ── the URL (Saved's way): the search typed is kept for the folder it was typed in; a folder pushes ──
  const [qDraft, setQDraft] = useState<{ folder: string | null; v: string } | null>(null);
  const q = qDraft && qDraft.folder === url.folder ? qDraft.v : url.q;
  const to = (s: string) => `${pathname}${s ? `?${s}` : ""}`;
  // the Pictures chip, kept for the view it was chosen in (the chip rewrites the URL in place, as the search does)
  const [kindDraft, setKindDraft] = useState<{ folder: string | null; v: LibraryUrl["kind"] } | null>(null);
  const kind = kindDraft && kindDraft.folder === url.folder ? kindDraft.v : url.kind;
  // FL3: who added the pictures — the URL's own (Next follows replaceState), kept from folder to folder; only a person the
  // dropdown lists
  const team = useTeam();
  const people = useMemo(() => peopleRowsOf(team), [team]);
  const who = pickedPerson(url.who, people);
  const nav: LibraryNav = {
    folder: url.folder,
    kind,
    q,
    who,
    go: (next) => {
      const folder = next.folder !== undefined ? next.folder : url.folder;
      const k = next.kind !== undefined ? next.kind : folder !== url.folder ? null : kind;
      const by = next.who !== undefined ? next.who : who;
      const u = { folder, kind: k, q: next.q !== undefined ? next.q : q, ...(by ? { who: [by] } : {}) };
      if (next.q !== undefined) setQDraft({ folder, v: next.q });
      if (next.kind !== undefined || folder !== url.folder) setKindDraft({ folder, v: k });
      if (folder !== url.folder) router.push(to(librarySearch(u)), { scroll: false });
      else window.history.replaceState(null, "", to(librarySearch(u)));
    },
  };

  const lib = useLibraryData(preload);
  // ── RD1d / RD1j: See extracted outfit, the Studio hand-offs, a Clean outfit's raw (useDetailExtras.tsx — her character
  // page's Library section draws the same detail) ──
  // RD1q: the picture the panel shows now (kept by useDetailPairs, below) — a read or a delete that answers after the panel
  // moved on touches nothing
  const shownId = useRef<string | null>(null);
  const actions = useDetailActions(lib, shownId);
  const { setExtracted, seeExtracted, toStudio } = actions;
  // ── RD2b: Clean outfits — the page's one poll of the server's batches, the panel ──
  const cleaning = useCleanBatches(lib);
  // ── RD5a: the remove / delete operations (the right-click menu, All outfits' bar, the detail's × and Trash) ──
  const pictureOps = usePictureOps({
    lib,
    // pictures moved to the Trash: their detail closes (useDetailExtras.tsx — only while the panel still shows one of them)
    onGone: actions.onGone,
  });
  // ── a picture's detail (LibraryDetail.tsx — the Character page's Library section draws the same) ──
  const detail = useLibraryDetail({
    lib,
    phone,
    open: firstOpen,
    menu: firstMenu,
    uses: givenUses,
    ...actions.options,
    clean: { stateOf: cleaning.stateOf, open: (it, her) => cleaning.open({ ids: [it.id], her }), retry: cleaning.retry },
    ops: {
      removeFromOne: (it, c) => void pictureOps.removeFrom([{ id: it.id, status: null, holders: it.characters ?? [] }], [c], "picture"),
      trashOne: (it) => void pictureOps.trash([it.id]),
    },
    // RD5b: the pair block and View larger (the site Lightbox) — useDetailPairs, below (it needs the body)
    pairs: { of: (it) => extras.pairs.of(it), view: (it) => extras.viewLarger(it) },
  });
  // RD1d: `&open=<id>` (the Lightbox's Open in Library) — that picture's detail opens, the Lightbox closes, the parameter
  // leaves the URL (in render: React's "adjust state when a prop changes" pattern; the URL rewrite in an effect)
  const openParam = readOpenParam(new URLSearchParams(qs));
  const [openSeen, setOpenSeen] = useState<string | null>(null);
  if (openParam !== openSeen) {
    setOpenSeen(openParam);
    if (openParam) {
      setExtracted(null);
      detail.openById(openParam);
    }
  }
  useEffect(() => {
    if (openParam) window.history.replaceState(null, "", `${pathname}${librarySearch(url) ? `?${librarySearch(url)}` : ""}`);
  }, [openParam, pathname, url]);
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
    // the page's own parts (the drag onto her folders, the rows' "…", the phone's folder buttons)
    page: true,
    // Trending's Select mode in place of Manage; entering it closes the detail
    select: true,
    onSelect: closeDetail,
    start,
    // RD2b: "Cleaning…" / "Failed · Retry" on a tile
    // OP10: the state (the memoised tile draws the badge, CleanBadge)
    cleanOf: cleaning.stateOf,
    onRetry: cleaning.retry,
    // RD5a: a tile's right-click → the picture menu (below)
    onPictureMenu: (r) => pictureMenu.open(r),
  });
  const { data, items, folder, selecting, browse } = body;
  const { searchField, grid, fileInput, treeNav, folderButtons, subButtons, subLine, phoneNewField } = body.parts;
  const addedBy = people.length > 0 ? <AddedByDrop people={people} who={who} onPick={(id) => nav.go({ who: id })} phone={phone} /> : null;
  // RD1k: Library › All outfits (AllOutfits.tsx) — its own grid, tabs, filters, selection and Assign to
  const allView = isAllOutfitsFolder(folder);
  const ao = useAllOutfits({ lib, phone, active: allView, openId: detail.openId, onOpen: detail.open, clean: cleaning, ops: pictureOps, onMenu: (r) => pictureMenu.open(r), who, onEveryone: () => nav.go({ who: null }), phoneAddedBy: addedBy });
  // RD2b: « Clean outfits (N) » in her Raw or a raw folder of hers (never Done, never Clean): the selected photos still to do
  const herOpen = openCharacterOf(folder, lib.roster);
  const byId = useMemo(() => new Map(items.map((x) => [x.id, x])), [items]);
  const herCleanable =
    herOpen && isRawTodoPath(herOpen.at)
      ? cleanEligibleOf(
          body.sel,
          (id) => {
            const x = byId.get(id);
            return !!x && doneActionOf(x, herOpen.c)?.done === true;
          },
          (id) => cleaning.stateOf(id)?.state,
        )
      : null;
  const herBtn = herCleanable ? cleanButtonOf(herCleanable) : null;
  const herClean = (look: "bar" | "icon") =>
    herOpen && herCleanable && herBtn?.show ? (
      <CleanButton n={herBtn.n} off={herBtn.off || body.busy} tip={herBtn.tip} look={look} onClick={() => cleaning.open({ ids: herCleanable.ids, her: herOpen.c, onLaunched: body.endSelect })} />
    ) : null;
  // DN3 (2026-12-12, Adam): Delete in a model's folder bar too (it was only All outfits' and the right-click menu's) — the
  // selection to the Trash for every model, after the confirm window (pictureOps.trash → deleteAsk.ts)
  const herDel = (look: "bar" | "phone") =>
    body.charFolder ? (
      <DeleteButton n={body.sel.size} busy={body.busy || pictureOps.busy} phone={look === "phone"} onRun={() => void pictureOps.trash([...body.sel], body.menuHost.dropSel)} />
    ) : null;
  // ── RD5a: the right-click menu on a picture — All outfits (its tab's status) or one of a model's folders ──
  const aoStatusById = useMemo(() => new Map(ao.entries.map((e) => [e.item.id, e.status])), [ao.entries]);
  const menuPlace: MenuPlace | null = allView ? { kind: "all" } : herOpen ? { kind: "folder", her: herOpen.c, rawTodo: isRawTodoPath(herOpen.at) } : null;
  const menuStatusOf = (it: WardrobeItem): PictureStatus | null => {
    if (allView) return aoStatusById.get(it.id) ?? null;
    if (!herOpen) return null;
    const d = doneActionOf(it, herOpen.c);
    if (d) return d.done ? "raw" : "done";
    return isCleanPhoto(it, herOpen.c) ? "clean" : null;
  };
  const pictureMenu = usePictureMenu({
    lib,
    ops: pictureOps,
    place: menuPlace,
    statusOf: menuStatusOf,
    cleanOf: (ids) => {
      // the Clean outfits button's own rule (All outfits: its Raw photos; her Raw: the photos still to do)
      if (!allView && !(herOpen && isRawTodoPath(herOpen.at))) return null;
      const e = cleanEligibleOf(
        ids,
        (id) => {
          const x = byId.get(id);
          return !!x && menuStatusOf(x) === "raw";
        },
        (id) => cleaning.stateOf(id)?.state,
      );
      return { facts: cleanButtonOf(e), ids: e.ids };
    },
    onClean: (ids, host) => cleaning.open({ ids: [...ids], her: allView ? null : (herOpen?.c ?? null), onLaunched: host.clearSel }),
    detail: { rename: detail.rename },
    // RD5b: the menu's first row
    view: (it) => viewLarger(it),
    studio: { use: (it, her) => void toStudio(it, her, false), extract: (it, her) => void toStudio(it, her, true) },
    // the detail opens on it first (the Lightbox opens over the picture the panel shows)
    seeExtracted: (it) => {
      detail.open(it);
      window.setTimeout(() => void seeExtracted(it), 0);
    },
  });
  const progressText = cleaning.progress?.text ?? null;
  useHideTabBar(phone && (selecting || (allView && ao.selecting)));

  const openItem = detail.openId ? (items.find((x) => x.id === detail.openId) ?? null) : null;
  // RD1q: the detail opened from All outfits — the picture's status there and the models holding it (its status actions)
  const aoEntry = allView && openItem ? (ao.entries.find((e) => e.item.id === openItem.id) ?? null) : null;
  const aoContext = useMemo<AllOutfitsContext | null>(
    () =>
      aoEntry
        ? { status: aoEntry.status, holders: aoEntry.models.map((m) => lib.roster.find((c) => c.id.toLowerCase() === m.toLowerCase())).filter((c): c is LibCharacter => !!c) }
        : null,
    [aoEntry, lib.roster],
  );
  // ── RD1g / RD1j / RD5b: the open picture's reads, the pair block and View larger (useDetailExtras.tsx) ──
  const { idx: aoIdx, pairsRead: aoPairsRead } = ao;
  /** All outfits: a picture's pair from the page's pair index (undefined until it is read) */
  const aoPairOf = useMemo<PairOf | null>(
    () =>
      allView
        ? (it) => {
            const st = aoStatusById.get(it.id) ?? null;
            const side = pairSideOf(st);
            return side ? { side, pics: aoPairsRead ? pairPicsOfIndex(it, st, aoIdx, byId, lib.roster) : undefined } : null;
          }
        : null,
    [allView, aoStatusById, aoPairsRead, aoIdx, byId, lib.roster],
  );
  const aoShown = ao.shown;
  const gridPics = useMemo(() => (allView ? aoShown.map((e) => e.item) : body.shown), [allView, aoShown, body.shown]);
  const extras = useDetailPairs({
    lib,
    actions,
    openId: detail.openId,
    open: detail.open,
    close: detail.close,
    openItem,
    charFolder: body.charFolder,
    her: herOpen?.c.id ?? null,
    byId,
    shown: gridPics,
    pairOf: aoPairOf,
    // RD1q: a Raw / Done photo opened from All outfits → the extraction template read now too
    extractable: aoContext?.status === "raw" || aoContext?.status === "done",
  });
  const { foundOf, rawsOf, viewLarger, viewer: viewerBox } = extras;

  // ── the whole page is a drop zone for files (a drag that carries "Files"; a dragged tile never does) ──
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

  const extractedBox = actions.box;

  // ── the detail's body (the panel's and the phone sheet's): LibraryDetail.tsx ──
  const detailBody = (it: WardrobeItem) => detail.render(body, it, foundOf(it), rawsOf(it), aoContext);

  if (phone) {
    return (
      <div className={cls("libp-root phone", selecting && "sel")} data-testid="library-page" data-select={selecting ? "on" : undefined}>
        <div className="tr-sub libp-psub">{folderButtons()}</div>
        <div className="tr-scroll libp-scroll" ref={placeRef}>
          {!allView && subButtons("libp-psub2")}
          {!allView && (
            <div className="lib-searchrow">
              {searchField}
              {addedBy}
            </div>
          )}
          {allView ? (
            <div className="lib-sub libp-psubl">{ao.heading}</div>
          ) : selecting ? (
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
          {progressText && (
            <div className="libp-cbpline">
              <CleanProgress text={progressText} />
            </div>
          )}
          {allView ? ao.grid : grid}
        </div>
        {selecting && (
          <LibPhoneBar
            body={body}
            extra={
              <>
                {herDel("phone")}
                {herClean("icon")}
              </>
            }
          />
        )}
        {allView && ao.phoneBar}
        {allView && ao.dialog}
        {openItem && (
          <Sheet title={detailTitleOf(openItem)} closeLabel={LIB_COPY.close} onClose={closeDetail} tall>
            {detailBody(openItem)}
          </Sheet>
        )}
        {fileInput}
        {dropOverlay}
        {extractedBox}
        {viewerBox}
        {cleaning.panel}
        {pictureMenu.node}
      </div>
    );
  }

  // the view's words ("Library / Pictures", "Library / Anna Lush / Clean / gym girl"); a search keeps them (it searches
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
          <CleanProgress text={progressText} />
          <span className="sp" />
          {!allView && searchField}
          {addedBy}
          <button type="button" className="lib-btn" onClick={browse}>
            {Ic.upload()}
            {LIB_COPY.upload}
          </button>
          {selecting && !allView && (
            <LibSetBar
              body={body}
              extra={
                <>
                  {herDel("bar")}
                  {herClean("bar")}
                </>
              }
            />
          )}
        </div>
        <div className="tr-h2 libp-h2">{allView ? ao.heading : subLine(null)}</div>
      </div>
      {treeNav("libp-tree")}
      <div className="tr-scroll libp-scroll" ref={placeRef}>
        {allView ? ao.grid : grid}
      </div>
      {allView && ao.dialog}
      {openItem && (
        <DetailPanel className="libp-detail" it={openItem} onClose={closeDetail}>
          {detailBody(openItem)}
        </DetailPanel>
      )}
      {fileInput}
      {dropOverlay}
      {extractedBox}
      {viewerBox}
      {cleaning.panel}
      {pictureMenu.node}
      {/* RD1: the detail's Mark as done / Move back to Raw (RD1d: See extracted outfit, the Lightbox's Open in Library) explain
          themselves on hover (ui/HoverTips) */}
      <HoverTips />
    </div>
  );
}
