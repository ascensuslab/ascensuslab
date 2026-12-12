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

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Lightbox from "@/components/lightbox/Lightbox";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Sheet from "@/components/shell/Sheet";
import HoverTips from "@/components/ui/HoverTips";
import { useHideTabBar } from "@/components/shell/phoneSlots";
import { useIsPhone } from "@/lib/useIsPhone";
import { toast } from "@/components/ui/feedback";
import { fetchExtractedOutfits, fetchRawOfOutfit, isRawTodoPath, type ExtractedOutfit, type WardrobeItem, type WardrobeUse } from "@/lib/wardrobe";
import { Ic, cls, errText, useLibraryBody, useLibraryData, type LibraryBodyOptions, type LibraryNav, type LibraryPreload } from "./LibraryBody";
import { DetailPanel, useLibraryDetail, type AllOutfitsContext, type DetailMenu } from "./LibraryDetail";
import { LibPhoneBar, LibPhoneSummary, LibSetBar } from "./LibrarySelect";
import { LIB_COPY, detailTitleOf, doneActionOf, isCleanPhoto, librarySearch, offersExtracted, openCharacterOf, pagePathLabels, readLibraryUrl, readOpenParam, type LibCharacter, type LibraryUrl } from "./libraryModel";
import { useCleanBatches } from "./CleanPanel";
import { CleanButton, CleanProgress } from "./cleanBatch";
import { cleanButtonOf, cleanEligibleOf } from "./cleanBatchModel";
import ExtractedOutfits from "./ExtractedOutfits";
import { useAllOutfits } from "./AllOutfits";
import { DeleteButton, usePictureMenu, usePictureOps } from "./PictureMenu";
import type { MenuPlace, PictureStatus } from "./pictureMenuModel";
import { isAllOutfitsFolder } from "@/lib/wardrobeAllOutfits";
import { asExtracted, pairPicsOfExtracted, pairPicsOfIndex, pairSideOf, viewerItemsOf, type PairPic, type PairSide } from "./pairViewModel";
import { preloadDisplay } from "@/lib/thumb";
import { libraryLabel } from "./useLibraryPicks";
import { HANDOFF_WORDS, libraryStudioHref } from "@/lib/studio/libraryHandoff";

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

/** RD1g: "See extracted outfit"'s reads, per picture id: the read and the links it was asked under (the picture moved out of
 *  Done and back, or filed again → its links changed → read again). A failed read leaves the map. */
type ExtractedAsks = Map<string, { key: string; read: Promise<ExtractedOutfit[]> }>;
const linksKeyOf = (it: Pick<WardrobeItem, "paths" | "characters">): string => JSON.stringify([it.characters ?? [], it.paths ?? {}]);
function askExtracted(asks: ExtractedAsks, id: string, key: string, read: (id: string) => Promise<ExtractedOutfit[]> = fetchExtractedOutfits): Promise<ExtractedOutfit[]> {
  const had = asks.get(id);
  if (had && had.key === key) return had.read;
  const ask = { key, read: read(id) };
  asks.set(id, ask);
  ask.read.catch(() => {
    if (asks.get(id) === ask) asks.delete(id);
  });
  return ask.read;
}

/** RD1j: the account's outfit-extraction template for "Extract outfit in Studio" (GET /api/studio/templates/outfit) */
type OutfitTemplate = { template: { id: string; name: string } | null; model: string | null };
async function fetchOutfitTemplate(): Promise<OutfitTemplate> {
  const res = await fetch("/api/studio/templates/outfit", { cache: "no-store" });
  const body = (await res.json().catch(() => null)) as (OutfitTemplate & { error?: string }) | null;
  if (!res.ok || !body) throw new Error(body?.error ?? `The templates did not answer (${res.status}).`);
  return { template: body.template ?? null, model: body.model ?? null };
}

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
  // the Pictures chip, kept for the view it was chosen in (the chip rewrites the URL in place, as the search does)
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
  // ── RD1d: Raw › Done's "See extracted outfit" — the outfits read, then the Lightbox over them (ExtractedOutfits.tsx) ──
  const [extracted, setExtracted] = useState<{ raw: WardrobeItem; outfits: ExtractedOutfit[]; start?: string } | null>(null);
  const [looking, setLooking] = useState<string | null>(null);
  // RD1g: the read starts when the detail opens on a Done photo (below) and is kept per picture for the page's life — a
  // click then opens the Lightbox at once, or waits for that same read (one request per picture, never two in flight)
  const asks = useRef<ExtractedAsks>(new Map());
  // RD1q: the picture the panel shows now (set below, once the detail exists) — a read that answers after the panel moved on
  // opens nothing; the photo being read (synchronously: a second click on it waits for the same read)
  const shownId = useRef<string | null>(null);
  const lookingNow = useRef<string | null>(null);
  const seeExtracted = async (raw: WardrobeItem) => {
    if (lookingNow.current === raw.id) return;
    lookingNow.current = raw.id;
    setLooking(raw.id);
    try {
      const outfits = await askExtracted(asks.current, raw.id, linksKeyOf(raw));
      if (shownId.current !== raw.id) return; // the panel shows another photo now (or closed)
      if (outfits.length) setExtracted({ raw, outfits });
      else toast({ title: LIB_COPY.noExtracted, detail: LIB_COPY.noExtractedDetail });
    } catch (e) {
      if (shownId.current === raw.id) toast({ title: LIB_COPY.extractedFailed, detail: errText(e) });
    } finally {
      if (lookingNow.current === raw.id) {
        lookingNow.current = null;
        setLooking(null);
      }
    }
  };
  // ── RD1j: the Studio hand-offs (lib/studio/libraryHandoff.ts) — the extraction template read once a Raw / Done photo of hers
  // opens (kept for the page's life; a failure is read again on the click), then a click opens the Studio, ready ──
  const tplAsk = useRef<Promise<OutfitTemplate> | null>(null);
  // RD1q: the template's name for the hover tip — undefined = still looking (or to read again), null = none found
  const [tplName, setTplName] = useState<string | null | undefined>(undefined);
  const askTemplate = () => {
    if (!tplAsk.current) {
      const ask = fetchOutfitTemplate();
      tplAsk.current = ask;
      ask.then((t) => setTplName(t.template?.name ?? null)).catch(() => {
        if (tplAsk.current === ask) tplAsk.current = null;
      });
    }
    return tplAsk.current;
  };
  // RD1q: one hand-off at a time — a double click (or a click while the template is read) does not open the Studio twice
  const [going, setGoing] = useState<string | null>(null);
  const goingNow = useRef(false);
  const toStudio = async (it: WardrobeItem, her: { id: string } | null, extract: boolean) => {
    if (goingNow.current) return;
    goingNow.current = true;
    setGoing(it.id);
    try {
      let t: OutfitTemplate = { template: null, model: null };
      if (extract) {
        t = await askTemplate().catch(() => t);
        if (!t.template) toast({ title: HANDOFF_WORDS.noTemplate, detail: HANDOFF_WORDS.noTemplateDetail });
      }
      router.push(libraryStudioHref({ url: it.url, label: libraryLabel(it), characterId: her?.id ?? null, templateId: t.template?.id ?? null, model: t.model }));
    } finally {
      // the page is leaving; should it stay (a navigation that did not happen), the buttons come back
      window.setTimeout(() => {
        goingNow.current = false;
        setGoing(null);
      }, 4000);
    }
  };
  // RD1q: the raw is not among the pictures read → the Lightbox from what the server answered (never a dead button)
  const rawItemOf = (it: WardrobeItem, raw: ExtractedOutfit): WardrobeItem =>
    lib.data?.items.find((x) => x.id === raw.id) ?? {
      id: raw.id,
      user_id: it.user_id,
      kind: "outfit",
      folder: "",
      url: raw.url,
      name: null,
      width: null,
      height: null,
      sort: 0,
      created_at: it.created_at,
      characters: raw.character ? [raw.character] : [],
      paths: raw.character ? { [raw.character]: raw.path } : {},
    };
  const seeRaw = (it: WardrobeItem, raw: ExtractedOutfit, her: { id: string }) => {
    const rawItem = rawItemOf(it, raw);
    const path = it.paths?.[her.id] ?? "clean";
    setExtracted({ raw: rawItem, outfits: [{ id: it.id, url: it.url, character: her.id, path }] });
  };
  // ── RD2b: Clean outfits — the page's one poll of the server's batches, the panel ──
  const cleaning = useCleanBatches(lib);
  // ── RD5a: the remove / delete operations (the right-click menu, All outfits' bar, the detail's × and Trash) ──
  const pictureOps = usePictureOps({
    lib,
    // pictures moved to the Trash: their detail closes
    onGone: (ids) => {
      if (shownId.current && ids.includes(shownId.current)) detail.close();
    },
  });
  // ── a picture's detail (LibraryDetail.tsx — the Character page's Library section draws the same) ──
  const detail = useLibraryDetail({
    lib,
    phone,
    open: firstOpen,
    menu: firstMenu,
    uses: givenUses,
    extracted: { onSee: (it) => void seeExtracted(it), busy: looking },
    studio: { extract: (it, her) => void toStudio(it, her, true), use: (it, her) => void toStudio(it, her, false), seeRaw, template: tplName, busy: going },
    clean: { stateOf: cleaning.stateOf, open: (it, her) => cleaning.open({ ids: [it.id], her }), retry: cleaning.retry },
    ops: {
      removeFromOne: (it, c) => void pictureOps.removeFrom([{ id: it.id, status: null, holders: it.characters ?? [] }], [c], "picture"),
      trashOne: (it) => void pictureOps.trash([it.id]),
    },
    // RD5b: the pair block (below: pairViewOf) and View larger (the site Lightbox)
    pairs: { of: (it) => pairViewOf(it), view: (it) => viewLarger(it) },
  });
  useEffect(() => {
    shownId.current = detail.openId;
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
  // RD1k: Library › All outfits (AllOutfits.tsx) — its own grid, tabs, filters, selection and Assign to
  const allView = isAllOutfitsFolder(folder);
  const ao = useAllOutfits({ lib, phone, active: allView, openId: detail.openId, onOpen: detail.open, clean: cleaning, ops: pictureOps, onMenu: (r) => pictureMenu.open(r) });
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
  // RD1g: the detail open on a picture of hers in Raw › Done → its extracted outfits read now (a failure stays quiet here;
  // the click reads again and says it)
  const ahead = openItem && body.charFolder && offersExtracted(openItem, body.charFolder) ? openItem : null;
  const aheadId = ahead?.id ?? null;
  const aheadKey = ahead ? linksKeyOf(ahead) : "";
  // RD1h: once they answer, the display variants the Lightbox will show (the raw and each outfit, thumb.ts displayUrl) are
  // fetched too, so "See extracted outfit" opens on cached pictures, not on a cold Cloudflare transform
  const aheadUrl = ahead?.url ?? null;
  // RD1i: what that read answered, for the detail's raw / outfit pair (its id and links: a stale answer is not shown;
  // a failed read → nothing found — the raw alone, as before)
  const [found, setFound] = useState<{ id: string; key: string; outfits: readonly ExtractedOutfit[] } | null>(null);
  useEffect(() => {
    if (!aheadId) return;
    let live = true;
    askExtracted(asks.current, aheadId, aheadKey)
      .then((outfits) => {
        if (live) setFound({ id: aheadId, key: aheadKey, outfits });
        if (outfits.length && aheadUrl) preloadDisplay([aheadUrl, ...outfits.map((o) => o.url)]);
      })
      .catch(() => {
        if (live) setFound({ id: aheadId, key: aheadKey, outfits: [] });
      });
    return () => {
      live = false;
    };
  }, [aheadId, aheadKey, aheadUrl]);
  // RD1j: the detail open on a photo of hers in Raw or Done → the extraction template read now (the hover tip names it)
  const extractable = !!(openItem && body.charFolder && doneActionOf(openItem, body.charFolder)) || aoContext?.status === "raw" || aoContext?.status === "done";
  useEffect(() => {
    if (extractable) void askTemplate()?.catch(() => {});
  }, [extractable]);
  // RD1j: the detail open on a Clean photo of hers → the raw it was extracted from read now (RD1g's way, kept per picture)
  const rawAsks = useRef<ExtractedAsks>(new Map());
  const cleanAhead = openItem && body.charFolder && isCleanPhoto(openItem, body.charFolder) ? openItem : null;
  const cleanId = cleanAhead?.id ?? null;
  const cleanKey = cleanAhead ? linksKeyOf(cleanAhead) : "";
  const [madeFrom, setMadeFrom] = useState<{ id: string; key: string; raws: readonly ExtractedOutfit[] } | null>(null);
  useEffect(() => {
    if (!cleanId) return;
    let live = true;
    askExtracted(rawAsks.current, cleanId, cleanKey, fetchRawOfOutfit)
      .then((raws) => {
        if (live) setMadeFrom({ id: cleanId, key: cleanKey, raws });
        if (raws.length) preloadDisplay(raws.map((r) => r.url));
      })
      .catch(() => {
        if (live) setMadeFrom({ id: cleanId, key: cleanKey, raws: [] });
      });
    return () => {
      live = false;
    };
  }, [cleanId, cleanKey]);
  const rawsOf = (it: WardrobeItem): readonly ExtractedOutfit[] | undefined => (madeFrom && madeFrom.id === it.id && madeFrom.key === linksKeyOf(it) ? madeFrom.raws : undefined);
  /** RD1i: the open Done photo's outfits — undefined while the read runs */
  const foundOf = (it: WardrobeItem): readonly ExtractedOutfit[] | undefined => (found && found.id === it.id && found.key === linksKeyOf(it) ? found.outfits : undefined);

  // ── RD5b: the pair in the detail, and View larger ──
  const { idx: aoIdx, pairsRead: aoPairsRead } = ao;
  const charFolder = body.charFolder;
  /** a picture's pair: All outfits → the page's pair index (undefined until it is read); her folder → the reads above
   *  (her Clean outfit → its raws, her Done photo → its outfits; only the open picture's); elsewhere none */
  const pairPicsOf = useCallback(
    (it: WardrobeItem): { side: PairSide; pics: readonly PairPic[] | undefined } | null => {
      if (allView) {
        const st = aoStatusById.get(it.id) ?? null;
        const side = pairSideOf(st);
        return side ? { side, pics: aoPairsRead ? pairPicsOfIndex(it, st, aoIdx, byId, lib.roster) : undefined } : null;
      }
      if (!charFolder) return null;
      const key = linksKeyOf(it);
      if (isCleanPhoto(it, charFolder)) return { side: "raw", pics: pairPicsOfExtracted(madeFrom && madeFrom.id === it.id && madeFrom.key === key ? madeFrom.raws : undefined, "raw", byId, lib.roster) };
      if (offersExtracted(it, charFolder)) return { side: "clean", pics: pairPicsOfExtracted(found && found.id === it.id && found.key === key ? found.outfits : undefined, "clean", byId, lib.roster) };
      return null;
    },
    [allView, aoStatusById, aoPairsRead, aoIdx, byId, lib.roster, charFolder, madeFrom, found],
  );
  /** a thumbnail of the pair → the side by side Lightbox: main | the picture clicked (ExtractedOutfits.tsx) */
  const comparePair = (main: WardrobeItem, side: PairSide, pics: readonly PairPic[], p: PairPic) => {
    if (side === "clean") return setExtracted({ raw: main, outfits: pics.map(asExtracted), start: p.id });
    const her = herOpen?.c.id ?? main.characters?.[0] ?? "";
    setExtracted({ raw: rawItemOf(main, asExtracted(p)), outfits: [{ id: main.id, url: main.url, character: her, path: her ? (main.paths?.[her] ?? "clean") : "clean" }] });
  };
  const pairViewOf = (it: WardrobeItem) => {
    const pv = pairPicsOf(it);
    if (!pv) return null;
    return {
      ...pv,
      compare: (p: PairPic) => comparePair(it, pv.side, pv.pics ?? [], p),
      // its ↗: that picture in the panel (the grid stays as it is)
      select: (p: PairPic) => {
        const x = byId.get(p.id);
        if (x) detail.open(x);
      },
      canSelect: (p: PairPic) => byId.has(p.id),
    };
  };
  // View larger: THE site Lightbox over the grid shown, in its order and filters (the picture alone when the grid does not
  // show it); a picture with a known pair → its Compare
  const [viewKey, setViewKey] = useState<string | null>(null);
  const aoShown = ao.shown;
  const gridPics = useMemo(() => (allView ? aoShown.map((e) => e.item) : body.shown), [allView, aoShown, body.shown]);
  const viewOn = viewKey !== null;
  const viewItems = useMemo(() => {
    if (!viewOn) return [];
    const inGrid = gridPics.some((x) => x.id === viewKey);
    const one = viewKey ? byId.get(viewKey) : undefined;
    const list = inGrid ? gridPics : one ? [one] : [];
    return viewerItemsOf(list, (x) => {
      const pv = pairPicsOf(x as WardrobeItem);
      return pv && pv.pics?.length ? { side: pv.side, pics: pv.pics } : null;
    });
    // the list is taken when the Lightbox opens and as the grid changes; stepping (viewKey) never rebuilds it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewOn, gridPics, byId, pairPicsOf]);
  const viewLarger = (it: WardrobeItem) => {
    setExtracted(null);
    setViewKey(it.id);
  };
  /** the Lightbox's ← → set the picture; its close leaves the panel on the picture last shown (when the panel is open) */
  const onView = (k: string | null) => {
    if (k) return setViewKey(k);
    const last = viewKey;
    setViewKey(null);
    const x = last ? byId.get(last) : undefined;
    if (x && detail.openId && x.id !== detail.openId) detail.open(x);
  };
  const viewerBox =
    viewKey && viewItems.length && typeof document !== "undefined" ? createPortal(<Lightbox items={viewItems} openKey={viewKey} onOpen={onView} />, document.body) : null;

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

  const extractedBox = extracted ? <ExtractedOutfits raw={extracted.raw} outfits={extracted.outfits} roster={lib.roster} start={extracted.start} onClose={() => setExtracted(null)} /> : null;

  // ── the detail's body (the panel's and the phone sheet's): LibraryDetail.tsx ──
  const detailBody = (it: WardrobeItem) => detail.render(body, it, foundOf(it), rawsOf(it), aoContext);

  if (phone) {
    return (
      <div className={cls("libp-root phone", selecting && "sel")} data-testid="library-page" data-select={selecting ? "on" : undefined}>
        <div className="tr-sub libp-psub">{folderButtons()}</div>
        <div className="tr-scroll libp-scroll">
          {!allView && subButtons("libp-psub2")}
          {!allView && <div className="lib-searchrow">{searchField}</div>}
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
      <div className="tr-scroll libp-scroll">{allView ? ao.grid : grid}</div>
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
