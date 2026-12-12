"use client";

// RD5a (2026-12-07, Adam: « right-clicking an outfit does nothing … I cannot remove outfits from some models' wardrobe …
// delete an outfit for one model, or delete it altogether … keep a trash ») — the Library page's right-click menu on a
// picture (All outfits' three tabs and a model's folders), its « Remove from » picker (also the All outfits bar's « Remove
// from ▾ »), its Delete (also the bar's), and the two operations behind them:
//   · removeFrom: ONE link write per picked model (POST /api/wardrobe/links on:false — the route trashes the links it
//     removes), ≤ 6 at once; the pictures stay in the Library (unassigned when no model is left);
//   · trash: DELETE /api/wardrobe { id } per picture (the route moves the picture and all its links to the Trash), ≤ 6 at once.
// Each ends with ONE keyed toast: « Removing… » → « Removed 3 outfits from Isa and Elena » (or « Moved 3 pictures to
// Trash »), a partial failure in its detail, Undo (POST /api/trash/restore with exactly the Trash rows written — then the
// Library and the raw ↔ outfit pairs read again), and « Open Trash ». DN3 (2026-12-12): every delete asks first in a confirm
// window (deleteAsk.ts — the models named, « Also delete its clean outfit / raw photo »); the old « click again » past 10 is gone.
// The rules (rows, models offered, words, the >10 rule): pictureMenuModel.ts. The menu: ui/ContextMenu.tsx.

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ContextMenu, type ContextMenuItem } from "@/components/ui/ContextMenu";
import { UNDO_MS, toast } from "@/components/ui/feedback";
import { tipAttrs } from "@/components/ui/HoverTips";
import { invalidate } from "@/lib/clientCache";
import { parallel } from "@/lib/parallel";
import { restoreDetail } from "@/lib/trash/model";
import { LINK_IDS_MAX, OUTFIT_PAIRS_KEY, librarySlug, trashWardrobeItem, unlinkWardrobeItems, type WardrobeItem, type WardrobeItemLinks } from "@/lib/wardrobe";
import { ModelPhoto, ModelSearchField, NoModelMatch, useMenuModels } from "./ModelList";
import { askDelete } from "./deleteAsk";
import { Ic, cls, errText, type LibraryData } from "./LibraryBody";
import type { LibCharacter } from "./libraryModel";
import {
  OPS_CONCURRENCY,
  PICTURE_MENU_WORDS as W,
  deleteStep,
  menuRows,
  removeCandidates,
  removePlan,
  removeTally,
  removedToast,
  statusOf,
  trashedToast,
  type CleanFacts,
  type MenuPic,
  type MenuPlace,
  type Noun,
  type PictureStatus,
} from "./pictureMenuModel";

let opSeq = 0;
const opKey = () => `pic-op-${++opSeq}`;
const TRASH_HREF = "/trash";

const chunks = <T,>(xs: readonly T[], n: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
};

/** POST /api/trash/restore — exactly these Trash rows */
async function restoreTrash(ids: readonly string[]): Promise<{ restored: number; skipped: number; left?: number }> {
  const r = await fetch("/api/trash/restore", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }) });
  const j = (await r.json().catch(() => null)) as { restored: number; skipped: number; left?: number; error?: string } | null;
  if (!r.ok || !j) throw new Error(j?.error ?? `HTTP ${r.status}`);
  return j;
}

export type PictureOps = ReturnType<typeof usePictureOps>;

/** The two operations (and their toasts). `onGone`: pictures that left the Library (the page closes their detail). */
export function usePictureOps({ lib, onGone }: { lib: LibraryData; onGone?: (ids: readonly string[]) => void }) {
  const [busy, setBusy] = useState(false);
  /** after any write or its Undo: the Library and the pairs read again (assign's way) */
  const reread = () => {
    invalidate(OUTFIT_PAIRS_KEY);
    void lib.refresh(true);
  };
  async function undo(trash: readonly string[], key: string) {
    toast({ key, kind: "ok", sticky: true, title: W.undoing });
    try {
      const a = await restoreTrash(trash);
      toast({ key, kind: "ok", title: W.undone, detail: restoreDetail(a) });
    } catch (e) {
      toast({ key, kind: "err", title: W.undoFailed, detail: errText(e), link: { label: W.openTrash, href: TRASH_HREF } });
    } finally {
      reread();
    }
  }
  const finish = (key: string, t: { title: string; detail?: string; ok: boolean }, trash: readonly string[]) =>
    toast({
      key,
      kind: t.ok ? "ok" : "err",
      ms: UNDO_MS,
      title: t.title,
      detail: t.detail,
      action: trash.length ? { label: W.undo, run: () => void undo(trash, key) } : undefined,
      link: { label: W.openTrash, href: TRASH_HREF },
    });

  /** these pictures out of these models (each model gets only the pictures she holds) → the ids removed everywhere asked */
  async function removeFrom(pics: readonly MenuPic[], models: readonly LibCharacter[], noun: Noun, after?: (removed: string[]) => void): Promise<string[]> {
    const plan = removePlan(pics, models.map((m) => m.id));
    if (!plan.length) return [];
    const names = plan.map((p) => models.find((m) => m.id.toLowerCase() === p.model.toLowerCase())?.name ?? "").filter(Boolean);
    const n = new Set(plan.flatMap((p) => p.ids)).size;
    const key = opKey();
    toast({ key, kind: "ok", sticky: true, title: W.removing(n, noun, names) });
    setBusy(true);
    const results: { ids: string[]; ok: boolean }[] = [];
    const links: WardrobeItemLinks[] = [];
    const trash: string[] = [];
    let err = "";
    const jobs = plan.flatMap((p) => chunks(p.ids, LINK_IDS_MAX).map((ids) => ({ model: p.model, ids })));
    await parallel(jobs, OPS_CONCURRENCY, async (j) => {
      try {
        const r = await unlinkWardrobeItems(j.ids, j.model);
        links.push(...r.items);
        trash.push(...r.trash);
        results.push({ ids: j.ids, ok: true });
      } catch (e) {
        err ||= errText(e);
        results.push({ ids: j.ids, ok: false });
      }
    });
    if (links.length) lib.patchLinks(links);
    const tally = removeTally(results);
    const t = removedToast({ ...tally, noun, names });
    finish(key, { ...t, detail: t.detail && err ? `${t.detail} — ${err}` : t.detail }, trash);
    setBusy(false);
    const bad = new Set(results.filter((r) => !r.ok).flatMap((r) => r.ids));
    const removed = [...new Set(results.filter((r) => r.ok).flatMap((r) => r.ids))].filter((id) => !bad.has(id));
    after?.(removed);
    reread();
    return removed;
  }

  /** these pictures to the Trash (for every model) → the ids moved. DN3: the confirm window first (deleteAsk.ts — with its
   *  « Also delete its clean outfit / raw photo » boxes); cancelled → nothing, [] */
  async function trash(ids: readonly string[], after?: (gone: string[]) => void): Promise<string[]> {
    const asked = await askDelete([...new Set(ids)], { items: lib.data?.items ?? [], roster: lib.roster });
    if (!asked) return [];
    const list = [...new Set(asked)];
    if (!list.length) return [];
    const key = opKey();
    toast({ key, kind: "ok", sticky: true, title: W.trashing(list.length) });
    setBusy(true);
    const gone: string[] = [];
    const rows: string[] = [];
    let failed = 0;
    let err = "";
    await parallel(list, OPS_CONCURRENCY, async (id) => {
      try {
        rows.push(...(await trashWardrobeItem(id)));
        gone.push(id);
      } catch (e) {
        failed++;
        err ||= errText(e);
      }
    });
    const t = trashedToast({ trashed: gone.length, failed });
    finish(key, { ...t, detail: t.detail && err ? `${t.detail} — ${err}` : t.detail }, rows);
    setBusy(false);
    if (gone.length) onGone?.(gone);
    after?.(gone);
    reread();
    return gone;
  }

  return { busy, removeFrom, trash };
}

/** « Remove from »'s picker: « All models », then every model holding one of these pictures (photo before the name, by
 *  name, « has 2 of 5 », « Search models » past 8), then « Remove from N models ». The menu's section and the bar's
 *  dropdown draw the same. */
export function RemoveFromPicker({ pics, roster, busy, onGo }: { pics: readonly MenuPic[]; roster: readonly LibCharacter[]; busy: boolean; onGo: (models: LibCharacter[]) => void }) {
  const cands = useMemo(() => removeCandidates(pics, roster), [pics, roster]);
  const heldOf = useMemo(() => new Map(cands.map((x) => [x.c.id, x.held])), [cands]);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const list = useMenuModels(true, cands.map((x) => x.c), []);
  const all = cands.length > 0 && cands.every((x) => picked.has(x.c.id));
  const flip = (id: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const chosen = cands.filter((x) => picked.has(x.c.id)).map((x) => x.c);
  if (!cands.length) return <span className="ml-none">{W.removeFromNone}</span>;
  return (
    <div className="ctx-pick" data-remove-picker={cands.length}>
      {list.search && <ModelSearchField q={list.q} onQ={list.setQ} />}
      <div className="ml-rows">
        {cands.length > 1 && (
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={all}
            className={cls("row", all && "on")}
            data-cm-item=""
            data-remove-all=""
            {...tipAttrs({ name: W.allModels, say: W.allModelsTip })}
            onClick={() => setPicked(all ? new Set() : new Set(cands.map((x) => x.c.id)))}
          >
            <span className="st" aria-hidden="true">
              {all ? Ic.tick(10) : null}
            </span>
            <span className="n">{W.allModels}</span>
          </button>
        )}
        {list.list.map((c) => {
          const on = picked.has(c.id);
          const has = W.has(heldOf.get(c.id) ?? 0, pics.length);
          return (
            <button
              key={c.id}
              type="button"
              role="menuitemcheckbox"
              aria-checked={on}
              className={cls("row", on && "on")}
              data-cm-item=""
              data-remove-model={c.id}
              {...tipAttrs({ name: c.name, say: W.pickTip(c.name) })}
              onClick={() => flip(c.id)}
            >
              <span className="st" aria-hidden="true">
                {on ? Ic.tick(10) : null}
              </span>
              <ModelPhoto c={c} size={20} />
              <span className="n">{c.name}</span>
              {has && <span className="libp-ashas">{has}</span>}
            </button>
          );
        })}
        {list.none && <NoModelMatch />}
      </div>
      <button
        type="button"
        className="libp-asgo ctx-go"
        disabled={busy || !chosen.length}
        data-cm-item=""
        data-remove-go={chosen.length}
        {...tipAttrs({ name: W.go(chosen.length), say: W.goTip })}
        onClick={() => onGo(chosen)}
      >
        {W.go(chosen.length)}
      </button>
    </div>
  );
}

/** the All outfits bar's « Remove from ▾ » (its dropdown is the picker) */
export function RemoveFromButton({ pics, roster, busy, phone, onGo }: { pics: readonly MenuPic[]; roster: readonly LibCharacter[]; busy: boolean; phone: boolean; onGo: (models: LibCharacter[]) => void }) {
  const [open, setOpen] = useState(false);
  const any = pics.some((p) => p.holders.length > 0);
  // LIB-8: Esc closes the open dropdown first (capture; the view's Esc then sees it handled and keeps the selection)
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open]);
  return (
    <span className="libp-assign">
      <button
        type="button"
        className={cls(phone ? "libp-aobtn" : "lib-btn", open && "on")}
        disabled={busy || !any}
        aria-haspopup="menu"
        aria-expanded={open}
        data-remove-open=""
        {...tipAttrs({ name: W.barRemove, say: any ? W.barRemoveTip : W.removeFromNone })}
        onClick={() => setOpen(!open)}
      >
        {W.barRemove}
        {Ic.chev()}
      </button>
      {open && (
        <>
          <button type="button" className="lib-menu-scrim" aria-label="Close" onClick={() => setOpen(false)} />
          <div className={cls("lib-menu hl-pop libp-amenu libp-asmenu", phone && "up")} role="menu" aria-label={W.barRemove}>
            <RemoveFromPicker
              pics={pics}
              roster={roster}
              busy={busy}
              onGo={(models) => {
                setOpen(false);
                onGo(models);
              }}
            />
          </div>
        </>
      )}
    </span>
  );
}

/** the bar's Delete: past 10 pictures the first click arms it (« Delete 14 pictures — click again »), the second runs; it
 *  disarms after 5 s or when the selection changes */
export function DeleteButton({ n, busy, phone, onRun }: { n: number; busy: boolean; phone: boolean; onRun: () => void }) {
  const [armed, setArmed] = useState<number | null>(null);
  const on = armed === n;
  useEffect(() => {
    if (armed === null) return;
    const t = window.setTimeout(() => setArmed(null), 5000);
    return () => window.clearTimeout(t);
  }, [armed]);
  const d = deleteStep(n, on);
  return (
    <button
      type="button"
      className={cls(phone ? "libp-aobtn" : "lib-btn", "ctx-del", on && "on")}
      disabled={busy || !n}
      data-delete={n}
      data-armed={on ? "" : undefined}
      {...tipAttrs({ name: d.label, say: d.tip })}
      onClick={() => {
        if (!d.run) return setArmed(n);
        setArmed(null);
        onRun();
      }}
    >
      {phone && !on ? W.del : d.label}
    </button>
  );
}

/** what a host (All outfits, a model's folders) hands the menu with a right-click */
export type MenuHost = {
  /** pictures that left (removed from her, deleted): out of the host's selection */
  dropSel: (ids: readonly string[]) => void;
  /** Clean outfits launched: the host's selection cleared */
  clearSel: () => void;
  /** All outfits: open Assign to ▾ for these pictures (they become the selection) */
  openAssign?: (ids: readonly string[]) => void;
  /** a model's folder: open Move to for these pictures (they become the selection) */
  openMove?: (ids: readonly string[]) => void;
};
export type MenuRequest = { x: number; y: number; ids: readonly string[]; host: MenuHost };

export type PictureMenuOptions = {
  lib: LibraryData;
  ops: PictureOps;
  /** where the page is: All outfits, a model's folder, or elsewhere (null — no menu) */
  place: MenuPlace | null;
  /** a picture's status at that place */
  statusOf: (it: WardrobeItem) => PictureStatus | null;
  /** the Clean row for these pictures (null = none here) and the ids it cleans */
  cleanOf: (ids: readonly string[]) => { facts: CleanFacts; ids: string[] } | null;
  onClean: (ids: readonly string[], host: MenuHost) => void;
  detail: { rename: (it: WardrobeItem) => void };
  /** RD5b: View larger — the site Lightbox over the grid shown, on this picture */
  view: (it: WardrobeItem) => void;
  studio: { use: (it: WardrobeItem, her: LibCharacter | null) => void; extract: (it: WardrobeItem, her: LibCharacter | null) => void };
  seeExtracted: (it: WardrobeItem) => void;
};

/** the menu: `open(request)` from a tile's right-click; `node` drawn once by the page */
export function usePictureMenu(o: PictureMenuOptions) {
  const [req, setReq] = useState<MenuRequest | null>(null);
  const [armed, setArmed] = useState(false);
  const items = o.lib.data?.items ?? [];
  const roster = o.lib.roster.filter((c) => !!c.id);
  // OP10 (LIB-2): the pictures' map only while a menu is open (every render of the page used to build it)
  const its = req ? (() => {
    const byId = new Map(items.map((x) => [x.id, x]));
    return req.ids.map((id) => byId.get(id)).filter((x): x is WardrobeItem => !!x);
  })() : [];
  const pics: MenuPic[] = its.map((it) => ({ id: it.id, status: o.statusOf(it), holders: it.characters ?? [] }));
  const place = o.place;
  const close = () => {
    setReq(null);
    setArmed(false);
  };
  /** → false when there is no menu here (the browser's own then) */
  const open = (r: MenuRequest): boolean => {
    if (!o.place || !r.ids.length) return false;
    setArmed(false);
    setReq(r);
    return true;
  };

  let node: ReactNode = null;
  if (req && place && its.length) {
    const one = its.length === 1 ? its[0] : null;
    const clean = o.cleanOf(req.ids);
    const rows = menuRows(pics, place, clean?.facts ?? null, armed);
    const holdersOf = (it: WardrobeItem): LibCharacter[] =>
      roster.filter((c) => (it.characters ?? []).some((h) => h.toLowerCase() === c.id.toLowerCase())).sort((a, b) => a.name.localeCompare(b.name));
    const herOf = place.kind === "folder" ? (roster.find((c) => c.id === place.her.id) ?? null) : null;
    /** the Studio rows: her (a folder), the one holder, or a pick among several (the row's section) */
    const studioRow = (key: "studio-use" | "studio-extract", label: string, tip: string): ContextMenuItem | null => {
      if (!one) return null;
      const run = (her: LibCharacter | null) => (key === "studio-use" ? o.studio.use(one, her) : o.studio.extract(one, her));
      const who = herOf ? [herOf] : holdersOf(one);
      if (who.length <= 1) return { type: "row", key, label, tip: { name: label, say: tip }, onRun: () => run(who[0] ?? null), data: { "data-cm": key } };
      return {
        type: "row",
        key,
        label,
        tip: { name: label, say: tip },
        data: { "data-cm": key },
        section: (
          <div className="ml-rows" role="group" aria-label={W.studioWho}>
            {who.map((c) => (
              <button
                key={c.id}
                type="button"
                role="menuitem"
                className="row"
                data-cm-item=""
                data-studio-for={c.id}
                {...tipAttrs({ name: c.name, say: W.studioWhoTip(c.name) })}
                onClick={() => {
                  close();
                  run(c);
                }}
              >
                <ModelPhoto c={c} size={20} />
                <span className="n">{c.name}</span>
              </button>
            ))}
          </div>
        ),
      };
    };
    const noun: Noun = place.kind === "all" ? "outfit" : "picture";
    const list: ContextMenuItem[] = [];
    for (const r of rows) {
      const base = { type: "row" as const, key: r.key, label: r.label, tip: { name: r.label, say: r.tip }, danger: r.danger, off: r.off ?? null, data: { "data-cm": r.key } };
      switch (r.key) {
        case "sep":
          if (list.length) list.push({ type: "sep", key: "sep" }); // RD5d: never a separator with nothing above it
          break;
        case "view":
          list.push({ ...base, onRun: () => one && o.view(one) });
          break;
        case "studio-use":
        case "studio-extract": {
          const row = studioRow(r.key, r.label, r.tip);
          if (row) list.push(row);
          break;
        }
        case "clean":
          list.push({ ...base, onRun: () => clean && o.onClean(clean.ids, req.host) });
          break;
        case "see-extracted":
          list.push({ ...base, onRun: () => one && o.seeExtracted(one) });
          break;
        case "assign":
          if (req.host.openAssign) list.push({ ...base, onRun: () => req.host.openAssign?.(req.ids) });
          break;
        case "remove-from":
          list.push({
            ...base,
            section: (
              <RemoveFromPicker
                pics={pics}
                roster={roster}
                busy={o.ops.busy}
                onGo={(models) => {
                  close();
                  void o.ops.removeFrom(pics, models, noun, req.host.dropSel);
                }}
              />
            ),
          });
          break;
        case "remove-her":
          if (herOf) list.push({ ...base, icon: <ModelPhoto c={herOf} size={16} />, onRun: () => void o.ops.removeFrom(pics, [herOf], noun, req.host.dropSel) });
          break;
        case "move-to":
          if (req.host.openMove) list.push({ ...base, onRun: () => req.host.openMove?.(req.ids) });
          break;
        case "rename":
          list.push({ ...base, onRun: () => one && o.detail.rename(one) });
          break;
        case "delete": {
          const step = deleteStep(its.length, armed);
          list.push({
            ...base,
            keepOpen: !step.run,
            onRun: () => {
              if (!step.run) return setArmed(true);
              void o.ops.trash(req.ids, req.host.dropSel);
            },
          });
          break;
        }
      }
    }
    const st = statusOf(pics);
    node = (
      <ContextMenu
        at={req}
        onClose={close}
        label={W.menuLabel}
        className="libp-asmenu"
        header={
          <>
            <span className="n">{W.header(its.length, one ? librarySlug(one) : "")}</span>
            {st && <span className="ctx-st">{st === "clean" ? "Clean" : st === "raw" ? "Raw" : "Done"}</span>}
          </>
        }
        items={list}
      />
    );
  }
  return { open, close, node, active: !!o.place };
}
