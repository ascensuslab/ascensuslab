"use client";

// A picture's detail — shared by the Library page and the Character page's Library section (CharacterFolder.tsx), so the
// two frames draw the same detail. useLibraryDetail(...) holds the open picture, its menu, the rename's draft and the
// "Used in" read; it hands the body (useLibraryBody) what a tile click and an Esc do (`open`, `onEscape`), and renders
// the detail's body for one picture with the body's writes (`render(body, it)`).
// RD1i (2026-12-06, Adam's pick: the mockup's A "Sections" with B's pair on top): the picture — a Done photo (her Raw › Done,
// the Library page) shows the raw and the outfit extracted from it side by side (a click on either → the side by side
// Lightbox; the ↗ = Open in Library; several → "+n"; a same-size placeholder while the read runs; nothing found → the raw
// alone) — then the Done badge (Done photos), Location (the crumbs of where it sits: Pictures, or her name › Raw › Done;
// a click opens that folder), Details (Name — "Untitled · -7.jpg" for a meaningless name — with Rename · the derived line ·
// Added (who in team mode · "11 Nov 2026") · Tags (the KIND chip first — Clothing · Backgrounds · Misc; a click → PATCH
// folder = the kind's top — then the agent's tags) · Used in · Labels). The actions, ranked: the main one full width
// (Done: See extracted outfit, then Move back to Raw; Raw: Mark as done), then a small row — Add to… (the phone only:
// every character's folders, the tick on the one it is in; the desktop drags a tile onto her rows) · Move to (in her
// folder: HER folders; Pictures has none — the kind chip says where it belongs) · Open original — and the red Remove alone
// on the last line ("Remove from <name>" in her folder: a link is removed, never the picture).
// RD1j (2026-12-06, Adam): the Library page → the Studio (lib/studio/libraryHandoff.ts; nothing is generated, the person
// presses Generate) — a Raw photo: "Extract outfit in Studio" full width first (the account's outfit-extraction template,
// this photo in the bar as a Library pick, her picked), then Mark as done; a Done photo: "Extract again in Studio" next to
// Move back to Raw; a Clean photo: the pair in reverse on top (Outfit · Raw — the raw it was extracted from, when found),
// "Use in Studio" (the photo in the bar, her picked, no template), then "See raw photo" (the side by side Lightbox) when found.
// On her character page (`body.scope`): her Clean folders only. See docs/LIBRARY.md.
// DetailPanel is the desktop panel's frame (its 46 px head: the name · ×); the phone frames it in the shell's tall Sheet.

import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { saverName } from "@/lib/team";
import { useTeam } from "@/lib/useTeam";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { fetchWardrobeUses, librarySlug, type ExtractedOutfit, type WardrobeItem, type WardrobeUse } from "@/lib/wardrobe";
import { displayNameOf } from "@/lib/wardrobeDescribe";
import { ChoiceMenu, Ic, KindMenu, cls, type LibraryBody, type LibraryData } from "./LibraryBody";
import { HANDOFF_WORDS } from "@/lib/studio/libraryHandoff";
import { LIB_COPY, addToRow, doneActionOf, isCleanPhoto, isLinked, kindWord, labelRowsOf, libraryOpenHref, linkPathWords, offersExtracted, openCharacterOf, characterFolderOf, tagsLine, untitledFileOf, usedInHref, usedInLine, whereCrumbsOf, type LibCharacter } from "./libraryModel";
import { tipAttrs } from "@/components/ui/HoverTips";
import { ModelPhoto, ModelSearchField, NoModelMatch } from "./ModelList";
import { LOCATION_ROWS, MODEL_LIST_WORDS, filterModels, locationRows, showModelSearch, sortModels } from "./modelListModel";
import type { OutfitStatus } from "@/lib/wardrobeAllOutfits";
import { CleanGlyph, CleanSpin } from "./cleanBatch";
import { PICTURE_MENU_WORDS } from "./pictureMenuModel";
import { CLEAN_WORDS, isCleaning, type CleanItem } from "./cleanBatchModel";

/** RD1q: the detail opened from Library › All outfits — the picture's status there and the models that hold it */
export type AllOutfitsContext = { status: OutfitStatus; holders: readonly LibCharacter[] };
/** RD1q: the words of the detail opened from All outfits (the trash is for every model; the model pick) */
export const AO_DETAIL_WORDS = {
  trashAll: "Move to Trash (all models)",
  trashAllTip: "Moves this picture to the Trash for every model that has it, not just one (Media › Trash restores it)",
  pickModel: "Pick the model",
  theModelYouPick: "the model you pick",
} as const;

/** the ↗ on the pair's outfit (the mockup's: 12 px, stroke 1.5) */
const GO_OUT = (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4.5 2.5H9.5V7.5M9.5 2.5L3 9" />
  </svg>
);
/** "11 Nov 2026" — the day a picture was added (the viewer's calendar); "" when the time is not one */
function addedDateOf(iso: string | null | undefined): string {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";
}

/** the open menu: Move to · Add to… (the phone only) · the Tags row's kind chip (Tag as) */
export type DetailMenu = "move" | "add" | "kind" | "who" | null;

export type LibraryDetailOptions = {
  /** the Library's data (useLibraryData — the frame reads it first) */
  lib: LibraryData;
  phone: boolean;
  /** the picture whose detail is open at first (the goldens) */
  open?: string;
  /** the detail's menu open at first (the goldens) */
  menu?: DetailMenu;
  /** a picture's "Used in" to show instead of the read (the golden): item id → its uses */
  uses?: Readonly<Record<string, readonly WardrobeUse[]>>;
  /** RD1d (the Library page): "See extracted outfit" on a picture of hers in Raw › Done — `onSee` opens the Lightbox,
   *  `busy` = the picture whose outfits are being read (the button waits). Absent = no button (her character page). */
  extracted?: { onSee: (it: WardrobeItem) => void; busy: string | null };
  /** RD1j (the Library page): the Studio hand-offs — `extract` (Raw, Done), `use` (Clean), `seeRaw` (a Clean outfit and the
   *  raw found for it → the side by side Lightbox); `template` = the extraction template's name for the hover tip (RD1q: null
   *  = none found, undefined = still looking); `busy` = the picture on its way to the Studio (its buttons wait). `her` null =
   *  no character (RD1q: an All outfits picture no model holds). Absent = no buttons (her character page). */
  studio?: {
    extract: (it: WardrobeItem, her: LibCharacter | null) => void;
    use: (it: WardrobeItem, her: LibCharacter | null) => void;
    seeRaw: (it: WardrobeItem, raw: ExtractedOutfit, her: LibCharacter) => void;
    template: string | null | undefined;
    busy: string | null;
  };
  /** RD2b (the Library page): Clean outfits — a Raw photo's state on the server ("Cleaning…", a failure and Retry) and,
   *  idle, « Clean outfit » (the panel, this one photo; `her` null = each model's Clean). Absent = none. */
  clean?: {
    stateOf: (id: string) => CleanItem | null;
    open: (it: WardrobeItem, her: LibCharacter | null) => void;
    retry: (id: string) => void;
  };
  /** RD5a (the Library page): outside a model's folder, a × on each Location row (this picture out of that model — trashed
   *  link, Undo) and « Move to Trash (all models) » without a confirm (Undo in its toast). Absent = as before. */
  ops?: {
    removeFromOne: (it: WardrobeItem, c: LibCharacter) => void;
    trashOne: (it: WardrobeItem) => void;
  };
};

/** RD1m: the layers over the Library page that own an Esc before the detail (the Lightbox, the Library window) */
const ESC_LAYERS_ABOVE = "[data-lightbox], [data-library-host] > *";
/** RD1q: any other open top layer — a menu (All outfits' Assign to ▾), a dialog (+ New model, a confirm), a popover marked
 *  `data-top-layer` — owns its Esc too. Generic by role, not a list of classes. The detail's own menus (inside its body,
 *  `[data-detail]`) and a frame holding the detail are not "above" it. */
const TOP_LAYERS = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [aria-modal="true"], [data-top-layer], .rs-modal-ov';
/** an open layer over the detail owns the Esc (true) — the panel waits for the next one */
export function layerAboveDetail(doc: Pick<Document, "querySelector" | "querySelectorAll"> = document): boolean {
  if (doc.querySelector(ESC_LAYERS_ABOVE)) return true;
  for (const el of Array.from(doc.querySelectorAll(TOP_LAYERS))) {
    if (el.closest("[data-detail]") || el.querySelector("[data-detail]")) continue; // the detail's own, or its frame
    if (el.closest('[hidden], [aria-hidden="true"], [inert]')) continue; // not shown
    return true;
  }
  return false;
}

export function useLibraryDetail({ lib, phone, open: firstOpen, menu: firstMenu, uses: givenUses, extracted, studio, clean: cleanOps, ops }: LibraryDetailOptions) {
  // ── a picture's detail ──
  const [openId, setOpenId] = useState<string | null>(firstOpen ?? null);
  const [menu, setMenu] = useState<DetailMenu>(firstMenu ?? null);
  const [draft, setDraft] = useState<string | null>(null);
  /** RD4: the picture whose Location lists every model ("Show all N"); another picture → the first four again */
  const [locAll, setLocAll] = useState<string | null>(null);
  /** RD4: « Search models » in the pick among the models holding the picture (past 8) */
  const [whoQ, setWhoQ] = useState("");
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

  // ── the open picture's "Used in" — read each time the open picture changes; null = loading / not read (nothing shown)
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

  // who added a picture — team mode only (the seed's live people; a name not among them → no line)
  const team = useTeam();
  const people = useMemo(() => Object.fromEntries(team.people.map((p) => [p.id, p.name])), [team.people]);

  /** a tile's click (outside Select mode): its detail opens */
  const open = (it: WardrobeItem | null) => {
    if (!it) return;
    setOpenId(it.id);
    setMenu(null);
    setRename(null);
  };
  /** RD5a: the right-click menu's Rename — the detail opens on it with its name field ready */
  const rename = (it: WardrobeItem) => {
    setOpenId(it.id);
    setMenu(null);
    setRename(librarySlug(it));
  };
  /** RD1d: open this picture's detail by its id (the page's `&open=`; it shows once the view holds it) */
  const openById = (id: string) => {
    setOpenId(id);
    setMenu(null);
    setRename(null);
  };
  /** Esc: the detail's menu, its rename, then the detail; nothing open → not taken. RD1m: a layer over the page (a
   *  Lightbox — See extracted outfit, See raw photo, Compare —, the Library window) owns that Esc: not taken, so only the
   *  top layer closes and the panel waits for the next Esc. RD1q: any open menu / dialog / marked popover over the page too
   *  (layerAboveDetail) */
  const onEscape = () => {
    if (layerAboveDetail()) return false;
    const d = detail.current;
    if (d.menu) setMenu(null);
    else if (draftRef.current !== null) setRename(null);
    else if (d.openId) closeDetail();
    else return false;
    return true;
  };

  // ── the detail's body (the panel's and the phone sheet's) ──
  /** `outfits` (RD1i, the Library page): the open Done photo's extracted outfits — undefined while the read runs;
   *  `raws` (RD1j): the open Clean photo's raw(s) it was extracted from — undefined while the read runs */
  const render = (body: LibraryBody, it: WardrobeItem, outfits?: readonly ExtractedOutfit[], raws?: readonly ExtractedOutfit[], ao?: AllOutfitsContext | null): ReactNode => {
    const { busy, charFolder } = body;

    function saveRename(x: WardrobeItem) {
      const d = draftRef.current;
      setRename(null);
      if (d !== null) void body.renameItem(x.id, d);
    }

    async function removeOne(x: WardrobeItem) {
      const gone = await body.removeIds([x.id]);
      if (gone.includes(x.id)) closeDetail();
    }

    const slug = librarySlug(it);
    const title = displayNameOf(it);
    const line = (it.description ?? "").trim();
    const rows = labelRowsOf(it.labels);
    const tags = tagsLine(it.tags);
    // who added it (team mode: a name among the seed's people) · the day ("11 Nov 2026")
    const addedName = saverName(team.mode, it.uploaded_by, people);
    // Add to… on the phone only (the desktop drags a tile onto her rows)
    const linkable = phone && body.choices.length > 0;
    // RD1: in her Raw, Mark as done (→ Raw › Done); in Done, Move back to Raw
    const done = charFolder ? doneActionOf(it, charFolder) : null;
    const doneName = done?.done ? LIB_COPY.markDone : LIB_COPY.backToRaw;
    const doneTip = done?.done ? LIB_COPY.markDoneTip : LIB_COPY.backToRawTip;
    // RD1d: in Raw › Done, the outfit(s) extracted from it, side by side in the Lightbox
    const seeing = extracted && charFolder && offersExtracted(it, charFolder) ? extracted : null;
    const looking = seeing?.busy === it.id;
    /** the kind chip (the Tags row's first word): the three kinds → PATCH folder = the kind's top (the kind follows) */
    const kindChip = (
      <span className="wrap libp-kwrap">
        <button
          type="button"
          className="libp-kind"
          title={LIB_COPY.tagAs}
          aria-label={`${LIB_COPY.tagAs}: ${kindWord(it.kind)}`}
          aria-expanded={menu === "kind"}
          disabled={busy}
          data-kind-chip={it.kind}
          onClick={() => setMenu((m) => (m === "kind" ? null : "kind"))}
        >
          {kindWord(it.kind)}
          {Ic.chev()}
        </button>
        {menu === "kind" && (
          <KindMenu
            current={it.kind}
            className="libp-dmenu"
            onPick={(k) => {
              setMenu(null);
              void body.tagIds([it.id], k);
            }}
            onClose={() => setMenu(null)}
          />
        )}
      </span>
    );
    const ar = it.width && it.height ? `${it.width} / ${it.height}` : undefined;
    const kv = (key: string, label: string, value: ReactNode, extra?: Record<string, string | number>) => (
      <div className="kv" key={key} data-row={key} {...extra}>
        <span className="l">{label}</span>
        <span className="v">{value}</span>
      </div>
    );
    // RD1i: a Done photo (her Raw › Done) — the status badge; with the Library page's read, the raw / outfit pair on top
    const isDone = !!charFolder && !!done && !done.done;
    const crumbs = whereCrumbsOf(it, body.folder, lib.roster);
    const crumbWords = crumbs.map((c) => c.label);
    // RD1s: opened outside a model's folder (Library › All outfits, Pictures) — Location lists every model holding the
    // picture, one crumb path each ("Anna Lush › Clean", "Isa › Raw › Done"); none holds it → "Unassigned". In a model's
    // folder, her one path as before.
    // RD4 (2026-12-07): each path starts with her photo (photo first, then the name), the models by name; past 4, the
    // first 4 and « Show all N » (modelListModel.locationRows)
    const locAllPaths: { c: LibCharacter | null; path: { label: string; folder: string | null }[] }[] = openCharacterOf(body.folder, lib.roster)
      ? [{ c: null, path: crumbs }]
      : (() => {
          const held = sortModels(lib.roster.filter((c) => !!c.id && isLinked(it, c)))
            .map((c) => ({ c, path: whereCrumbsOf(it, characterFolderOf(c.id), lib.roster) }))
            .filter((p) => p.path[0]?.folder != null);
          return held.length ? held : [{ c: null, path: [{ label: LIB_COPY.unassigned, folder: null }] }];
        })();
    const loc = locationRows(locAllPaths, locAll === it.id);
    const first = outfits?.[0] ?? null;
    const more = outfits ? outfits.length - 1 : 0;
    // the pair while the read runs (a placeholder tile, the same size) or once it found one; nothing found → the raw alone
    const pairing = !!seeing && (outfits === undefined || !!first);
    const outfitWho = first ? lib.roster.find((c) => c.id === first.character)?.name : undefined;
    const outfitWhere = first ? [...(outfitWho ? [outfitWho] : []), ...linkPathWords(first.path)].join(" › ") : "";
    const untitled = untitledFileOf(it);
    const added = addedDateOf(it.created_at);
    // team mode only, as TM1 (a name among the seed's people; an individual account has no line)
    const addedLine = addedName ? (added ? `${addedName} · ${added}` : addedName) : null;
    // RD1j: the Studio hand-offs (the Library page only) — her Raw / Done photo → Extract; her Clean photo → Use in Studio
    const hand = studio && charFolder ? { ...studio, her: charFolder } : null;
    const who = charFolder?.name ?? "";
    const extractTip = HANDOFF_WORDS.extractTip(hand?.template ?? null, who);
    const clean = !!hand && !!charFolder && isCleanPhoto(it, charFolder);
    const rawFound = clean ? (raws?.[0] ?? null) : null;
    const cleanPairing = clean && (raws === undefined || !!rawFound);
    const rawWho = rawFound ? lib.roster.find((c) => c.id === rawFound.character)?.name : undefined;
    const rawWhere = rawFound ? [...(rawWho ? [rawWho] : []), ...linkPathWords(rawFound.path)].join(" › ") : "";
    // RD1q: the Studio on its way for this picture → its Studio buttons wait ("Opening…")
    const going = studio?.busy === it.id;
    // RD1q: opened from All outfits (no folder of hers) — the same status actions, from its All outfits status; the
    // character = the one model holding it, a pick among several, none → no character
    const aoHand = !charFolder && ao && studio ? studio : null;
    const aoStatus = aoHand ? ao!.status : null;
    const holders = ao?.holders ?? [];
    const many = holders.length > 1;
    const whoList = showModelSearch(holders.length) ? filterModels(sortModels(holders), whoQ) : sortModels(holders);
    const aoWho = many ? AO_DETAIL_WORDS.theModelYouPick : (holders[0]?.name ?? null);
    const aoExtractTip = HANDOFF_WORDS.extractTip(studio?.template, aoWho);
    const aoUseTip = HANDOFF_WORDS.inStudioTip(aoWho);
    const aoSeeing = aoStatus === "done" && extracted ? extracted : null;
    const aoLooking = aoSeeing?.busy === it.id;
    const aoGo = (useIt: boolean) => {
      if (!aoHand) return;
      if (many) {
        setWhoQ("");
        setMenu((m) => (m === "who" ? null : "who"));
      }
      else (useIt ? aoHand.use : aoHand.extract)(it, holders[0] ?? null);
    };
    const whoMenu = (useIt: boolean) =>
      aoHand && many && menu === "who" ? (
        <>
          <button type="button" className="lib-menu-scrim" aria-label={LIB_COPY.close} onClick={() => setMenu(null)} />
          <div className="lib-menu hl-pop libp-amenu libp-dmenu" role="menu" aria-label={AO_DETAIL_WORDS.pickModel}>
            {/* RD4: by name, « Search models » past 8, the rows scroll under it */}
            {showModelSearch(holders.length) && <ModelSearchField q={whoQ} onQ={setWhoQ} />}
            <div className="ml-rows">
            {whoList.map((c) => (
              <button
                key={c.id}
                type="button"
                role="menuitem"
                className="row"
                title={c.name}
                data-studio-for={c.id}
                onClick={() => {
                  setMenu(null);
                  (useIt ? aoHand.use : aoHand.extract)(it, c);
                }}
              >
                <ModelPhoto c={c} />
                <span className="n">{c.name}</span>
              </button>
            ))}
            {!whoList.length && <NoModelMatch />}
            </div>
          </div>
        </>
      ) : null;
    const aoStudioButton = (useIt: boolean, name: string, tip: string, main: boolean) => (
      <div className="wrap aw">
        <button
          type="button"
          className={cls("lib-act wide", main && "main")}
          style={lift(going)}
          disabled={going}
          aria-busy={going || undefined}
          aria-haspopup={many ? "menu" : undefined}
          aria-expanded={many ? menu === "who" : undefined}
          {...(useIt ? { "data-studio-use": it.id } : { "data-studio-extract": it.id })}
          title={tip}
          {...tipAttrs({ name, say: tip })}
          onClick={() => aoGo(useIt)}
        >
          {going ? HANDOFF_WORDS.opening : name}
          {many && !going && Ic.chev()}
        </button>
        {whoMenu(useIt)}
      </div>
    );
    const hasMain = !!(isDone && seeing) || !!done?.done || clean || !!aoStatus;
    // RD2b: a Raw photo → Clean outfit on the server (the panel), or its state there (cleaning · failed + Retry)
    const cleanState = cleanOps?.stateOf(it.id) ?? null;
    const cleanAct = (her: LibCharacter | null) =>
      !cleanOps ? null : isCleaning(cleanState?.state) ? (
        <div className="libp-cbstate" role="status" data-clean-state={cleanState!.state}>
          <CleanSpin />
          {CLEAN_WORDS.stateCleaning}
        </div>
      ) : cleanState?.state === "failed" ? (
        <>
          <div className="libp-cbstate bad" role="alert" data-clean-state="failed">
            {CLEAN_WORDS.stateFailed(cleanState.error)}
          </div>
          <button
            type="button"
            className="lib-act wide"
            data-clean-retry={it.id}
            title={CLEAN_WORDS.retryTip(cleanState.error)}
            {...tipAttrs({ name: CLEAN_WORDS.retry, say: CLEAN_WORDS.retryTip(cleanState.error) })}
            onClick={() => cleanOps.retry(it.id)}
          >
            <CleanGlyph size={14} />
            {CLEAN_WORDS.retry}
          </button>
        </>
      ) : (
        <button
          type="button"
          className="lib-act wide libp-cbact"
          data-clean-one={it.id}
          title={CLEAN_WORDS.cleanOneTip}
          {...tipAttrs({ name: CLEAN_WORDS.cleanOne, say: CLEAN_WORDS.cleanOneTip })}
          onClick={() => cleanOps.open(it, her)}
        >
          <CleanGlyph size={14} />
          {CLEAN_WORDS.cleanOne}
        </button>
      );
    const lift = (off: boolean) => ({ opacity: off ? 0.35 : 1 });
    return (
      <div className={cls("libp-dbody", phone && "ph")} data-detail={it.id}>
        {pairing && seeing ? (
          <>
            <div className="libp-pair" data-pair={outfits === undefined ? "loading" : outfits.length}>
              <div className="tile">
                <button
                  type="button"
                  className="hit"
                  disabled={looking}
                  data-pair-raw=""
                  title={LIB_COPY.pairRawTip}
                  {...tipAttrs({ name: LIB_COPY.pairRaw, say: LIB_COPY.pairRawTip })}
                  onClick={() => seeing.onSee(it)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={thumbUrl(it.url, 400)} alt={slug} decoding="async" draggable={false} onError={thumbFallback} />
                  <span className="lb">{LIB_COPY.pairRaw}</span>
                </button>
              </div>
              {first ? (
                <div className="tile">
                  <button
                    type="button"
                    className="hit"
                    disabled={looking}
                    data-pair-outfit={first.id}
                    title={more > 0 ? LIB_COPY.pairMoreTip(more) : LIB_COPY.pairOutfitTip}
                    {...tipAttrs({ name: LIB_COPY.pairOutfit, say: more > 0 ? LIB_COPY.pairMoreTip(more) : LIB_COPY.pairOutfitTip })}
                    onClick={() => seeing.onSee(it)}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={thumbUrl(first.url, 400)} alt={LIB_COPY.pairOutfit} decoding="async" draggable={false} onError={thumbFallback} />
                    <span className="lb">{LIB_COPY.pairOutfit}</span>
                    {more > 0 && (
                      <span className="more" data-more={more}>
                        {LIB_COPY.pairMore(more)}
                      </span>
                    )}
                  </button>
                  <Link
                    className="go"
                    href={libraryOpenHref(first.character, first.path, first.id)}
                    scroll={false}
                    data-open-in-library={first.id}
                    title={LIB_COPY.openInLibraryTip}
                    aria-label={LIB_COPY.openInLibrary}
                    {...tipAttrs({ name: LIB_COPY.openInLibrary, say: LIB_COPY.openInLibraryTip })}
                  >
                    {GO_OUT}
                  </Link>
                </div>
              ) : (
                <div className="tile wait" aria-busy="true" data-pair-wait="">
                  <span className="lb">{LIB_COPY.pairOutfit}</span>
                </div>
              )}
            </div>
            <div className="libp-under">
              <span title={crumbWords.join(" › ")}>{crumbWords.join(" › ")}</span>
              <span title={outfitWhere || undefined}>{first ? outfitWhere : LIB_COPY.pairLooking}</span>
            </div>
          </>
        ) : cleanPairing && hand ? (
          // RD1j: the RD1i pair in reverse — this outfit first, then the raw it was extracted from (a placeholder while read)
          <>
            <div className="libp-pair" data-pair={raws === undefined ? "loading" : raws.length} data-pair-clean="">
              <div className="tile">
                <button
                  type="button"
                  className="hit"
                  disabled={!rawFound}
                  data-pair-outfit={it.id}
                  title={LIB_COPY.cleanOutfitTip}
                  {...tipAttrs({ name: LIB_COPY.pairOutfit, say: LIB_COPY.cleanOutfitTip })}
                  onClick={() => rawFound && hand.seeRaw(it, rawFound, hand.her)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={thumbUrl(it.url, 400)} alt={slug} decoding="async" draggable={false} onError={thumbFallback} />
                  <span className="lb">{LIB_COPY.pairOutfit}</span>
                </button>
              </div>
              {rawFound ? (
                <div className="tile">
                  <button
                    type="button"
                    className="hit"
                    data-pair-raw={rawFound.id}
                    title={LIB_COPY.cleanRawTip}
                    {...tipAttrs({ name: LIB_COPY.pairRaw, say: LIB_COPY.cleanRawTip })}
                    onClick={() => hand.seeRaw(it, rawFound, hand.her)}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={thumbUrl(rawFound.url, 400)} alt={LIB_COPY.pairRaw} decoding="async" draggable={false} onError={thumbFallback} />
                    <span className="lb">{LIB_COPY.pairRaw}</span>
                  </button>
                  <Link
                    className="go"
                    href={libraryOpenHref(rawFound.character, rawFound.path, rawFound.id)}
                    scroll={false}
                    data-open-in-library={rawFound.id}
                    title={LIB_COPY.openRawInLibraryTip}
                    aria-label={LIB_COPY.openInLibrary}
                    {...tipAttrs({ name: LIB_COPY.openInLibrary, say: LIB_COPY.openRawInLibraryTip })}
                  >
                    {GO_OUT}
                  </Link>
                </div>
              ) : (
                <div className="tile wait" aria-busy="true" data-pair-wait="">
                  <span className="lb">{LIB_COPY.pairRaw}</span>
                </div>
              )}
            </div>
            <div className="libp-under">
              <span title={crumbWords.join(" › ")}>{crumbWords.join(" › ")}</span>
              <span title={rawWhere || undefined}>{rawFound ? rawWhere : LIB_COPY.pairLookingRaw}</span>
            </div>
          </>
        ) : (
          <div className="pic" style={ar ? { aspectRatio: ar } : undefined}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbUrl(it.url, 400)} alt={slug} decoding="async" draggable={false} onError={thumbFallback} />
          </div>
        )}
        {isDone && (
          <div className="libp-status" data-status="done">
            <span className="badge" title={LIB_COPY.doneBadgeTip} {...tipAttrs({ name: LIB_COPY.doneFolder, say: LIB_COPY.doneBadgeTip })}>
              {Ic.tick()}
              {LIB_COPY.doneFolder}
            </span>
            <span>{LIB_COPY.outfitExtracted}</span>
          </div>
        )}
        <section className="libp-sec" data-sec="location">
          <h3>{LIB_COPY.location}</h3>
          {loc.rows.map(({ c: who, path }, pi) => (
          <div className="libp-crumbs" aria-label={LIB_COPY.where} key={pi} data-loc-path={pi}>
            {who && <ModelPhoto c={who} size={18} />}
            {path.map((c, i) => {
              const cur = i === path.length - 1;
              const say = LIB_COPY.crumbTip(path.slice(0, i + 1).map((x) => x.label).join(" › "));
              return (
                <Fragment key={`${i}:${c.label}`}>
                  {i > 0 && <span className="sep">›</span>}
                  {/* her character page: a crumb outside her Clean opens her Clean's All (CharacterFolder's nav) */}
                  <button
                    type="button"
                    className={cls("crumb", cur && "cur")}
                    data-crumb={c.folder ?? ""}
                    title={say}
                    {...tipAttrs({ name: c.label, say })}
                    onClick={() => body.openFolder(c.folder)}
                  >
                    {c.label}
                  </button>
                </Fragment>
              );
            })}
            {/* RD5a: outside her folder, a × takes the picture out of this model (the link to the Trash, Undo) */}
            {who && ops && !charFolder && (
              <button
                type="button"
                className="libp-locx"
                disabled={busy}
                aria-label={PICTURE_MENU_WORDS.locRemove(who.name)}
                data-loc-remove={who.id}
                {...tipAttrs({ name: PICTURE_MENU_WORDS.locRemove(who.name), say: PICTURE_MENU_WORDS.locRemoveTip(who.name) })}
                onClick={() => ops.removeFromOne(it, who)}
              >
                ×
              </button>
            )}
          </div>
          ))}
          {(loc.hidden > 0 || (locAll === it.id && locAllPaths.length > LOCATION_ROWS)) && (
            <button
              type="button"
              className="libp-locall"
              aria-expanded={loc.hidden === 0}
              data-loc-all={locAllPaths.length}
              title={loc.hidden ? MODEL_LIST_WORDS.showAllTip(locAllPaths.length) : MODEL_LIST_WORDS.showFewerTip}
              {...tipAttrs(loc.hidden ? { name: MODEL_LIST_WORDS.showAll(locAllPaths.length), say: MODEL_LIST_WORDS.showAllTip(locAllPaths.length) } : { name: MODEL_LIST_WORDS.showFewer, say: MODEL_LIST_WORDS.showFewerTip })}
              onClick={() => setLocAll(loc.hidden ? it.id : null)}
            >
              {loc.hidden ? MODEL_LIST_WORDS.showAll(locAllPaths.length) : MODEL_LIST_WORDS.showFewer}
            </button>
          )}
        </section>
        <section className="libp-sec" data-sec="details">
          <h3>{LIB_COPY.details}</h3>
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
                <>
                  <span className="grow" data-untitled={untitled ? "" : undefined}>
                    {untitled ? <span className="faint">{`${LIB_COPY.untitled} · ${untitled}`}</span> : slug}
                  </span>
                  <button
                    type="button"
                    className="lib-act sm bare"
                    style={lift(busy)}
                    disabled={busy}
                    data-rename=""
                    title={LIB_COPY.renameTip}
                    {...tipAttrs({ name: LIB_COPY.rename, say: LIB_COPY.renameTip })}
                    onClick={() => setRename(slug)}
                  >
                    {LIB_COPY.rename}
                  </button>
                </>
              ),
            )}
            {line && line !== title && kv("description", LIB_COPY.description, line)}
            {addedLine && kv("added", LIB_COPY.added, addedLine)}
            {kv(
              "tags",
              LIB_COPY.tags,
              <>
                {kindChip}
                {tags && <span className="tw">{tags}</span>}
              </>,
            )}
            {openUses &&
              kv(
                "uses",
                LIB_COPY.usedIn,
                openUses.length ? (
                  <span className="libp-uses">
                    {openUses.map((u) => (
                      <Link key={u.runId} href={usedInHref(u.runId)} data-run={u.runId} data-status={u.status || undefined}>
                        {usedInLine(u)}
                      </Link>
                    ))}
                  </span>
                ) : (
                  <span className="faint">{LIB_COPY.notUsed}</span>
                ),
                { "data-uses": openUses.length },
              )}
            {rows.length ? rows.map((r) => kv(r.key, r.label, r.value)) : kv("labels", LIB_COPY.labels, <span className="faint">{LIB_COPY.labelsNone}</span>)}
          </div>
          {rows.length > 0 && <p className="note">{LIB_COPY.labelsNote}</p>}
        </section>
        <div className="acts libp-acts">
          {isDone && seeing && (
            <button
              type="button"
              className="lib-act main wide"
              style={lift(looking)}
              disabled={looking}
              data-see-extracted={it.id}
              title={LIB_COPY.seeExtractedTip}
              {...tipAttrs({ name: LIB_COPY.seeExtracted, say: LIB_COPY.seeExtractedTip })}
              onClick={() => seeing.onSee(it)}
            >
              {looking ? LIB_COPY.seeExtractedBusy : LIB_COPY.seeExtracted}
            </button>
          )}
          {charFolder && done?.done && hand && (
            // RD1j: a Raw photo → the Studio, ready to extract its outfit (the main action; Mark as done follows)
            <button
              type="button"
              className="lib-act main wide"
              style={lift(going)}
              disabled={going}
              aria-busy={going || undefined}
              data-studio-extract={it.id}
              title={extractTip}
              {...tipAttrs({ name: HANDOFF_WORDS.extract, say: extractTip })}
              onClick={() => hand.extract(it, hand.her)}
            >
              {going ? HANDOFF_WORDS.opening : HANDOFF_WORDS.extract}
            </button>
          )}
          {charFolder && done?.done && hand && cleanAct(charFolder)}
          {charFolder && done && (
            <div className={cls("row", !done.done && hand && "two")}>
              <button
                type="button"
                className={cls("lib-act wide", done.done && !hand && "main")}
                style={lift(busy)}
                disabled={busy}
                data-raw-done={done.done ? "mark" : "back"}
                title={doneTip}
                {...tipAttrs({ name: doneName, say: doneTip })}
                onClick={() => void body.moveDone([it.id], charFolder, done.to)}
              >
                {doneName}
              </button>
              {!done.done && hand && (
                // RD1j: a Done photo → the Studio again, the same hand-off as a Raw photo's
                <button
                  type="button"
                  className="lib-act wide"
                  style={lift(going)}
                  disabled={going}
                  aria-busy={going || undefined}
                  data-studio-extract={it.id}
                  title={extractTip}
                  {...tipAttrs({ name: HANDOFF_WORDS.extractAgain, say: extractTip })}
                  onClick={() => hand.extract(it, hand.her)}
                >
                  {going ? HANDOFF_WORDS.opening : HANDOFF_WORDS.extractAgain}
                </button>
              )}
            </div>
          )}
          {clean && hand && (
            // RD1j: a Clean photo → the Studio with this outfit in the bar, her picked (no template)
            <button
              type="button"
              className="lib-act main wide"
              style={lift(going)}
              disabled={going}
              aria-busy={going || undefined}
              data-studio-use={it.id}
              title={HANDOFF_WORDS.inStudioTip(who)}
              {...tipAttrs({ name: HANDOFF_WORDS.useInStudio, say: HANDOFF_WORDS.inStudioTip(who) })}
              onClick={() => hand.use(it, hand.her)}
            >
              {going ? HANDOFF_WORDS.opening : HANDOFF_WORDS.useInStudio}
            </button>
          )}
          {/* RD1q: opened from All outfits — the same status actions (Raw → Extract; Clean → Use in Studio; Done → See
              extracted outfit, Extract again), for the model holding it (several → a pick on the button; none → no one) */}
          {aoStatus === "raw" && aoStudioButton(false, HANDOFF_WORDS.extract, aoExtractTip, true)}
          {aoStatus === "raw" && cleanAct(holders.length === 1 ? holders[0] : null)}
          {aoStatus === "clean" && aoStudioButton(true, HANDOFF_WORDS.useInStudio, aoUseTip, true)}
          {aoStatus === "done" && aoSeeing && (
            <button
              type="button"
              className="lib-act main wide"
              style={lift(aoLooking)}
              disabled={aoLooking}
              aria-busy={aoLooking || undefined}
              data-see-extracted={it.id}
              title={LIB_COPY.seeExtractedTip}
              {...tipAttrs({ name: LIB_COPY.seeExtracted, say: LIB_COPY.seeExtractedTip })}
              onClick={() => aoSeeing.onSee(it)}
            >
              {aoLooking ? LIB_COPY.seeExtractedBusy : LIB_COPY.seeExtracted}
            </button>
          )}
          {aoStatus === "done" && aoStudioButton(false, HANDOFF_WORDS.extractAgain, aoExtractTip, !aoSeeing)}
          {rawFound && hand && (
            <button
              type="button"
              className="lib-act wide"
              data-see-raw={rawFound.id}
              title={HANDOFF_WORDS.seeRawTip}
              {...tipAttrs({ name: HANDOFF_WORDS.seeRaw, say: HANDOFF_WORDS.seeRawTip })}
              onClick={() => hand.seeRaw(it, rawFound, hand.her)}
            >
              {HANDOFF_WORDS.seeRaw}
            </button>
          )}
          {hasMain && <div className="hr" />}
          <div className="row">
            {linkable && (
              // the wide folder menu anchors at the row (`aw`), not at the button — it stays inside the panel
              <div className="wrap aw">
                <button
                  type="button"
                  className="lib-act sm move"
                  style={lift(busy)}
                  disabled={busy}
                  aria-expanded={menu === "add"}
                  data-add-to=""
                  title={LIB_COPY.addToTip}
                  {...tipAttrs({ name: LIB_COPY.addTo, say: LIB_COPY.addToTip })}
                  onClick={() => setMenu((m) => (m === "add" ? null : "add"))}
                >
                  {LIB_COPY.addTo}
                  {Ic.chev()}
                </button>
                {menu === "add" && (
                  <ChoiceMenu
                    label={LIB_COPY.addTo}
                    choices={body.choices}
                    short={!!body.scope}
                    rowOf={(ch) => {
                      const c = lib.roster.find((x) => x.id === ch.character);
                      return c ? addToRow([it], c, ch.path) : { on: false, link: true };
                    }}
                    onPick={(ch) => {
                      setMenu(null);
                      body.chooseFolder([it.id], ch);
                    }}
                    onClose={() => setMenu(null)}
                    className="libp-dmenu"
                  />
                )}
              </div>
            )}
            {charFolder && (
              // in her folder, Move to lists HER folders (her character page: her Clean ones); Pictures has none (the kind chip)
              <div className="wrap aw">
                <button
                  type="button"
                  className="lib-act sm move"
                  style={lift(busy)}
                  disabled={busy}
                  aria-expanded={menu === "move"}
                  data-move-to=""
                  title={LIB_COPY.moveToTip(charFolder.name)}
                  {...tipAttrs({ name: LIB_COPY.moveTo, say: LIB_COPY.moveToTip(charFolder.name) })}
                  onClick={() => setMenu((m) => (m === "move" ? null : "move"))}
                >
                  {LIB_COPY.moveTo}
                  {Ic.chev()}
                </button>
                {menu === "move" && (
                  <ChoiceMenu
                    label={LIB_COPY.moveTo}
                    choices={body.herChoices}
                    short
                    rowOf={(ch) => addToRow([it], charFolder, ch.path)}
                    onPick={(ch) => {
                      setMenu(null);
                      if (!addToRow([it], charFolder, ch.path).on) void body.linkIds([it.id], charFolder, true, ch.path);
                    }}
                    onClose={() => setMenu(null)}
                    className="libp-dmenu"
                  />
                )}
              </div>
            )}
            <a
              className="lib-act sm"
              href={it.url}
              target="_blank"
              rel="noopener noreferrer"
              title={LIB_COPY.openOriginalTip}
              {...tipAttrs({ name: LIB_COPY.openOriginal, say: LIB_COPY.openOriginalTip })}
            >
              {LIB_COPY.openOriginal}
            </a>
          </div>
          <div className="row">
            {charFolder ? (
              // in her folder a link is removed, never the picture (every picture there is linked — her folders are her links)
              <button
                type="button"
                className="lib-act sm danger"
                style={lift(busy || !isLinked(it, charFolder))}
                disabled={busy || !isLinked(it, charFolder)}
                data-unlink=""
                // nothing to unlink (her ★ default without a link) → off, no tip
                title={isLinked(it, charFolder) ? LIB_COPY.removeFromTip(charFolder.name) : undefined}
                {...(isLinked(it, charFolder) ? tipAttrs({ name: LIB_COPY.removeFrom(charFolder.name), say: LIB_COPY.removeFromTip(charFolder.name) }) : {})}
                onClick={() => void body.linkIds([it.id], charFolder, false)}
              >
                {LIB_COPY.removeFrom(charFolder.name)}
              </button>
            ) : ao ? (
              // RD1q: from All outfits the picture is every model's — the trash says so (the site's confirm still asks)
              <button
                type="button"
                className="lib-act sm danger"
                style={lift(busy)}
                disabled={busy}
                data-remove="all-models"
                title={AO_DETAIL_WORDS.trashAllTip}
                {...tipAttrs({ name: AO_DETAIL_WORDS.trashAll, say: AO_DETAIL_WORDS.trashAllTip })}
                // RD5a: no confirm on the page (Undo in its toast, Media › Trash restores it)
                onClick={() => (ops ? ops.trashOne(it) : void removeOne(it))}
              >
                {AO_DETAIL_WORDS.trashAll}
              </button>
            ) : (
              <button
                type="button"
                className="lib-act sm danger"
                style={lift(busy)}
                disabled={busy}
                data-remove=""
                title={LIB_COPY.removeTip}
                {...tipAttrs({ name: LIB_COPY.remove, say: LIB_COPY.removeTip })}
                onClick={() => void removeOne(it)}
              >
                {LIB_COPY.remove}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return { openId, close: closeDetail, open, openById, rename, onEscape, render };
}

export type LibraryDetail = ReturnType<typeof useLibraryDetail>;

/** The desktop detail's frame: the 46 px head (the picture's name · ×) over the detail's body. `className` = the frame's —
 *  the page's `libp-detail` (fixed, the right 360), the Character page's section's `chl-detail`. */
export function DetailPanel({ className, it, onClose, children }: { className: string; it: WardrobeItem; onClose: () => void; children: ReactNode }) {
  const file = untitledFileOf(it);
  return (
    <aside className={className} aria-label={LIB_COPY.picture}>
      <div className="hd">
        <span className="t" title={file ? `${LIB_COPY.untitled} · ${file}` : displayNameOf(it)}>
          {file ? (
            <>
              {LIB_COPY.untitled}
              <span className="libp-hfile">{file}</span>
            </>
          ) : (
            displayNameOf(it)
          )}
        </span>
        <button type="button" className="lib-x" title={LIB_COPY.closeTip} aria-label={LIB_COPY.close} onClick={onClose}>
          {Ic.close()}
        </button>
      </div>
      {children}
    </aside>
  );
}
