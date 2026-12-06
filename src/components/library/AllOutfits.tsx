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
// Speed: the pictures and their links are the page's one Library read (useLibraryData); the raw ↔ outfit pairs are ONE
// batch read for the account (fetchOutfitPairs — the client cache, 5 min; dropped and read again after an assign, and by
// every wardrobe write). RD1l: no bound (the server's per-account index, wardrobeExtractedFrom.ts buildOutfitIndex); the
// read also names the pictures that lost their last model link (`unlinked`) — the view shows only the linked ones, the
// unassigned Studio copies and those (wardrobeAllOutfits.ts isOutfitItem).

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "@/components/ui/feedback";
import { tipAttrs } from "@/components/ui/HoverTips";
import { PhoneSelBarFrame } from "@/components/trending/TrendingSelect";
import { NewCharacterDialog } from "@/components/characters/Characters";
import { invalidate } from "@/lib/clientCache";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { OUTFIT_PAIRS_KEY, fetchOutfitPairs, folderLeaf, librarySlug, linkWardrobeItems, type WardrobeItem } from "@/lib/wardrobe";
import {
  NO_FILTER,
  OUTFIT_TABS,
  allOutfitsOf,
  assignPlanOf,
  pairIndexOf,
  tabCountsOf,
  tabEntriesOf,
  undoPlanOf,
  type AssignPlan,
  type LinkSet,
  type OutfitFilter,
  type OutfitPair,
  type OutfitStatus,
} from "@/lib/wardrobeAllOutfits";
import { Ic, SkeletonCells, SkeletonCount, cls, errText, type LibraryData } from "./LibraryBody";
import { LIB_COPY, herFolders, type LibCharacter } from "./libraryModel";

/** a model's small round photo (her initial when she has none) */
export function ModelPhoto({ c, size = 18 }: { c: Pick<LibCharacter, "name" | "photo">; size?: number }) {
  return c.photo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="libp-mph" src={thumbUrl(c.photo, 64)} alt="" width={size} height={size} style={{ width: size, height: size }} loading="lazy" decoding="async" draggable={false} onError={thumbFallback} />
  ) : (
    <span className="libp-mph none" style={{ width: size, height: size, fontSize: Math.round(size * 0.5) }} aria-hidden="true">
      {(c.name.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
}

export type AllOutfitsOptions = {
  lib: LibraryData;
  phone: boolean;
  /** the view is open (the pairs are read only then) */
  active: boolean;
  /** the picture whose detail is open (its card ringed) */
  openId: string | null;
  onOpen: (it: WardrobeItem) => void;
};

export function useAllOutfits({ lib, phone, active, openId, onOpen }: AllOutfitsOptions) {
  const items = useMemo(() => lib.data?.items ?? [], [lib.data]);
  const rows = useMemo(() => lib.data?.folders ?? [], [lib.data]);
  const roster = useMemo(() => lib.roster.filter((c) => !!c.id), [lib.roster]);
  const [pairs, setPairs] = useState<{ v: OutfitPair[]; unlinked: ReadonlySet<string>; failed: boolean } | null>(null);
  const [pairsTick, setPairsTick] = useState(0);
  const [tab, setTab] = useState<OutfitStatus>("clean");
  const [filter, setFilter] = useState<OutfitFilter>(NO_FILTER);
  const [sel, setSel] = useState<ReadonlySet<string>>(new Set());
  const [menu, setMenu] = useState(false);
  const [unfold, setUnfold] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);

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
  const idx = useMemo(() => pairIndexOf(pairs?.v ?? []), [pairs]);
  const unlinked = pairs?.unlinked;
  const entries = useMemo(() => allOutfitsOf(items, idx, unlinked), [items, idx, unlinked]);
  const counts = useMemo(() => tabCountsOf(entries, filter), [entries, filter]);
  const shown = useMemo(() => tabEntriesOf(entries, tab, filter), [entries, tab, filter]);
  // RD1n: the pictures, the pairs (a picture's tab) or the models (a card's names) not read yet → skeletons, never a "0"
  const loading = !lib.data || !lib.rosterReady || (active && !pairs);
  const selecting = sel.size > 0;
  const selEntries = entries.filter((e) => sel.has(e.item.id));
  const selHasClean = selEntries.some((e) => e.status === "clean");

  // Esc: the menu, then the selection (the page's own Esc — the detail — runs first in capture)
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector(".ch-dlg-ov")) return;
      if (menu) setMenu(false);
      else if (sel.size) setSel(new Set());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, menu, sel]);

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
  const toggleModel = (id: string) =>
    setFilter((f) => {
      const models = new Set(f.models);
      if (models.has(id)) models.delete(id);
      else models.add(id);
      return { ...f, models };
    });

  /** run link writes in order, each answer patched into the page's pictures → the ones written (a failure throws, with
   *  what was written so far on the error) */
  async function runWrites(writes: readonly LinkSet[], unlinks: readonly { character: string; ids: string[] }[] = []): Promise<void> {
    for (const w of writes) lib.patchLinks(await linkWardrobeItems(w.ids, w.character, true, w.path));
    for (const u of unlinks) lib.patchLinks(await linkWardrobeItems(u.ids, u.character, false, undefined, { quiet: true }));
  }
  async function undo(plan: Pick<AssignPlan, "before">) {
    const u = undoPlanOf(plan.before);
    setBusy(true);
    try {
      await runWrites(u.restore, u.unlink);
      toast({ kind: "ok", title: LIB_COPY.assignUndone });
    } catch (e) {
      toast({ title: LIB_COPY.linkFailed, detail: errText(e) });
    } finally {
      setBusy(false);
    }
  }
  async function assign(c: LibCharacter, cleanPath = "clean") {
    setMenu(false);
    setUnfold(null);
    const plan = assignPlanOf([...sel], items, idx, c.id, cleanPath);
    if (!plan.writes.length) {
      toast({ title: LIB_COPY.assignNothing, detail: LIB_COPY.assignNothingDetail });
      return;
    }
    setBusy(true);
    const wrote: LinkSet[] = [];
    try {
      for (const w of plan.writes) {
        lib.patchLinks(await linkWardrobeItems(w.ids, w.character, true, w.path));
        wrote.push(w);
      }
      setSel(new Set());
      toast({ kind: "ok", title: LIB_COPY.assigned(c.name), detail: LIB_COPY.assignedDetail(plan.n) || undefined, action: { label: LIB_COPY.doneUndo, run: () => void undo(plan) } });
    } catch (e) {
      // what was written before the failure can still be undone
      const before = plan.before.filter((b) => wrote.some((w) => w.character === b.character && w.ids.includes(b.id)));
      toast({ title: LIB_COPY.assignFailed, detail: errText(e), action: before.length ? { label: LIB_COPY.doneUndo, run: () => void undo({ before }) } : undefined });
    } finally {
      setBusy(false);
      // RD1k: the pairs read again after an assign (the cache dropped)
      invalidate(OUTFIT_PAIRS_KEY);
      setPairsTick((t) => t + 1);
    }
  }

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
  const filters = (
    <div className="libp-aofilt" role="group" aria-label={LIB_COPY.outfitFilters}>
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
      {roster.map((c) => {
        const on = filter.models.has(c.id);
        return (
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
      })}
      <button
        type="button"
        className={cls("lib-chip", filter.unassigned && "on")}
        aria-pressed={filter.unassigned}
        data-outfit-filter="unassigned"
        {...tipAttrs({ name: LIB_COPY.unassigned, say: LIB_COPY.unassignedTip })}
        onClick={() => setFilter((f) => ({ ...f, unassigned: !f.unassigned }))}
      >
        {LIB_COPY.unassigned}
      </button>
    </div>
  );

  const nameOf = (id: string) => roster.find((c) => c.id === id);
  const cards = shown.map(({ item: it, models }) => {
    const slug = librarySlug(it);
    const on = sel.has(it.id);
    const cur = openId === it.id;
    const who = models.map(nameOf).filter((c): c is LibCharacter => !!c);
    return (
      <div key={it.id} className="lib-cell">
        <div
          role="button"
          tabIndex={0}
          className={cls("lib-tile libp-aocard", selecting && "manage", selecting ? on && "on" : cur && "cur", phone && "ph")}
          aria-pressed={selecting ? on : undefined}
          data-id={it.id}
          {...tipAttrs(selecting ? null : { name: slug, say: LIB_COPY.openTip })}
          onClick={(e) => {
            if (selecting || (e.target as Element).closest?.("[data-pickbox]")) toggle(it.id);
            else onOpen(it);
          }}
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
            {selecting ? (
              <span className="box" data-pickbox="">
                {on && Ic.tick(phone ? 13 : 12)}
              </span>
            ) : (
              <span className={cls("box", !phone && "hov")} data-pickbox="" {...tipAttrs({ name: LIB_COPY.select, say: LIB_COPY.selectTip })} />
            )}
          </span>
          <span className={cls("cap libp-who", !who.length && "faint")}>
            {who.length ? (
              <>
                <span className="ph">
                  {who.map((c) => (
                    <ModelPhoto key={c.id} c={c} size={16} />
                  ))}
                </span>
                <span className="nm">{who.map((c) => c.name).join(", ")}</span>
              </>
            ) : (
              LIB_COPY.unassigned
            )}
          </span>
        </div>
      </div>
    );
  });

  const grid = (
    <div className="lib-gridwrap libp-aowrap" data-testid="all-outfits">
      <div className="libp-aohead">
        {tabs}
        {filters}
      </div>
      {pairs?.failed && <div className="lib-empty libp-aowarn">{LIB_COPY.pairsFailed}</div>}
      <div className="lib-grid">{loading ? <SkeletonCells /> : cards}</div>
      {!loading && !shown.length && <div className="lib-empty">{LIB_COPY.outfitsEmpty}</div>}
    </div>
  );

  /** Assign to ▾'s menu: the models (photo + name), her Clean folders as a sub-list, + New model last */
  const assignMenu = menu ? (
    <>
      <button type="button" className="lib-menu-scrim" aria-label={LIB_COPY.close} onClick={() => setMenu(false)} />
      <div className={cls("lib-menu hl-pop libp-amenu libp-asmenu", phone && "up")} role="menu" aria-label={LIB_COPY.assignTo}>
        {roster.map((c) => {
          const subs = selHasClean ? herFolders(items, rows, c).filter((p) => p.startsWith("clean/")) : [];
          const open = unfold === c.id;
          return (
            <div key={c.id} className="libp-asgrp">
              <div className="libp-asrow">
                <button
                  type="button"
                  role="menuitem"
                  className="row"
                  disabled={busy}
                  data-assign={c.id}
                  {...tipAttrs({ name: LIB_COPY.assignTo + " " + c.name, say: LIB_COPY.assignRowTip(c.name) })}
                  onClick={() => void assign(c)}
                >
                  <ModelPhoto c={c} size={20} />
                  <span className="n">{c.name}</span>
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
                    role="menuitem"
                    className="row sub"
                    disabled={busy}
                    data-assign={c.id}
                    data-path={p}
                    {...tipAttrs({ name: `${c.name} · ${LIB_COPY.clean} · ${folderLeaf(p)}`, say: LIB_COPY.assignFolderTip(c.name, folderLeaf(p)) })}
                    onClick={() => void assign(c, p)}
                  >
                    {Ic.folder()}
                    <span className="n">{p.split("/").slice(1).join(" / ")}</span>
                  </button>
                ))}
            </div>
          );
        })}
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
        onClick={() => setMenu((m) => !m)}
      >
        {LIB_COPY.assignTo}
        {Ic.chev()}
      </button>
      {assignMenu}
    </span>
  );

  /** the desktop set bar (the header's second row, right): n selected · Clear · Assign to ▾ */
  const setBar: ReactNode = selecting ? (
    <span className="libp-aoset">
      <span className="c tnum">{LIB_COPY.selected(sel.size)}</span>
      <button type="button" className="lib-btn" data-clear="" {...tipAttrs({ name: LIB_COPY.clearSel, say: LIB_COPY.clearSelTip })} onClick={clear}>
        {LIB_COPY.clearSel}
      </button>
      {assignButton}
    </span>
  ) : null;
  /** the phone's bottom bar while pictures are selected */
  const phoneBar: ReactNode = selecting ? (
    <div className="tr-root libp-aopbar">
      <PhoneSelBarFrame n={sel.size} onClear={clear}>
        <span className="libp-aon tnum">{LIB_COPY.selected(sel.size)}</span>
        {assignButton}
      </PhoneSelBarFrame>
    </div>
  ) : null;
  const heading = (
    <>
      <span className="h">{LIB_COPY.allOutfits}</span>
      <span className="c tnum">{loading ? "" : LIB_COPY.outfitCount(shown.length)}</span>
      <span className="sp" />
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
        void assign(c);
      }}
    />
  ) : null;

  return { entries, shown, counts, tab, filter, sel, selecting, heading, grid, phoneBar, dialog, assign };
}
