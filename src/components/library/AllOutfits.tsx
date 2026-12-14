"use client";

// RD1k (2026-12-06, Adam) — Library › All outfits: every model's outfits merged, as Clean · Raw · Done (the rules:
// src/lib/wardrobeAllOutfits.ts; docs/LIBRARY.md "All outfits").
//   · one card per file, the small photos of the models that have it before their names (house rule), "Unassigned" else;
//   · the filters: the models (several at once) and Unassigned;
//   · a click opens the usual detail; the box (desktop: on hover; the phone: always) selects; with a selection the card
//     toggles; "Assign to ▾" (the set bar's, or the phone's bottom bar) lists the models — photo + name, the site's menu
//     on the popup glass (no native <select>, no native dialog) —, her Clean folders as a sub-list when the selection holds
//     a Clean picture and she has some, and "+ New model" last (the Characters page's own New character dialog, then the
//     assign goes on with her);
//   · the toast says what moved, with Undo (each link back where it was; a link the assign made removed).
// RD1o (2026-12-06, Adam): Assign to SEVERAL models at once — the menu is a multi-pick (each model row a check; one that
//   already holds every selected picture shows checked and disabled, "Already has all of them"; one that holds some, "has 2
//   of 5"; her Clean folder "›" per model, her "clean" when none is chosen; "+ New model" checks the new one), then
//   "Assign to N models": ONE plan (assignPlanOf with every target — a picture she already holds stays where it is), one
//   toast ("Assigned 5 outfits to Isa and Elena · 2 already there"), one Undo for every link it changed.
//   In Select mode a MOUSE drag across the cards paints the selection (useHold.ts useAreaPaint — the Feed / Trending /
//   Library grids' usePaint, wired once on the grid): from a selected card it unselects. Touch never paints (a drag
//   scrolls); a click still toggles; the detail stays the click's outside the mode.
// RD1p (2026-12-06, the audit): the Assign is PLANNED ON THE SERVER (assignOutfits → POST /api/wardrobe/assign: the links
//   and pairs as they stand, not this page's cached copy); its Undo is compare-and-set (undoAssignedOutfits: a link
//   changed since is left as it is, the toast says how many); the page reads the Library and the pairs again after both.
//   A model filter or the Unassigned toggle drops the selected pictures it hides (the selection = what is on screen).
//   The multi-pick menu's unticked rows show an empty check box (several can be ticked).
// RD2b (2026-12-07, Adam): the Raw tab's set bar (and the phone's bottom bar) carries « Clean outfits (N) » — the selected
//   Raw photos not being cleaned already, ≤ 100 — which opens the Clean panel (CleanPanel.tsx; the page's one
//   useCleanBatches); a card shows "Cleaning…" or "Failed · Retry" (cleanBatch.tsx CleanBadge).
// RD4 (2026-12-07, Adam: « once there are many models it is unreadable »): a card's footer is a ModelStack (3 photos
//   then « +N », the names that fit then « +N », the whole list on hover / focus / tap); the model filter chips stay on
//   ONE line — what does not fit goes into a « +N ▾ » menu with check boxes (the selected ones always chips); Assign to ▾
//   scrolls with its footer pinned, « Search models » past 8, the checked ones first (the order taken when it opens).
// RD1r (2026-12-06, Adam): the click answers at once — a sticky keyed toast ("Assigning 5 outfits to Isa and Elena…",
//   "Undoing…") stands while the server works, the pictures concerned dimmed (busy); the answer's toast takes its place
//   under the same key (its Undo kept for the site's Undo window, UNDO_MS), or an error toast.
// RD5a (2026-12-07, Adam: « right-clicking an outfit does nothing … I cannot remove outfits from some models' wardrobe »):
//   a right-click on a card (every tab; never on a phone) opens the Library's picture menu (PictureMenu.tsx — Finder's
//   rule: a card of the selection → the whole selection; another card → that card, and it becomes the selection when one
//   exists); the set bar (and the phone's bottom bar) carries « Remove from ▾ » (the models holding the selected pictures,
//   multi-pick; they stay in the Library) and « Delete » (the Trash for every model; > 10 pictures → a second click).
// FL2 (2026-12-14, Adam): the page's Filters button here too — Added by and Added (`filters`; the models keep their own
//   chips). The tabs' counts follow it; a picture it hides leaves the selection, as with the model chips.
// Speed: the pictures and their links are the page's one Library read (useLibraryData); the raw ↔ outfit pairs are ONE
// batch read for the account (fetchOutfitPairs — the client cache, 5 min; dropped and read again after an assign, and by
// every wardrobe write). RD1l: no bound (the server's per-account index, wardrobeExtractedFrom.ts buildOutfitIndex); the
// read also names the pictures that lost their last model link (`unlinked`) — the view shows only the linked ones, the
// unassigned Studio copies and those (wardrobeAllOutfits.ts isOutfitItem).

import { layerAboveDetail } from "./escLayers";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useAreaPaint } from "@/lib/ui/useHold";
import { UNDO_MS, toast } from "@/components/ui/feedback";
import { tipAttrs } from "@/components/ui/HoverTips";
import { PhoneSelBarFrame } from "@/components/trending/TrendingSelect";
import { NewCharacterDialog } from "@/components/characters/Characters";
import { invalidate, subscribe } from "@/lib/clientCache";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { savedOnDate, saverName, saverRowOf } from "@/lib/team";
import { useTeam } from "@/lib/useTeam";
import { ModelPhoto, ModelSearchField, ModelStack, NoModelMatch, escClearsField, useMenuModels } from "./ModelList";
import { MODEL_LIST_WORDS, chipsOverflow } from "./modelListModel";
import { OUTFIT_PAIRS_KEY, assignOutfits, fetchOutfitPairs, folderLeaf, librarySlug, undoAssignedOutfits, type AssignedChange, type WardrobeItem } from "@/lib/wardrobe";
import {
  NO_FILTER,
  OUTFIT_TABS,
  allOutfitsOf,
  heldCountsOf,
  pairIndexOf,
  tabCountsOf,
  tabEntriesOf,
  type OutfitFilter,
  type OutfitPair,
  type OutfitStatus,
} from "@/lib/wardrobeAllOutfits";
import { Ic, SkeletonCells, SkeletonCount, cls, errText, type LibraryBody, type LibraryData } from "./LibraryBody";
import { NothingMatches } from "@/components/ui/filters/Filters";
import { CleanBadge, CleanButton } from "./cleanBatch";
import { cleanButtonOf, cleanEligibleOf } from "./cleanBatchModel";
import type { CleanBatches } from "./CleanPanel";
import { DeleteButton, RemoveFromButton, type MenuHost, type MenuRequest, type PictureOps } from "./PictureMenu";
import { menuTargets, type MenuPic } from "./pictureMenuModel";
import { menuPointOf } from "./pairViewModel";
import { LIB_COPY, herFolders, type LibCharacter } from "./libraryModel";
import { useOutfitTags } from "./useOutfitTags";

/** a model's small round photo (her initial when she has none) — RD4: lives in ModelList.tsx, kept exported here */
export { ModelPhoto } from "./ModelList";

/** RD1p: the Undo's toast when some links changed since the assign (left as they are) */
const UNDO_SKIPPED = (n: number) => `${n === 1 ? "1 link" : `${n} links`} changed since — left as ${n === 1 ? "it is" : "they are"}`;

/** RD1r: each assign's toast key ("Assigning…" → its result → "Undoing…" → the Undo's result, one toast) */
let aoSeq = 0;
const aoKey = () => `ao-assign-${++aoSeq}`;

/** the card under the pointer (its data-id) — the paint's finder (RD1o) */
const cardIdOf = (el: Element): string | null => el.closest(".libp-aocard[data-id]")?.getAttribute("data-id") ?? null;

export type AllOutfitsOptions = {
  lib: LibraryData;
  phone: boolean;
  /** the view is open (the pairs are read only then) */
  active: boolean;
  /** the picture whose detail is open (its card ringed) */
  openId: string | null;
  onOpen: (it: WardrobeItem) => void;
  /** RD2b: the page's Clean outfits (the badges, the Raw tab's button) — absent = none */
  clean?: CleanBatches;
  /** RD5a: the page's remove / delete operations (the bar's « Remove from ▾ » and « Delete ») — absent = none */
  ops?: PictureOps;
  /** RD5a: a card's right-click → the page's picture menu — absent = the browser's own menu */
  onMenu?: (r: MenuRequest) => boolean;
  /** FL2: the page's filters (LibraryBody `filters`) — absent = none */
  filters?: LibraryBody["filters"];
  /** …and their button on the phone, at the end of the tabs' line (the desktop's is in the page's header) */
  phoneFilters?: ReactNode;
};

export function useAllOutfits({ lib, phone, active, openId, onOpen, clean, ops, onMenu, filters: outer, phoneFilters }: AllOutfitsOptions) {
  const items = useMemo(() => lib.data?.items ?? [], [lib.data]);
  const rows = useMemo(() => lib.data?.folders ?? [], [lib.data]);
  const roster = useMemo(() => lib.roster.filter((c) => !!c.id), [lib.roster]);
  // AB1 (2026-12-07, Adam: « la librairie ne doit pas y échapper »): who added each picture — LibraryBody's tag on the
  // card, team mode only (the seed's live people; a name not among them, or no uploaded_by → none)
  const team = useTeam();
  const people = useMemo(() => Object.fromEntries(team.people.map((p) => [p.id, p.name])), [team.people]);
  const [pairs, setPairs] = useState<{ v: OutfitPair[]; unlinked: ReadonlySet<string>; failed: boolean } | null>(null);
  const [pairsTick, setPairsTick] = useState(0);
  const [tab, setTab] = useState<OutfitStatus>("clean");
  const [filter, setFilter] = useState<OutfitFilter>(NO_FILTER);
  const [sel, setSel] = useState<ReadonlySet<string>>(new Set());
  const [menu, setMenu] = useState(false);
  const [unfold, setUnfold] = useState<string | null>(null);
  /** RD1o: the models checked in Assign to ▾ → each one's Clean folder for the Clean pictures */
  const [picks, setPicks] = useState<ReadonlyMap<string, string>>(new Map());
  const [creating, setCreating] = useState(false);
  /** RD4: the « +N ▾ » filter menu — the models it lists, taken when it opens (null = closed) */
  const [moreIds, setMoreIds] = useState<readonly string[] | null>(null);
  /** RD4: the filter chips' widths (the hidden measuring row) and the room on their line */
  const [chipFit, setChipFit] = useState<{ widths: number[]; budget: number; gap: number; moreW: number } | null>(null);
  const filtRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  /** RD1r: the pictures an assign or its Undo is writing (their cards dimmed until the answer) */
  const [working, setWorking] = useState<ReadonlySet<string>>(new Set());

  // the pairs: one batch read while the view is open (cached; read again after an assign)
  useEffect(() => {
    if (!active) return;
    let live = true;
    fetchOutfitPairs()
      .then((r) => live && setPairs({ v: r.pairs, unlinked: new Set(r.unlinked.map((x) => x.toLowerCase())), failed: false }))
      .catch(() => live && setPairs((p) => ({ v: p?.v ?? [], unlinked: p?.unlinked ?? new Set(), failed: true })));
    return () => {
      live = false;
    };
    // RD1l: read again (the client cache answers unless a wardrobe write dropped it) when the Library's pictures change —
    // an unlink elsewhere names a newly unlinked picture
  }, [active, pairsTick, items]);
  // LIB-6: pairs read again behind the view (the cache answered an older copy at once) are shown when they land
  useEffect(() => (active ? subscribe(OUTFIT_PAIRS_KEY, () => setPairsTick((t) => t + 1)) : undefined), [active]);
  const idx = useMemo(() => pairIndexOf(pairs?.v ?? []), [pairs]);
  const unlinked = pairs?.unlinked;
  const entries = useMemo(() => allOutfitsOf(items, idx, unlinked), [items, idx, unlinked]);
  const outerPasses = outer?.on ? outer.passes : null;
  const kept = useMemo(() => (outerPasses ? entries.filter((e) => outerPasses(e.item)) : entries), [entries, outerPasses]);
  const counts = useMemo(() => tabCountsOf(kept, filter), [kept, filter]);
  const shown = useMemo(() => tabEntriesOf(kept, tab, filter), [kept, tab, filter]);
  // FL2: RD1p's rule for the Filters button (React's "adjust state when a prop changes")
  const [outerKey, setOuterKey] = useState(outer?.key ?? "");
  if ((outer?.key ?? "") !== outerKey) {
    setOuterKey(outer?.key ?? "");
    const on = new Set(shown.map((e) => e.item.id));
    if ([...sel].some((id) => !on.has(id))) setSel(new Set([...sel].filter((id) => on.has(id))));
  }
  // OT1: « Write tags (N) » — the Clean outfits (every model's, the filter aside) without search tags
  const cleanItems = useMemo(() => entries.filter((e) => e.status === "clean").map((e) => e.item), [entries]);
  const tags = useOutfitTags(cleanItems, () => void lib.refresh(true));
  // RD1n: the pictures, the pairs (a picture's tab) or the models (a card's names) not read yet → skeletons, never a "0"
  const loading = !lib.data || !lib.rosterReady || (active && !pairs);
  const selecting = sel.size > 0;
  const selEntries = entries.filter((e) => sel.has(e.item.id));
  const selHasClean = selEntries.some((e) => e.status === "clean");
  // RD1o: how many of the selected pictures each model already holds (any folder) — only while the menu is open
  const held = useMemo(() => (menu ? heldCountsOf([...sel], items) : new Map<string, number>()), [menu, sel, items]);
  const heldBy = (c: LibCharacter) => held.get(c.id.toLowerCase()) ?? 0;
  const hasAll = (c: LibCharacter) => selEntries.length > 0 && heldBy(c) >= selEntries.length;

  // RD1o: in Select mode a mouse drag across the cards paints the selection (the grids' usePaint, wired on the grid)
  const paint = useAreaPaint({
    on: active && selecting && !loading,
    keyOf: cardIdOf,
    isPicked: (id) => sel.has(id),
    apply: (id, value) =>
      setSel((s) => {
        if (s.has(id) === value) return s;
        const n = new Set(s);
        if (value) n.add(id);
        else n.delete(id);
        return n;
      }),
  });

  // Esc: the menu, then the selection (the page's own Esc — the detail — runs first in capture)
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || escClearsField(e) || document.querySelector(".ch-dlg-ov, .rs-modal-ov")) return;
      if (menu) setMenu(false);
      else if (moreIds) setMoreIds(null);
      else if (sel.size && !layerAboveDetail()) setSel(new Set()); // LIB-8: an open menu (« Remove from ▾ ») owns its Esc
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, menu, moreIds, sel]);

  // RD4: the filter chips on one line — each chip measured in a hidden copy of the row, the room read on every resize
  const rosterKey = roster.map((c) => `${c.id}:${c.name}`).join("\n");
  useEffect(() => {
    const row = filtRef.current;
    const m = measureRef.current;
    if (!active || !row || !m || typeof ResizeObserver !== "function") return;
    const again = () => {
      const kids = Array.from(m.children) as HTMLElement[];
      const all = kids.find((k) => k.dataset.measure === "all");
      const un = kids.find((k) => k.dataset.measure === "unassigned");
      const more = kids.find((k) => k.dataset.measure === "more");
      const widths = kids.filter((k) => k.dataset.measure === "model").map((k) => k.offsetWidth);
      const gap = parseFloat(getComputedStyle(row).columnGap) || 6;
      const budget = row.clientWidth - (all?.offsetWidth ?? 0) - (un?.offsetWidth ?? 0) - 2 * gap;
      const next = { widths, budget, gap, moreW: more?.offsetWidth ?? 48 };
      setChipFit((f) => (f && f.budget === next.budget && f.moreW === next.moreW && f.widths.join() === next.widths.join() ? f : next));
    };
    const ro = new ResizeObserver(again);
    ro.observe(row);
    ro.observe(m);
    return () => ro.disconnect();
  }, [active, rosterKey]);

  const toggle = (id: string) =>
    setSel((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const clear = () => {
    setSel(new Set());
    setMenu(false);
  };
  const pickTab = (t: OutfitStatus) => {
    setTab(t);
    setSel(new Set());
  };
  /** RD1p: a new filter — the selected pictures it hides leave the selection (the selection = what is on screen; never
   *  assigned unseen) */
  const applyFilter = (next: OutfitFilter) => {
    setFilter(next);
    if (!sel.size) return;
    const on = new Set(tabEntriesOf(kept, tab, next).map((e) => e.item.id));
    if ([...sel].some((id) => !on.has(id))) setSel(new Set([...sel].filter((id) => on.has(id))));
  };
  const toggleModel = (id: string) => {
    const models = new Set(filter.models);
    if (models.has(id)) models.delete(id);
    else models.add(id);
    applyFilter({ ...filter, models });
  };

  /** RD1p: after an assign or its Undo — the Library's pictures and the pairs read again (the server's answer is patched
   *  in at once; this brings in anything else that changed meanwhile) */
  const reread = () => {
    invalidate(OUTFIT_PAIRS_KEY);
    setPairsTick((t) => t + 1);
    void lib.refresh(true);
  };
  /** RD1p: the Undo — compare-and-set on the server (a link changed since the assign is left as it is) */
  async function undo(changes: readonly AssignedChange[], key = aoKey()) {
    setBusy(true);
    setWorking(new Set(changes.map((c) => c.id)));
    // RD1r: "Undoing…" at once (in place of the toast whose Undo was clicked), until the answer's toast
    toast({ key, kind: "ok", sticky: true, title: LIB_COPY.undoing });
    try {
      const r = await undoAssignedOutfits(changes);
      lib.patchLinks(r.items);
      toast({ key, kind: "ok", title: LIB_COPY.assignUndone, detail: r.skipped ? UNDO_SKIPPED(r.skipped) : undefined });
    } catch (e) {
      toast({ key, kind: "err", title: LIB_COPY.linkFailed, detail: errText(e) });
    } finally {
      setBusy(false);
      setWorking(new Set());
      reread();
    }
  }
  /** RD1o: assign the selection to every checked model — RD1p: planned and written by the server (one call), one toast,
   *  one Undo */
  async function assign(targets: readonly { c: LibCharacter; cleanPath: string }[]) {
    setMenu(false);
    setUnfold(null);
    setPicks(new Map());
    if (!targets.length || !sel.size) return;
    setBusy(true);
    // RD1r: the menu closes and "Assigning…" shows at once (sticky, keyed), the selected cards busy, until the answer
    const key = aoKey();
    toast({ key, kind: "ok", sticky: true, title: LIB_COPY.assigning(sel.size, targets.map((t) => t.c.name)) });
    setWorking(new Set(sel));
    try {
      const r = await assignOutfits([...sel], targets.map((t) => ({ characterId: t.c.id, cleanPath: t.cleanPath })));
      lib.patchLinks(r.items);
      if (!r.changes.length) {
        toast({ key, title: LIB_COPY.assignNothing, detail: LIB_COPY.assignNothingDetail });
        return;
      }
      setSel(new Set());
      // the result takes the "Assigning…" toast's place; its Undo stays for the site's Undo window
      toast({
        key,
        kind: "ok",
        ms: UNDO_MS,
        title: LIB_COPY.assigned(r.n.assigned, targets.map((t) => t.c.name), r.n.already),
        detail: LIB_COPY.assignedDetail(r.n) || undefined,
        action: { label: LIB_COPY.doneUndo, run: () => void undo(r.changes, key) },
      });
    } catch (e) {
      // what was written before the failure can still be undone
      const changes = ((e as { changes?: AssignedChange[] }).changes ?? []).slice();
      toast({ key, kind: "err", title: LIB_COPY.assignFailed, detail: errText(e), action: changes.length ? { label: LIB_COPY.doneUndo, run: () => void undo(changes, key) } : undefined });
    } finally {
      setBusy(false);
      setWorking(new Set());
      reread();
    }
  }
  /** RD1o: check / uncheck a model in the menu (a Clean folder of hers: checked with that folder; the same folder again →
   *  back to her "clean") */
  const pickModel = (c: LibCharacter, path?: string) =>
    setPicks((m) => {
      const n = new Map(m);
      if (path === undefined) {
        if (n.has(c.id)) n.delete(c.id);
        else n.set(c.id, "clean");
      } else n.set(c.id, n.get(c.id) === path ? "clean" : path);
      return n;
    });
  const pickedTargets = () => roster.filter((c) => picks.has(c.id) && !hasAll(c)).map((c) => ({ c, cleanPath: picks.get(c.id) ?? "clean" }));

  // ── the parts ──

  const tabs = (
    <div className="libp-aotabs" role="tablist" aria-label={LIB_COPY.allOutfits}>
      {OUTFIT_TABS.map((t) => (
        <button
          key={t}
          type="button"
          role="tab"
          aria-selected={tab === t}
          className={cls("lib-chip", tab === t && "on")}
          data-outfit-tab={t}
          {...tipAttrs({ name: LIB_COPY.outfitTabs[t], say: LIB_COPY.outfitTabTip[t] })}
          onClick={() => pickTab(t)}
        >
          {LIB_COPY.outfitTabs[t]}
          {loading ? <SkeletonCount /> : <span className="k tnum">{counts[t]}</span>}
        </button>
      ))}
    </div>
  );
  const anyFilter = filter.models.size > 0 || filter.unassigned;
  // RD4: which model chips fit the line (measured; before the first measure, every one — the row clips, no wrap)
  const fitIds = chipFit && chipFit.widths.length === roster.length
    ? new Set(chipsOverflow({ ids: roster.map((c) => c.id), selected: filter.models, ...chipFit }).visible)
    : null;
  const visibleChips = fitIds ? roster.filter((c) => fitIds.has(c.id)) : roster;
  const hiddenChips = fitIds ? roster.filter((c) => !fitIds.has(c.id)) : [];
  const modelChip = (c: LibCharacter, inMeasure = false) => {
    const on = filter.models.has(c.id);
    return inMeasure ? (
      <span key={c.id} className="lib-chip libp-mchip" data-measure="model">
        <ModelPhoto c={c} />
        <span className="n">{c.name}</span>
      </span>
    ) : (
      <button
        key={c.id}
        type="button"
        className={cls("lib-chip libp-mchip", on && "on")}
        aria-pressed={on}
        data-outfit-filter={c.id}
        {...tipAttrs({ name: c.name, say: LIB_COPY.modelFilterTip(c.name) })}
        onClick={() => toggleModel(c.id)}
      >
        <ModelPhoto c={c} />
        <span className="n">{c.name}</span>
      </button>
    );
  };
  const moreModels = moreIds ? roster.filter((c) => moreIds.includes(c.id)) : [];
  const moreList = useMenuModels(!!moreIds, moreModels, filter.models);
  const moreMenu = moreIds ? (
    <>
      <button type="button" className="lib-menu-scrim" aria-label={LIB_COPY.close} onClick={() => setMoreIds(null)} />
      <div className="lib-menu hl-pop libp-amenu libp-asmenu libp-aomoremenu" role="menu" aria-label={LIB_COPY.outfitFilters}>
        {moreList.search && <ModelSearchField q={moreList.q} onQ={moreList.setQ} />}
        <div className="ml-rows">
          {moreList.list.map((c) => {
            const on = filter.models.has(c.id);
            return (
              <button
                key={c.id}
                type="button"
                role="menuitemcheckbox"
                aria-checked={on}
                className={cls("row", on && "on")}
                data-outfit-filter={c.id}
                {...tipAttrs({ name: c.name, say: LIB_COPY.modelFilterTip(c.name) })}
                onClick={() => toggleModel(c.id)}
              >
                <span className="st" aria-hidden="true">
                  {on ? Ic.tick(10) : null}
                </span>
                <ModelPhoto c={c} size={20} />
                <span className="n">{c.name}</span>
              </button>
            );
          })}
          {moreList.none && <NoModelMatch />}
        </div>
      </div>
    </>
  ) : null;
  const filters = (
    <div className="libp-aofilt" role="group" aria-label={LIB_COPY.outfitFilters} ref={filtRef}>
      {/* RD4: the hidden copy every chip is measured in (never seen, never read aloud) */}
      <div className="libp-aomeasure" ref={measureRef} aria-hidden="true">
        <span className="lib-chip" data-measure="all">
          {LIB_COPY.clearFilters}
        </span>
        {roster.map((c) => modelChip(c, true))}
        <span className="lib-chip libp-aomorebtn" data-measure="more">
          <span className="tnum">{MODEL_LIST_WORDS.more(88)}</span>
          {Ic.chev()}
        </span>
        <span className="lib-chip" data-measure="unassigned">
          {LIB_COPY.unassigned}
        </span>
      </div>
      <button
        type="button"
        className={cls("lib-chip", !anyFilter && "on")}
        aria-pressed={!anyFilter}
        data-outfit-filter=""
        {...tipAttrs({ name: LIB_COPY.clearFilters, say: LIB_COPY.clearFiltersTip })}
        onClick={() => setFilter(NO_FILTER)}
      >
        {LIB_COPY.clearFilters}
      </button>
      {/* RD1n: the models not read yet → skeleton chips */}
      {!lib.rosterReady &&
        !roster.length &&
        [0, 1, 2].map((i) => (
          <span key={i} className="lib-chip lib-skchip" aria-hidden="true" data-skeleton="">
            <span className="rs-skel" />
          </span>
        ))}
      {/* RD4: one line — the chips that fit (the selected ones always; they alone scroll sideways if wider than the
          line), the rest in « +N ▾ » */}
      <span className="libp-aochips">{visibleChips.map((c) => modelChip(c))}</span>
      {(hiddenChips.length > 0 || !!moreIds) && (
        <span className="libp-aomore">
          <button
            type="button"
            className={cls("lib-chip libp-aomorebtn", moreIds && "on")}
            aria-haspopup="menu"
            aria-expanded={!!moreIds}
            data-outfit-filter-more={hiddenChips.length}
            {...tipAttrs({ name: MODEL_LIST_WORDS.models(hiddenChips.length), say: MODEL_LIST_WORDS.moreTip(hiddenChips.length) })}
            onClick={() => setMoreIds(moreIds ? null : hiddenChips.map((c) => c.id))}
          >
            <span className="tnum">{MODEL_LIST_WORDS.more(hiddenChips.length)}</span>
            {Ic.chev()}
          </button>
          {moreMenu}
        </span>
      )}
      <button
        type="button"
        className={cls("lib-chip", filter.unassigned && "on")}
        aria-pressed={filter.unassigned}
        data-outfit-filter="unassigned"
        {...tipAttrs({ name: LIB_COPY.unassigned, say: LIB_COPY.unassignedTip })}
        onClick={() => applyFilter({ ...filter, unassigned: !filter.unassigned })}
      >
        {LIB_COPY.unassigned}
      </button>
    </div>
  );

  /** RD5a: what the picture menu may do to this view's selection */
  const host: MenuHost = {
    dropSel: (ids) => setSel((s) => (ids.some((x) => s.has(x)) ? new Set([...s].filter((x) => !ids.includes(x))) : s)),
    clearSel: () => setSel(new Set()),
    openAssign: (ids) => {
      setSel(new Set(ids));
      setPicks(new Map());
      setUnfold(null);
      setMenu(true);
    },
  };
  /** RD5a: a card's right-click (Finder's rule — pictureMenuModel.menuTargets); the browser's menu suppressed on cards only */
  const cardMenu = onMenu && !phone
    ? (e: { preventDefault: () => void; clientX: number; clientY: number; currentTarget: Element }, id: string) => {
        const t = menuTargets(id, sel);
        // RD5b: the keyboard's menu key (no pointer) → anchored to the focused card
        const at = menuPointOf(e, e.currentTarget.getBoundingClientRect());
        if (!onMenu({ x: at.x, y: at.y, ids: t.ids, host })) return;
        e.preventDefault();
        if (t.nextSel) setSel(new Set(t.nextSel));
        setMenu(false);
      }
    : undefined;
  const nameOf = (id: string) => roster.find((c) => c.id === id);
  // OP10 (LIB-2): built only while All outfits is the view shown (in a model's folder nothing draws them)
  const cards = (active ? shown : []).map(({ item: it, models }) => {
    const slug = librarySlug(it);
    const on = sel.has(it.id);
    const cur = openId === it.id;
    const wip = working.has(it.id);
    const who = models.map(nameOf).filter((c): c is LibCharacter => !!c);
    const by = saverName(team.mode, it.uploaded_by, people);
    const on_ = savedOnDate(it.created_at);
    return (
      <div key={it.id} className="lib-cell">
        <div
          role="button"
          tabIndex={0}
          className={cls("lib-tile libp-aocard", selecting && "manage", selecting ? on && "on" : cur && "cur", phone && "ph", wip && "busy")}
          aria-pressed={selecting ? on : undefined}
          aria-busy={wip || undefined}
          data-id={it.id}
          {...tipAttrs(selecting ? null : { name: slug, say: LIB_COPY.openTip })}
          onClick={(e) => {
            if (selecting || (e.target as Element).closest?.("[data-pickbox]")) toggle(it.id);
            else onOpen(it);
          }}
          onContextMenu={cardMenu ? (e) => cardMenu(e, it.id) : undefined}
          onKeyDown={(e) => {
            if (e.key === " ") {
              e.preventDefault();
              toggle(it.id);
            } else if (e.key === "Enter") {
              e.preventDefault();
              if (selecting) toggle(it.id);
              else onOpen(it);
            }
          }}
        >
          <span className="pic">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbUrl(it.url, 200)} alt={slug} loading="lazy" decoding="async" draggable={false} onError={thumbFallback} />
            {by && (
              <span className="by" title={`${LIB_COPY.addedBy}: ${saverRowOf(by, it.created_at)}`}>
                <span className="nm">{by}</span>
                {on_ && <span className="dt">· {on_}</span>}
              </span>
            )}
            {selecting ? (
              <span className="box" data-pickbox="">
                {on && Ic.tick(phone ? 13 : 12)}
              </span>
            ) : (
              <span className={cls("box", !phone && "hov")} data-pickbox="" {...tipAttrs({ name: LIB_COPY.select, say: LIB_COPY.selectTip })} />
            )}
            {clean && <CleanBadge st={clean.stateOf(it.id)} onRetry={() => clean.retry(it.id)} />}
          </span>
          {/* RD4: 3 photos then « +N », the names that fit then « +N », every model on hover / focus / tap */}
          <span className={cls("cap libp-who", !who.length && "faint")}>
            {who.length ? <ModelStack models={who} size={16} /> : LIB_COPY.unassigned}
          </span>
        </div>
      </div>
    );
  });

  const grid = (
    <div className="lib-gridwrap libp-aowrap" data-testid="all-outfits">
      <div className="libp-aohead">
        {phone && phoneFilters ? (
          <div className="libp-aotabline">
            {tabs}
            {phoneFilters}
          </div>
        ) : (
          tabs
        )}
        {filters}
      </div>
      {pairs?.failed && <div className="lib-empty libp-aowarn">{LIB_COPY.pairsFailed}</div>}
      <div className="lib-grid" {...paint}>
        {loading ? <SkeletonCells /> : cards}
      </div>
      {!loading && !shown.length && !!outer?.on && (
        <NothingMatches
          onClear={() => {
            setFilter(NO_FILTER);
            outer.clear();
          }}
        />
      )}
      {!loading && !shown.length && !outer?.on && <div className="lib-empty">{LIB_COPY.outfitsEmpty}</div>}
    </div>
  );

  /** Assign to ▾'s menu (RD1o: a multi-pick): the models (a check, photo + name, "has 2 of 5"; one that has them all checked
   *  and disabled), her Clean folders as a sub-list, + New model, then "Assign to N models" */
  const nPicked = pickedTargets().length;
  // RD4: the checked ones first (the order taken when it opens), « Search models » past 8; the rows scroll, the foot stays
  const assignList = useMenuModels(menu, roster, [...picks.keys(), ...roster.filter(hasAll).map((c) => c.id)]);
  const assignMenu = menu ? (
    <>
      <button type="button" className="lib-menu-scrim" aria-label={LIB_COPY.close} onClick={() => setMenu(false)} />
      <div className={cls("lib-menu hl-pop libp-amenu libp-asmenu", phone && "up")} role="menu" aria-label={LIB_COPY.assignTo}>
        {assignList.search && <ModelSearchField q={assignList.q} onQ={assignList.setQ} />}
        <div className="ml-rows">
        {assignList.list.map((c) => {
          const all = hasAll(c);
          const some = all ? 0 : heldBy(c);
          const on = all || picks.has(c.id);
          const path = picks.get(c.id);
          const subs = selHasClean && !all ? herFolders(items, rows, c).filter((p) => p.startsWith("clean/")) : [];
          const open = unfold === c.id;
          const hint = [some > 0 && LIB_COPY.assignHasSome(some, selEntries.length), path && path !== "clean" && folderLeaf(path)].filter(Boolean).join(" · ");
          return (
            <div key={c.id} className="libp-asgrp">
              <div className="libp-asrow">
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={on}
                  aria-disabled={all || undefined}
                  className={cls("row", on && "on")}
                  disabled={busy}
                  data-assign={c.id}
                  data-has={all ? "all" : some ? String(some) : undefined}
                  {...tipAttrs(
                    all
                      ? { name: c.name, say: LIB_COPY.assignHasAll }
                      : some
                        ? { name: `${c.name} · ${LIB_COPY.assignHasSome(some, selEntries.length)}`, say: LIB_COPY.assignHasSomeTip(c.name, some, selEntries.length) }
                        : { name: LIB_COPY.assignTo + " " + c.name, say: LIB_COPY.assignRowTip(c.name) },
                  )}
                  onClick={() => !all && pickModel(c)}
                >
                  <span className="st" aria-hidden="true">
                    {on ? Ic.tick(10) : null}
                  </span>
                  <ModelPhoto c={c} size={20} />
                  <span className="n">{c.name}</span>
                  {hint && <span className="libp-ashas">{hint}</span>}
                </button>
                {subs.length > 0 && (
                  <button
                    type="button"
                    className={cls("libp-asmore", open && "on")}
                    aria-expanded={open}
                    aria-label={LIB_COPY.assignFoldersTip(c.name)}
                    data-assign-folders={c.id}
                    {...tipAttrs({ name: LIB_COPY.clean, say: LIB_COPY.assignFoldersTip(c.name) })}
                    onClick={() => setUnfold(open ? null : c.id)}
                  >
                    {Ic.chev()}
                  </button>
                )}
              </div>
              {open &&
                subs.map((p) => (
                  <button
                    key={p}
                    type="button"
                    role="menuitemradio"
                    aria-checked={path === p}
                    className={cls("row sub", path === p && "on")}
                    disabled={busy}
                    data-assign={c.id}
                    data-path={p}
                    {...tipAttrs({ name: `${c.name} · ${LIB_COPY.clean} · ${folderLeaf(p)}`, say: LIB_COPY.assignFolderTip(c.name, folderLeaf(p)) })}
                    onClick={() => pickModel(c, p)}
                  >
                    {Ic.folder()}
                    <span className="n">{p.split("/").slice(1).join(" / ")}</span>
                    {path === p && <span className="libp-ashas">{Ic.tick(10)}</span>}
                  </button>
                ))}
            </div>
          );
        })}
        {assignList.none && <NoModelMatch />}
        </div>
        <button
          type="button"
          role="menuitem"
          className="row libp-asnew"
          disabled={busy}
          data-assign-new=""
          {...tipAttrs({ name: LIB_COPY.newModel, say: LIB_COPY.newModelTip })}
          onClick={() => {
            setMenu(false);
            void import("@/components/characters/characters.css");
            setCreating(true);
          }}
        >
          {Ic.plus()}
          <span className="n">{LIB_COPY.newModel}</span>
        </button>
        <button
          type="button"
          role="menuitem"
          className="libp-asgo"
          disabled={busy || !nPicked}
          data-assign-go={nPicked}
          {...tipAttrs({ name: LIB_COPY.assignGo(nPicked), say: LIB_COPY.assignGoTip })}
          onClick={() => void assign(pickedTargets())}
        >
          {LIB_COPY.assignGo(nPicked)}
        </button>
      </div>
    </>
  ) : null;

  const assignButton = (
    <span className="libp-assign">
      <button
        type="button"
        className={cls(phone ? "libp-aobtn" : "lib-btn", menu && "on")}
        disabled={busy || !selecting}
        aria-haspopup="menu"
        aria-expanded={menu}
        data-assign-open=""
        {...tipAttrs({ name: LIB_COPY.assignTo, say: LIB_COPY.assignToTip })}
        onClick={() => {
          // RD1o: the menu opens with no model checked
          if (!menu) setPicks(new Map());
          setUnfold(null);
          setMenu(!menu);
        }}
      >
        {LIB_COPY.assignTo}
        {Ic.chev()}
      </button>
      {assignMenu}
    </span>
  );

  /** RD2b: « Clean outfits (N) » on the Raw tab — the selected Raw photos not being cleaned already (≤ 100) */
  const cleanable = clean && tab === "raw" ? cleanEligibleOf(sel, (id) => selEntries.some((e) => e.item.id === id && e.status === "raw"), (id) => clean.stateOf(id)?.state) : null;
  const cleanBtn = cleanable ? cleanButtonOf(cleanable) : null;
  const cleanButton = (look: "bar" | "phone") =>
    clean && cleanable && cleanBtn?.show ? (
      <CleanButton n={cleanBtn.n} off={cleanBtn.off || busy} tip={cleanBtn.tip} look={look} onClick={() => clean.open({ ids: cleanable.ids, her: null, onLaunched: () => setSel(new Set()) })} />
    ) : null;

  /** RD5a: « Remove from ▾ » and « Delete » for the selection (the page's operations) */
  const selPics: MenuPic[] = selEntries.map((e) => ({ id: e.item.id, status: e.status, holders: e.item.characters ?? [] }));
  const opsButtons = (look: "bar" | "phone") =>
    ops ? (
      <>
        <RemoveFromButton
          pics={selPics}
          roster={roster}
          busy={busy || ops.busy}
          phone={look === "phone"}
          onGo={(models) => void ops.removeFrom(selPics, models, "outfit", host.dropSel)}
        />
        <DeleteButton n={selPics.length} busy={busy || ops.busy} phone={look === "phone"} onRun={() => void ops.trash(selPics.map((p) => p.id), host.dropSel)} />
      </>
    ) : null;

  /** the desktop set bar (the header's second row, right): n selected · Clear · Assign to ▾ · Clean outfits (N) · RD5a:
   *  Remove from ▾ · Delete */
  const setBar: ReactNode = selecting ? (
    <span className="libp-aoset">
      <span className="c tnum">{LIB_COPY.selected(sel.size)}</span>
      <button type="button" className="lib-btn" data-clear="" {...tipAttrs({ name: LIB_COPY.clearSel, say: LIB_COPY.clearSelTip })} onClick={clear}>
        {LIB_COPY.clearSel}
      </button>
      {assignButton}
      {cleanButton("bar")}
      {opsButtons("bar")}
    </span>
  ) : null;
  /** the phone's bottom bar while pictures are selected */
  const phoneBar: ReactNode = selecting ? (
    <div className="tr-root libp-aopbar">
      <PhoneSelBarFrame n={sel.size} onClear={clear}>
        <span className="libp-aon tnum">{LIB_COPY.selected(sel.size)}</span>
        {assignButton}
        {cleanButton("phone")}
        {opsButtons("phone")}
      </PhoneSelBarFrame>
    </div>
  ) : null;
  const heading = (
    <>
      <span className="h">{LIB_COPY.allOutfits}</span>
      <span className="c tnum">{loading ? "" : LIB_COPY.outfitCount(shown.length)}</span>
      <span className="sp" />
      {!loading && !selecting && tab === "clean" && tags.button}
      {!phone && setBar}
    </>
  );
  const dialog = creating ? (
    <NewCharacterDialog
      onClose={() => setCreating(false)}
      onCreated={(made) => {
        setCreating(false);
        const c: LibCharacter = { id: made.id, name: made.name, photo: null };
        lib.setRoster((r) => (r.some((x) => x.id === c.id) ? r : [...r, c]));
        lib.readRoster();
        // RD1o: the new model is checked; the menu opens again on the same selection for "Assign to N models"
        setPicks((m) => new Map(m).set(c.id, "clean"));
        setMenu(true);
      }}
    />
  ) : null;

  // RD5b: the pair index (the detail's pair block, View larger's Compare) and whether the pairs are read yet
  return { entries, shown, counts, tab, filter, sel, selecting, heading, grid, phoneBar, dialog, assign, idx, pairsRead: !!pairs };
}
