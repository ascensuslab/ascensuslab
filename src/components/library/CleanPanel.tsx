"use client";

// RD2b (2026-12-07, Adam) — Clean outfits: the panel and the page's one shared hook.
//   useCleanBatches(lib)  GET /api/wardrobe/clean-batch/active once on the page's arrival, then every 4 s ONLY while a
//                         picture is queued / running / saving (and a few beats after a launch, until the server lists it);
//                         a picture turning done → the Library read again (its data swapped in place — no flash) and the
//                         raw ↔ outfit pairs dropped. It gives each picture's state (the tiles' badges, the detail), the
//                         header's progress line, `open` (the panel) and `retry` (one failed photo again, the same engine
//                         and destination, no panel).
//   CleanPanel            the Library's dialog (.rs-modal-ov › .rs-dialog: a centred card on desktop, the bottom sheet on
//                         the phone): the template pair (« Outfit · Front » / « Outfit · Front + back »; the reader picks
//                         one per photo) · the engines (Seedream 5.5 Edit, GPT Image 2.6 for a micro bottom that came out
//                         longer) · Save to (from her Raw: her Clean and its folders; from All outfits: "Each model's
//                         Clean" or one model + folder) · the price "≈ $u per photo, up to $max with a retry" (the dry run)
//                         · the photos left out and why · Cancel / "Clean N outfits · $total". An answer for an older
//                         question is dropped. Esc closes it (the Save to menu first).
//                         OC1 (2026-12-07, Adam): no engine picker and no Quality row any more — the server decides the
//                         template and the engine per photo (src/lib/recipes/outfitClean.ts); the launch and a Retry send
//                         the photos and the destination only.
// The rules: cleanBatchModel.ts; the server: src/app/api/wardrobe/clean-batch (another slice). Never a native dialog.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Button from "@/components/ui/Button";
import { toast } from "@/components/ui/feedback";
import { tipAttrs } from "@/components/ui/HoverTips";
import { invalidate } from "@/lib/clientCache";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { OUTFIT_PAIRS_KEY, folderLeaf, librarySlug, type WardrobeFolderRow, type WardrobeItem } from "@/lib/wardrobe";
import { ModelPhoto, ModelSearchField, NoModelMatch, escClearsField, useMenuModels } from "./ModelList";
import { Ic, cls, type LibraryData } from "./LibraryBody";
import { herFolders, type LibCharacter } from "./libraryModel";
import { fetchCleanActive, postClean } from "./cleanBatch";
import {
  CLEAN_SKIP_WORDS,
  CLEAN_WORDS,
  filedAlreadyClean,
  cleanPairNamesOf,
  cleanPollWait,
  settleReadOf,
  cleanProgressOf,
  cleanStatesOf,
  cleanUnitLineOf,
  isCleaning,
  newlySettled,
  quoteKeyOf,
  usd,
  type CleanActive,
  type CleanBatchRow,
  type CleanDestination,
  type CleanItem,
  type CleanLaunch,
  type CleanQuote,
  type CleanState,
} from "./cleanBatchModel";

/** after a launch, the poll keeps going this long even before the server lists the new pictures */
const LAUNCH_GRACE_MS = 12_000;

/** OP5b (LIB-7): a Retry sends the failed run's id; the server reuses its photo and destination (the tab keeps nothing) */
type LaunchParams = { destination: CleanDestination };

/** the next poll waits for the tab to be visible again (LIB-4): no poll in a hidden tab, one on return */
function whenVisible(fn: () => void): () => void {
  if (typeof document === "undefined" || document.visibilityState === "visible") {
    fn();
    return () => {};
  }
  const on = () => {
    if (document.visibilityState !== "visible") return;
    document.removeEventListener("visibilitychange", on);
    fn();
  };
  document.addEventListener("visibilitychange", on);
  return () => document.removeEventListener("visibilitychange", on);
}

/** the same answer as the last one (LIB-4: keep the object, so nothing downstream re-renders) */
const sameActive = (a: CleanActive | null, b: CleanActive): boolean => !!a && JSON.stringify(a) === JSON.stringify(b);

/** what opens the panel: the photos, and her (from her Raw: her Clean) or null (All outfits: each model's Clean) */
export type CleanOpen = { ids: readonly string[]; her: LibCharacter | null; onLaunched?: () => void };

export function useCleanBatches(lib: LibraryData) {
  const [active, setActive] = useState<CleanActive | null>(null);
  // the pictures just launched, until /active lists them (item → batch): shown as queued at once
  const [pending, setPending] = useState<ReadonlyMap<string, string>>(new Map());
  const pendingNow = useRef<ReadonlyMap<string, string>>(pending);
  const [kick, setKick] = useState(0);
  const [panel, setPanel] = useState<CleanOpen | null>(null);
  const prev = useRef<Map<string, CleanState>>(new Map());
  const until = useRef(0);
  // OP10 (LIB-4): photos settled since the Library was last read again, and when that was
  const readOwed = useRef(false);
  const readAt = useRef(0);
  const libNow = useRef(lib);
  useEffect(() => {
    libNow.current = lib;
    pendingNow.current = pending;
  });

  // the poll: once now (and after each launch), then every 4 s while something is on its way; stops otherwise. A read
  // that fails stops nothing (cleanPollWait): the last answer's picture stays and the poll asks again
  useEffect(() => {
    let live = true;
    let timer: number | undefined;
    let unwait = () => {};
    let failed = 0;
    const loop = async () => {
      const a = await fetchCleanActive();
      if (!live) return;
      failed = a ? 0 : failed + 1;
      // on its way: this answer's states — or, the read having failed, the last answer's and the launches not listed yet
      let busy = [...prev.current.values()].some(isCleaning) || pendingNow.current.size > 0;
      if (a) {
        const states = cleanStatesOf(a.items);
        const was = new Map(prev.current);
        for (const id of pendingNow.current.keys()) if (!was.has(id)) was.set(id, "queued");
        const settled = newlySettled(was, [...states.values()]);
        prev.current = new Map([...states].map(([id, it]) => [id, it.state]));
        busy = [...states.values()].some((it) => isCleaning(it.state));
        // OP5b (LIB-4): the same answer keeps the same object — the page does not re-render every 4 s for nothing
        setActive((old) => (sameActive(old, a) ? old : a));
        setPending((p) => {
          if (!p.size) return p;
          const n = new Map([...p].filter(([id]) => !states.has(id) && Date.now() < until.current));
          return n.size === p.size ? p : n;
        });
        // the cleaned raws moved to Done and their outfits arrived in Clean: the Library read again (swapped in place) —
        // OP10 (LIB-4): at most once per SETTLE_READ_MS while the batch runs, and once when it ends (settleReadOf)
        const r = settleReadOf({ owed: readOwed.current, settled: settled.done.length, busy, lastAt: readAt.current, now: Date.now() });
        readOwed.current = r.owed;
        if (r.read) {
          readAt.current = Date.now();
          invalidate(OUTFIT_PAIRS_KEY);
          void libNow.current.refresh(true);
        }
      }
      const wait = cleanPollWait({ answered: !!a, busy, grace: Date.now() < until.current, failed });
      // OP5b (LIB-4): no poll in a hidden tab — the next one waits for the tab to come back, then runs at once
      if (wait !== null)
        timer = window.setTimeout(() => {
          unwait = whenVisible(() => void loop());
        }, wait);
    };
    void loop();
    return () => {
      live = false;
      window.clearTimeout(timer);
      unwait();
    };
  }, [kick]);

  const states = useMemo(() => cleanStatesOf(active?.items ?? []), [active]);
  // OC1: a saved outfit whose check could not answer — its Clean picture shows "Not checked" too (not only its raw);
  // OC2: likewise a saved outfit kept for review ("To check")
  const unchecked = useMemo(() => {
    const m = new Map<string, CleanItem>();
    for (const it of states.values()) if (it.state === "done" && (it.checked === false || it.review === true)) for (const c of it.clean_item_ids ?? []) m.set(c, it);
    return m;
  }, [states]);
  const stateOf = useCallback(
    (id: string): CleanItem | null =>
      states.get(id) ?? (pending.has(id) ? { item_id: id, state: "queued", run_id: null, batch_id: pending.get(id)! } : unchecked.get(id) ?? null),
    [states, pending, unchecked],
  );
  const progress = useMemo(() => {
    const rows: CleanBatchRow[] = [...(active?.batches ?? [])];
    const listed = new Set(rows.map((b) => b.batch_id));
    const waiting = new Map<string, number>();
    for (const b of pending.values()) if (!listed.has(b)) waiting.set(b, (waiting.get(b) ?? 0) + 1);
    for (const [b, n] of waiting) rows.push({ batch_id: b, total: n, done: 0, failed: 0, created_at: "" });
    return cleanProgressOf(rows);
  }, [active, pending]);

  /** a launch answered: its pictures queued at once, the poll on */
  const launched = useCallback((r: CleanLaunch, ids: readonly string[]) => {
    const skipped = new Set(r.skipped.map((s) => s.id));
    setPending((m) => {
      const n = new Map(m);
      for (const id of ids) if (!skipped.has(id)) n.set(id, r.batch_id);
      return n;
    });
    until.current = Date.now() + LAUNCH_GRACE_MS;
    setKick((k) => k + 1);
  }, []);

  /** one failed photo again — OP5b (LIB-7): by reference (the failed run's id: the server reuses its photo and destination,
   *  whatever this tab remembers); a second press while one is on its way is ignored */
  const retrying = useRef(new Set<string>());
  const retry = useCallback(
    async (id: string) => {
      const st = states.get(id);
      if (!st?.run_id || retrying.current.has(id)) return;
      retrying.current.add(id);
      const key = `clean-retry-${id}`;
      try {
        toast({ key, kind: "ok", sticky: true, title: CLEAN_WORDS.retried });
        const r = await postClean<CleanLaunch>({ retry_of: st.run_id, batch_id: crypto.randomUUID() });
        if (!r.ok) {
          toast({ key, kind: "err", title: r.title, detail: r.detail ?? undefined });
          return;
        }
        toast({ key, kind: "ok", title: CLEAN_WORDS.launched(r.body.count || 1) });
        launched(r.body, [id]);
      } finally {
        retrying.current.delete(id);
      }
    },
    [states, launched],
  );

  const items = lib.data?.items;
  const rows = lib.data?.folders;
  const node: ReactNode = panel ? (
    <CleanPanel
      key={panel.ids.join(",")}
      ids={panel.ids}
      her={panel.her}
      items={items ?? []}
      rows={rows ?? []}
      roster={lib.roster}
      onClose={() => setPanel(null)}
      // RS1: photos the Raw sort found already clean were filed in Clean by the server — the Library read again
      onFiled={() => void lib.refresh(true)}
      onLaunched={(r, ids) => {
        setPanel(null);
        panel.onLaunched?.();
        toast({ kind: "ok", title: CLEAN_WORDS.launched(r.count || ids.length), detail: CLEAN_WORDS.launchedDetail });
        launched(r, ids);
      }}
    />
  ) : null;

  return { stateOf, progress, open: setPanel, retry: (id: string) => void retry(id), panel: node };
}
export type CleanBatches = ReturnType<typeof useCleanBatches>;

/** "Anna › Clean" · "Anna › Clean › gym girl" · "Each model's Clean" */
function destWords(d: CleanDestination, roster: readonly LibCharacter[]): string {
  if (!d) return CLEAN_WORDS.eachClean;
  const name = roster.find((c) => c.id === d.character_id)?.name ?? "";
  return [name, CLEAN_WORDS.clean, ...(d.clean_path && d.clean_path !== "clean" ? [folderLeaf(d.clean_path)] : [])].filter(Boolean).join(" › ");
}
const sameDest = (a: CleanDestination, b: CleanDestination) => (a?.character_id ?? null) === (b?.character_id ?? null) && (a?.clean_path ?? "clean") === (b?.clean_path ?? "clean");

type Answer = { key: string; q: CleanQuote | null; err: { title: string; detail: string | null } | null };

function CleanPanel({ ids, her, items, rows, roster, onClose, onFiled, onLaunched }: {
  ids: readonly string[];
  her: LibCharacter | null;
  items: readonly WardrobeItem[];
  rows: readonly WardrobeFolderRow[];
  roster: readonly LibCharacter[];
  onClose: () => void;
  /** RS1: the server filed some photos in Clean (skipped already_clean) */
  onFiled: () => void;
  onLaunched: (r: CleanLaunch, ids: readonly string[], p: LaunchParams) => void;
}) {
  const [dest, setDest] = useState<CleanDestination>(her ? { character_id: her.id } : null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [menu, setMenu] = useState(false);
  const [going, setGoing] = useState(false);
  // OP5b: the batch id of this press (kept after a failed send, so pressing again after a lost answer meets its own row)
  const pressId = useRef<string | null>(null);
  const [goErr, setGoErr] = useState<{ title: string; detail: string | null } | null>(null);
  const seq = useRef(0);
  // OC1: the price depends on the photos only (the server picks the template and the engine per photo)
  const key = quoteKeyOf(ids, null);
  const asking = answer?.key !== key;
  const q = asking ? null : answer?.q ?? null;
  const err = goErr ?? (asking ? null : answer?.err ?? null);
  const pair = q ? cleanPairNamesOf(q) : null;

  // the price: a dry run for these photos — an answer to an older question is dropped
  useEffect(() => {
    const my = ++seq.current;
    void postClean<CleanQuote>({ item_ids: [...ids], destination: dest, dry_run: true }).then((r) => {
      if (my !== seq.current) return;
      setAnswer({ key, q: r.ok ? r.body : null, err: r.ok ? null : { title: r.title, detail: r.detail } });
      if (r.ok && filedAlreadyClean(r.body.skipped)) onFiled();
    });
    // the key holds the ids
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // Esc: the Save to menu first, then the panel
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || escClearsField(e)) return;
      if (menu) {
        e.preventDefault();
        setMenu(false);
        return;
      }
      e.preventDefault();
      if (!going) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menu, going, onClose]);

  async function go() {
    if (!q || !q.count || going || asking) return;
    setGoing(true);
    setGoErr(null);
    // OP5b: one batch id per press — the same press arriving twice is answered 409 by the database, never a second batch
    const r = await postClean<CleanLaunch>({ item_ids: [...ids], destination: dest, batch_id: (pressId.current ??= crypto.randomUUID()) });
    setGoing(false);
    if (!r.ok) {
      setGoErr({ title: r.title, detail: r.detail });
      return;
    }
    pressId.current = null;
    if (filedAlreadyClean(r.body.skipped)) onFiled();
    onLaunched(r.body, ids, { destination: dest });
  }

  // Save to's choices: her Clean and its folders (from her Raw); or each model's Clean, then each model + her folders
  const models = her ? [her] : roster.filter((c) => !!c.id);
  // RD4: the chosen model first (the order taken when the menu opens), then by name; « Search models » past 8
  const destList = useMenuModels(menu, models, dest ? [dest.character_id] : []);
  const choices: { d: CleanDestination; c: LibCharacter | null; sub: boolean }[] = [
    ...(her || destList.q.trim() ? [] : [{ d: null as CleanDestination, c: null, sub: false }]),
    ...destList.list.flatMap((c) => [
      { d: { character_id: c.id } as CleanDestination, c, sub: false },
      ...herFolders(items, rows, c)
        .filter((p) => p.startsWith("clean/"))
        .map((p) => ({ d: { character_id: c.id, clean_path: p } as CleanDestination, c, sub: true })),
    ]),
  ];
  const itemOf = (id: string) => items.find((x) => x.id === id);
  const n = q?.count ?? ids.length;
  const title = CLEAN_WORDS.title(n);
  const goLabel = q ? (q.count ? CLEAN_WORDS.go(q.count, usd(q.total_usd)) : CLEAN_WORDS.goNone) : CLEAN_WORDS.title(ids.length);

  return (
    <div className="rs-modal-ov libp-cbov" onClick={() => !going && onClose()}>
      <div className="rs-dialog libp-cbdlg" role="dialog" aria-modal="true" aria-label={title} data-clean-panel="" onClick={(e) => e.stopPropagation()}>
        <h3>{title}</h3>
        <div className="libp-cbkv">
          <span className="k">{pair && pair.length === 1 ? CLEAN_WORDS.template : CLEAN_WORDS.templates}</span>
          <span
            className={cls("v wrap", !q && "faint")}
            data-clean-template={q?.template.id ?? ""}
            data-clean-templates={q?.templates ? `${q.templates.front.id}:${q.templates.frontBack.id}` : ""}
            {...(pair ? tipAttrs({ name: pair.join(" / "), say: pair.length === 1 ? CLEAN_WORDS.templateOneTip : CLEAN_WORDS.templatesTip }) : {})}
          >
            {pair ? pair.join(" / ") : asking ? <span className="libp-cbwait" aria-hidden="true" /> : "—"}
          </span>
          <span className="k">{CLEAN_WORDS.engine}</span>
          <span className="v wrap" data-clean-engine="" {...tipAttrs({ name: CLEAN_WORDS.engine, say: CLEAN_WORDS.engineTip })}>
            {CLEAN_WORDS.engineLine}
          </span>
          <span className="k">{CLEAN_WORDS.saveTo}</span>
          <span className="v libp-cbdest">
            <button
              type="button"
              className={cls("lib-btn", menu && "on")}
              aria-haspopup="menu"
              aria-expanded={menu}
              data-clean-dest={dest ? `${dest.character_id}:${dest.clean_path ?? "clean"}` : "each"}
              {...tipAttrs({ name: CLEAN_WORDS.saveTo, say: CLEAN_WORDS.pickDest })}
              onClick={() => setMenu(!menu)}
            >
              {dest && models.find((c) => c.id === dest.character_id) && <ModelPhoto c={models.find((c) => c.id === dest.character_id)!} size={16} />}
              <span className="n">{destWords(dest, roster)}</span>
              {Ic.chev()}
            </button>
            {menu && (
              <>
                <button type="button" className="lib-menu-scrim" aria-label={CLEAN_WORDS.cancel} onClick={() => setMenu(false)} />
                <div className="lib-menu hl-pop libp-amenu libp-cbmenu" role="menu" aria-label={CLEAN_WORDS.saveTo}>
                  {destList.search && <ModelSearchField q={destList.q} onQ={destList.setQ} />}
                  <div className="ml-rows">
                  {choices.map(({ d, c, sub }) => {
                    const on = sameDest(d, dest);
                    const words = destWords(d, roster);
                    return (
                      <button
                        key={d ? `${d.character_id}:${d.clean_path ?? "clean"}` : "each"}
                        type="button"
                        role="menuitemradio"
                        aria-checked={on}
                        className={cls("row", sub && "sub", on && "on")}
                        data-clean-dest-row={d ? `${d.character_id}:${d.clean_path ?? "clean"}` : "each"}
                        {...tipAttrs({ name: words, say: d ? CLEAN_WORDS.destRowTip(words) : CLEAN_WORDS.eachCleanTip })}
                        onClick={() => {
                          setDest(d);
                          setMenu(false);
                        }}
                      >
                        {sub ? Ic.folder() : c ? <ModelPhoto c={c} size={20} /> : Ic.folder()}
                        <span className="n">{sub && d?.clean_path ? d.clean_path.split("/").slice(1).join(" / ") : c ? `${c.name} › ${CLEAN_WORDS.clean}` : words}</span>
                        {on && <span className="libp-ashas">{Ic.tick(10)}</span>}
                      </button>
                    );
                  })}
                  {destList.none && <NoModelMatch />}
                  </div>
                </div>
              </>
            )}
          </span>
          <span className="k">{CLEAN_WORDS.price}</span>
          <span className="v wrap tnum" data-clean-price={q ? q.total_usd : ""} data-clean-unit={q ? `${q.unit_usd}:${q.unit_max_usd ?? ""}` : ""} {...tipAttrs({ name: CLEAN_WORDS.price, say: CLEAN_WORDS.priceTip })}>
            {q && q.count ? cleanUnitLineOf(q) : asking ? CLEAN_WORDS.asking : "—"}
          </span>
        </div>
        {q && q.skipped.length > 0 && (
          <div className="libp-cbskip" data-clean-skipped={q.skipped.length}>
            <span className="h">{CLEAN_WORDS.skipped(q.skipped.length)}</span>
            <div className="list">
              {q.skipped.map((s) => {
                const it = itemOf(s.id);
                return (
                  <div key={s.id} className="r" data-skip={s.reason}>
                    {it ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={thumbUrl(it.url, 64)} alt="" width={24} height={24} loading="lazy" decoding="async" onError={thumbFallback} />
                    ) : (
                      <span className="ph" aria-hidden="true" />
                    )}
                    <span className="n">{it ? librarySlug(it) : s.id.slice(0, 8)}</span>
                    <span className="why">{CLEAN_SKIP_WORDS[s.reason] ?? s.reason}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {err && (
          <p className="libp-cberr" role="alert" data-clean-error="">
            <b>{err.title}</b>
            {err.detail ? <span>{err.detail}</span> : null}
          </p>
        )}
        <div className="row">
          <Button variant="ghost" size="sm" disabled={going} onClick={onClose} {...tipAttrs({ name: CLEAN_WORDS.cancel, say: CLEAN_WORDS.cancelTip })}>
            {CLEAN_WORDS.cancel}
          </Button>
          <Button
            size="sm"
            disabled={!q || !q.count || asking || going}
            aria-busy={going || asking || undefined}
            data-clean-go={q?.count ?? 0}
            {...tipAttrs({ name: goLabel, say: CLEAN_WORDS.goTip })}
            onClick={() => void go()}
          >
            {going ? CLEAN_WORDS.launching : goLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
