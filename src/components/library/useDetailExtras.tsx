"use client";

// The picture detail's extras (LibraryDetail.tsx options `extracted`, `studio`, `pairs`) for both callers of the detail:
// the Library page and her character page's Library section (CharacterFolder.tsx — CH1: the section's detail IS the
// Library page's, the same picture drawing the same bytes). Until 12-12 they lived in LibraryPage.tsx alone (RD1d, RD1j,
// RD5b), so her character page drew a poorer detail: no « Use in Studio », no « Raw photo » pair, no View larger.
// Moved here unchanged. Two hooks, in the order the detail needs them:
//   useDetailActions(lib)  — before useLibraryDetail: RD1d « See extracted outfit » (the reads kept per picture), RD1j the
//                            Studio hand-offs (the extraction template read once, one hand-off at a time) and a Clean
//                            outfit's raw → `options` for useLibraryDetail; `box` = the side by side Lightbox
//                            (ExtractedOutfits.tsx); `onGone` = RD5a's "pictures moved to the Trash: their detail closes"
//                            (a delete that answers later closes the panel only while it still shows one of them)
//   useDetailPairs({...})  — after the body: the open picture's reads (a Done photo's outfits, a Clean outfit's raws →
//                            foundOf / rawsOf for detail.render), the extraction template read when a Raw / Done photo
//                            opens, RD5b's pair block and View larger (THE site Lightbox over the grid shown, `viewer`)
// All outfits (the Library page only) brings its own pair index (`pairOf`).

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import Lightbox from "@/components/lightbox/Lightbox";
import { toast } from "@/components/ui/feedback";
import { fetchExtractedOutfits, fetchRawOfOutfit, type ExtractedOutfit, type WardrobeItem } from "@/lib/wardrobe";
import { preloadDisplay } from "@/lib/thumb";
import { HANDOFF_WORDS, libraryStudioHref } from "@/lib/studio/libraryHandoff";
import { errText, type LibraryData } from "./LibraryBody";
import type { LibraryDetail, LibraryDetailOptions, PairView } from "./LibraryDetail";
import { LIB_COPY, doneActionOf, isCleanPhoto, offersExtracted, type LibCharacter } from "./libraryModel";
import { asExtracted, pairPicsOfExtracted, viewerItemsOf, type PairPic, type PairSide } from "./pairViewModel";
import { libraryLabel } from "./useLibraryPicks";
import ExtractedOutfits from "./ExtractedOutfits";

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

/** the side by side Lightbox's pictures: the raw, its outfits, the one to start on */
type ExtractedShown = { raw: WardrobeItem; outfits: ExtractedOutfit[]; start?: string };

export type DetailActions = ReturnType<typeof useDetailActions>;

/** RD1d + RD1j — see the header. `shownRef` = the picture the panel shows now (the page's ref — it reads it too; useDetailPairs
 *  keeps it): a read that answers after the panel moved on opens nothing. */
export function useDetailActions(lib: LibraryData, shownRef: RefObject<string | null>) {
  const router = useRouter();
  // ── RD1d: Raw › Done's "See extracted outfit" — the outfits read, then the Lightbox over them (ExtractedOutfits.tsx) ──
  const [extracted, setExtracted] = useState<ExtractedShown | null>(null);
  const [looking, setLooking] = useState<string | null>(null);
  // RD1g: the read starts when the detail opens on a Done photo (useDetailPairs) and is kept per picture for the page's life —
  // a click then opens the Lightbox at once, or waits for that same read (one request per picture, never two in flight)
  const asks = useRef<ExtractedAsks>(new Map());
  // RD1q: the picture the panel shows now (set once the detail exists) — a read that answers after the panel moved on
  // opens nothing; the photo being read (synchronously: a second click on it waits for the same read)
  const lookingNow = useRef<string | null>(null);
  const seeExtracted = async (raw: WardrobeItem) => {
    if (lookingNow.current === raw.id) return;
    lookingNow.current = raw.id;
    setLooking(raw.id);
    try {
      const outfits = await askExtracted(asks.current, raw.id, linksKeyOf(raw));
      if (shownRef.current !== raw.id) return; // the panel shows another photo now (or closed)
      if (outfits.length) setExtracted({ raw, outfits });
      else toast({ title: LIB_COPY.noExtracted, detail: LIB_COPY.noExtractedDetail });
    } catch (e) {
      if (shownRef.current === raw.id) toast({ title: LIB_COPY.extractedFailed, detail: errText(e) });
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
  // RD5a: pictures moved to the Trash → their detail closes. The detail is made after the operations that call this (it takes
  // them), so its close is kept here by useDetailPairs; a delete that answers after the panel moved on closes nothing
  const closeRef = useRef<() => void>(() => {});
  const onGone = (ids: readonly string[]) => {
    const shown = shownRef.current;
    if (shown && ids.includes(shown)) closeRef.current();
  };
  const options: Pick<LibraryDetailOptions, "extracted" | "studio"> = {
    extracted: { onSee: (it) => void seeExtracted(it), busy: looking },
    studio: { extract: (it, her) => void toStudio(it, her, true), use: (it, her) => void toStudio(it, her, false), seeRaw, template: tplName, busy: going },
  };
  const box = extracted ? <ExtractedOutfits raw={extracted.raw} outfits={extracted.outfits} roster={lib.roster} start={extracted.start} onClose={() => setExtracted(null)} /> : null;
  return { options, box, onGone, setExtracted, seeExtracted, toStudio, askTemplate, rawItemOf, asks, shownRef, closeRef };
}

/** a picture's pair from a page's own index (All outfits) — undefined pics while it is read; null = none */
export type PairOf = (it: WardrobeItem) => { side: PairSide; pics: readonly PairPic[] | undefined } | null;

/** The open picture's reads, the pair block and View larger — see the header. */
export function useDetailPairs({
  lib,
  actions,
  openId,
  open,
  close,
  openItem,
  charFolder,
  her,
  byId,
  shown,
  pairOf,
  extractable: alsoExtractable = false,
}: {
  lib: LibraryData;
  actions: DetailActions;
  /** the detail's open picture, its open and its close (passed as values: the detail object itself stays the page's) */
  openId: string | null;
  open: LibraryDetail["open"];
  close: LibraryDetail["close"];
  /** the picture the detail shows (null = closed) */
  openItem: WardrobeItem | null;
  /** the model whose folder is shown (null = none: Pictures, All outfits) */
  charFolder: LibCharacter | null;
  /** the model a side by side files the main picture under (the folder's; null = its first model) */
  her: string | null;
  byId: ReadonlyMap<string, WardrobeItem>;
  /** the grid shown, in its order and filters (View larger walks it) */
  shown: readonly WardrobeItem[];
  /** All outfits (the Library page): the pair from the page's index — absent/null = a model's folder's reads */
  pairOf?: PairOf | null;
  /** RD1q: the detail opened from All outfits on a Raw / Done photo → the extraction template read now too */
  extractable?: boolean;
}) {
  const { asks, shownRef, closeRef, setExtracted, rawItemOf, askTemplate } = actions;
  // the picture the panel shows now and its close, for the answers that come later (See extracted outfit, onGone)
  useEffect(() => {
    shownRef.current = openId;
    closeRef.current = close;
  });
  // RD1g: the detail open on a picture of hers in Raw › Done → its extracted outfits read now (a failure stays quiet here;
  // the click reads again and says it)
  const ahead = openItem && charFolder && offersExtracted(openItem, charFolder) ? openItem : null;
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
  }, [asks, aheadId, aheadKey, aheadUrl]);
  // RD1j: the detail open on a photo of hers in Raw or Done → the extraction template read now (the hover tip names it)
  const extractable = !!(openItem && charFolder && doneActionOf(openItem, charFolder)) || alsoExtractable;
  useEffect(() => {
    if (extractable) void askTemplate()?.catch(() => {});
    // askTemplate keeps its one read in a ref: a new function each render, the same read
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [extractable]);
  // RD1j: the detail open on a Clean photo of hers → the raw it was extracted from read now (RD1g's way, kept per picture)
  const rawAsks = useRef<ExtractedAsks>(new Map());
  const cleanAhead = openItem && charFolder && isCleanPhoto(openItem, charFolder) ? openItem : null;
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
  /** RD1j: the open Clean outfit's raws — undefined while the read runs */
  const rawsOf = (it: WardrobeItem): readonly ExtractedOutfit[] | undefined => (madeFrom && madeFrom.id === it.id && madeFrom.key === linksKeyOf(it) ? madeFrom.raws : undefined);
  /** RD1i: the open Done photo's outfits — undefined while the read runs */
  const foundOf = (it: WardrobeItem): readonly ExtractedOutfit[] | undefined => (found && found.id === it.id && found.key === linksKeyOf(it) ? found.outfits : undefined);

  // ── RD5b: the pair in the detail, and View larger ──
  /** a picture's pair: All outfits → the page's pair index (`pairOf`); her folder → the reads above (her Clean outfit → its
   *  raws, her Done photo → its outfits; only the open picture's); elsewhere none */
  const pairPicsOf = useCallback(
    (it: WardrobeItem): { side: PairSide; pics: readonly PairPic[] | undefined } | null => {
      if (pairOf) return pairOf(it);
      if (!charFolder) return null;
      const key = linksKeyOf(it);
      if (isCleanPhoto(it, charFolder)) return { side: "raw", pics: pairPicsOfExtracted(madeFrom && madeFrom.id === it.id && madeFrom.key === key ? madeFrom.raws : undefined, "raw", byId, lib.roster) };
      if (offersExtracted(it, charFolder)) return { side: "clean", pics: pairPicsOfExtracted(found && found.id === it.id && found.key === key ? found.outfits : undefined, "clean", byId, lib.roster) };
      return null;
    },
    [pairOf, byId, lib.roster, charFolder, madeFrom, found],
  );
  /** a thumbnail of the pair → the side by side Lightbox: main | the picture clicked (ExtractedOutfits.tsx) */
  const comparePair = (main: WardrobeItem, side: PairSide, pics: readonly PairPic[], p: PairPic) => {
    if (side === "clean") return setExtracted({ raw: main, outfits: pics.map(asExtracted), start: p.id });
    const who = her ?? main.characters?.[0] ?? "";
    setExtracted({ raw: rawItemOf(main, asExtracted(p)), outfits: [{ id: main.id, url: main.url, character: who, path: who ? (main.paths?.[who] ?? "clean") : "clean" }] });
  };
  const pairViewOf = (it: WardrobeItem): PairView | null => {
    const pv = pairPicsOf(it);
    if (!pv) return null;
    return {
      ...pv,
      compare: (p: PairPic) => comparePair(it, pv.side, pv.pics ?? [], p),
      // its ↗: that picture in the panel (the grid stays as it is)
      select: (p: PairPic) => {
        const x = byId.get(p.id);
        if (x) open(x);
      },
      canSelect: (p: PairPic) => byId.has(p.id),
    };
  };
  // View larger: THE site Lightbox over the grid shown, in its order and filters (the picture alone when the grid does not
  // show it); a picture with a known pair → its Compare
  const [viewKey, setViewKey] = useState<string | null>(null);
  const viewOn = viewKey !== null;
  const viewItems = useMemo(() => {
    if (!viewOn) return [];
    const inGrid = shown.some((x) => x.id === viewKey);
    const one = viewKey ? byId.get(viewKey) : undefined;
    const list = inGrid ? shown : one ? [one] : [];
    return viewerItemsOf(list, (x) => {
      const pv = pairPicsOf(x as WardrobeItem);
      return pv && pv.pics?.length ? { side: pv.side, pics: pv.pics } : null;
    });
    // the list is taken when the Lightbox opens and as the grid changes; stepping (viewKey) never rebuilds it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewOn, shown, byId, pairPicsOf]);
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
    if (x && openId && x.id !== openId) open(x);
  };
  const viewer =
    viewKey && viewItems.length && typeof document !== "undefined" ? createPortal(<Lightbox items={viewItems} openKey={viewKey} onOpen={onView} />, document.body) : null;
  return { foundOf, rawsOf, pairs: { of: pairViewOf, view: viewLarger }, viewLarger, viewer };
}
