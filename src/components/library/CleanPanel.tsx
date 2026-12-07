"use client";

// RD2b (2026-12-07, Adam) — Clean outfits: the panel and the page's one shared hook.
//   useCleanBatches(lib)  GET /api/wardrobe/clean-batch/active once on the page's arrival, then every 4 s ONLY while a
//                         picture is queued / running / saving (and a few beats after a launch, until the server lists it);
//                         a picture turning done → the Library read again (its data swapped in place — no flash) and the
//                         raw ↔ outfit pairs dropped. It gives each picture's state (the tiles' badges, the detail), the
//                         header's progress line, `open` (the panel) and `retry` (one failed photo again, the same engine
//                         and destination, no panel).
//   CleanPanel            the Library's dialog (.rs-modal-ov › .rs-dialog: a centred card on desktop, the bottom sheet on
//                         the phone): the template's name · the engine (the Studio's own picker, image models that take a
//                         picture; default = the dry run's) · Save to (from her Raw: her Clean and its folders; from All
//                         outfits: "Each model's Clean" or one model + folder) · the price "N × $u = $total" (the dry run)
//                         · the photos left out and why · Cancel / "Clean N outfits · $total". A changed engine asks the
//                         price again; an answer for an older question is dropped. Esc closes it (a menu inside first).
//                         RD2c: under the engine, « Quality » — the engine's resolution choices (1K · 2K · 4K) with each
//                         one's price, 2K unless picked (the server's default), the last pick kept per engine (browser
//                         storage); a pick asks the price again; hidden when the engine has no choice. The launch and a
//                         Retry send the settings the price was for.
// The rules: cleanBatchModel.ts; the server: src/app/api/wardrobe/clean-batch (another slice). Never a native dialog.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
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
  cleanPollWait,
  cleanProgressOf,
  cleanResAskOf,
  cleanResKeyOf,
  cleanStatesOf,
  isCleaning,
  newlySettled,
  priceLineOf,
  quoteKeyOf,
  resChoiceOf,
  usd,
  type CleanActive,
  type CleanBatchRow,
  type CleanDestination,
  type CleanItem,
  type CleanLaunch,
  type CleanQuote,
  type CleanSettings,
  type CleanState,
} from "./cleanBatchModel";

// the Studio's engine picker, loaded with the panel only (its menu's styles too)
const EnginePicker = dynamic(() => import("@/components/studio/play/EnginePicker"), { ssr: false, loading: () => <span className="libp-cbwait" aria-hidden="true" /> });

/** after a launch, the poll keeps going this long even before the server lists the new pictures */
const LAUNCH_GRACE_MS = 12_000;

/** each launch's engine, destination and RD2c settings, by batch — a Retry uses the same (kept for the tab's life) */
type LaunchParams = { model: string | null; destination: CleanDestination; settings?: CleanSettings | null };
const PARAMS_KEY = "lib:clean-batch-params";
const launchParams = new Map<string, LaunchParams>();
function paramsOf(batch: string): LaunchParams | null {
  if (!launchParams.size && typeof sessionStorage !== "undefined") {
    try {
      for (const [k, v] of Object.entries(JSON.parse(sessionStorage.getItem(PARAMS_KEY) ?? "{}") as Record<string, LaunchParams>)) launchParams.set(k, v);
    } catch {}
  }
  return launchParams.get(batch) ?? null;
}
/** RD2c: the resolution picked last for an engine (its setting and value), kept in the browser */
type ResPick = { field: string; value: string | number | boolean };
function readResPick(model: string): ResPick | null {
  try {
    const v = JSON.parse(localStorage.getItem(cleanResKeyOf(model)) ?? "null") as Partial<ResPick> | null;
    return v && typeof v.field === "string" && (typeof v.value === "string" || typeof v.value === "number" || typeof v.value === "boolean") ? { field: v.field, value: v.value } : null;
  } catch {
    return null;
  }
}
function keepResPick(model: string, r: ResPick | null) {
  try {
    if (r) localStorage.setItem(cleanResKeyOf(model), JSON.stringify(r));
    else localStorage.removeItem(cleanResKeyOf(model));
  } catch {}
}

function keepParams(batch: string, p: LaunchParams) {
  launchParams.set(batch, p);
  try {
    sessionStorage.setItem(PARAMS_KEY, JSON.stringify(Object.fromEntries([...launchParams].slice(-50))));
  } catch {}
}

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
        setActive(a);
        setPending((p) => {
          if (!p.size) return p;
          const n = new Map([...p].filter(([id]) => !states.has(id) && Date.now() < until.current));
          return n.size === p.size ? p : n;
        });
        if (settled.done.length) {
          // the cleaned raws moved to Done and their outfits arrived in Clean: the Library read again (swapped in place)
          invalidate(OUTFIT_PAIRS_KEY);
          void libNow.current.refresh(true);
        }
      }
      const wait = cleanPollWait({ answered: !!a, busy, grace: Date.now() < until.current, failed });
      if (wait !== null) timer = window.setTimeout(() => void loop(), wait);
    };
    void loop();
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [kick]);

  const states = useMemo(() => cleanStatesOf(active?.items ?? []), [active]);
  const stateOf = useCallback(
    (id: string): CleanItem | null => states.get(id) ?? (pending.has(id) ? { item_id: id, state: "queued", run_id: null, batch_id: pending.get(id)! } : null),
    [states, pending],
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
  const launched = useCallback((r: CleanLaunch, ids: readonly string[], p: LaunchParams) => {
    keepParams(r.batch_id, p);
    const skipped = new Set(r.skipped.map((s) => s.id));
    setPending((m) => {
      const n = new Map(m);
      for (const id of ids) if (!skipped.has(id)) n.set(id, r.batch_id);
      return n;
    });
    until.current = Date.now() + LAUNCH_GRACE_MS;
    setKick((k) => k + 1);
  }, []);

  /** one failed photo again — the same engine and destination as its batch, no panel */
  const retry = useCallback(
    async (id: string) => {
      const st = states.get(id);
      const p = (st && paramsOf(st.batch_id)) ?? { model: null, destination: null };
      const key = `clean-retry-${id}`;
      toast({ key, kind: "ok", sticky: true, title: CLEAN_WORDS.retried });
      const r = await postClean<CleanLaunch>({ item_ids: [id], model: p.model ?? undefined, destination: p.destination, ...(p.settings ? { settings: p.settings } : {}) });
      if (!r.ok) {
        toast({ key, kind: "err", title: r.title, detail: r.detail ?? undefined });
        return;
      }
      toast({ key, kind: "ok", title: CLEAN_WORDS.launched(r.body.count) });
      launched(r.body, [id], p);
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
      onLaunched={(r, ids, p) => {
        setPanel(null);
        panel.onLaunched?.();
        toast({ kind: "ok", title: CLEAN_WORDS.launched(r.count), detail: CLEAN_WORDS.launchedDetail });
        launched(r, ids, p);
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

function CleanPanel({ ids, her, items, rows, roster, onClose, onLaunched }: {
  ids: readonly string[];
  her: LibCharacter | null;
  items: readonly WardrobeItem[];
  rows: readonly WardrobeFolderRow[];
  roster: readonly LibCharacter[];
  onClose: () => void;
  onLaunched: (r: CleanLaunch, ids: readonly string[], p: LaunchParams) => void;
}) {
  // the engine: null = the template's own (the dry run names it, then it is shown and kept)
  const [model, setModel] = useState<string | null>(null);
  // RD2c: the resolution picked (null = the server's 2K)
  const [res, setRes] = useState<ResPick | null>(null);
  const [dest, setDest] = useState<CleanDestination>(her ? { character_id: her.id } : null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [menu, setMenu] = useState(false);
  const [going, setGoing] = useState(false);
  const [goErr, setGoErr] = useState<{ title: string; detail: string | null } | null>(null);
  const seq = useRef(0);
  const resWord = res ? `${res.field}=${String(res.value)}` : null;
  const key = quoteKeyOf(ids, model, resWord);
  const asking = answer?.key !== key;
  const q = asking ? null : answer?.q ?? null;
  // the Quality row: this answer's choices — while a new price is asked, the last answer's for the same engine
  const lastQ = answer?.q ?? null;
  const shownRes = (q ?? (lastQ && lastQ.model === model ? lastQ : null))?.resolution ?? null;
  const resOn = shownRes ? (res && res.field === shownRes.field ? res.value : shownRes.value) : null;
  const err = goErr ?? (asking ? null : answer?.err ?? null);

  // the Studio picker's styles (the Library page does not load them)
  useEffect(() => {
    void import("@/components/blueprints/blueprints.css");
    void import("@/components/studio/play/enginePicker.css");
  }, []);

  // the price: a dry run for these photos and this engine — an answer to an older question is dropped
  useEffect(() => {
    const my = ++seq.current;
    const settings = res ? { [res.field]: res.value } : undefined;
    void postClean<CleanQuote>({ item_ids: [...ids], model: model ?? undefined, destination: dest, ...(settings ? { settings } : {}), dry_run: true }).then((r) => {
      if (my !== seq.current) return;
      if (!r.ok) {
        // a kept pick this engine no longer takes: forgotten, the price asked again at its 2K
        if (r.status === 400 && res && model) {
          keepResPick(model, null);
          setRes(null);
          return;
        }
        setAnswer({ key: quoteKeyOf(ids, model, resWord), q: null, err: { title: r.title, detail: r.detail } });
        return;
      }
      const m = model ?? r.body.model ?? null;
      if (model === null && m) {
        setModel(m);
        // the template's engine: its kept pick, when it is one of its choices and not the one just priced
        const kept = readResPick(m);
        const ask = kept ? cleanResAskOf(r.body.resolution, kept.value) : null;
        if (kept && ask && kept.field in ask && String(kept.value) !== String(r.body.resolution?.value)) setRes(kept);
      }
      setAnswer({ key: quoteKeyOf(ids, m, resWord), q: r.body, err: null });
    });
    // the key holds the ids and the engine
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // Esc: the Save to menu first, the engine's menu owns its own, then the panel
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || escClearsField(e)) return;
      if (menu) {
        e.preventDefault();
        setMenu(false);
        return;
      }
      if (document.querySelector(".vp-pop")) return;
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
    const settings = q.settings && Object.keys(q.settings).length ? q.settings : null;
    const r = await postClean<CleanLaunch>({ item_ids: [...ids], model: model ?? q.model, template_id: q.template.id, destination: dest, ...(settings ? { settings } : {}) });
    setGoing(false);
    if (!r.ok) {
      setGoErr({ title: r.title, detail: r.detail });
      return;
    }
    onLaunched(r.body, ids, { model: model ?? q.model, destination: dest, settings });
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
          <span className="k">{CLEAN_WORDS.template}</span>
          <span className={cls("v", !q && "faint")} data-clean-template={q?.template.id ?? ""}>
            {q ? q.template.name : asking ? <span className="libp-cbwait" aria-hidden="true" /> : "—"}
          </span>
          {/* the engine: the Studio's picker spans the row (its trigger says "Engine" over the model's name) */}
          <span className="v eng" data-clean-engine={model ?? ""}>
            {model ? <EnginePicker kind="image" modelsOnly task="image-to-image" label={CLEAN_WORDS.engine} value={model} onPick={(id) => {
                  if (id === model) return;
                  setGoErr(null);
                  setModel(id);
                  setRes(readResPick(id));
                }} /> : <span className="libp-cbwait eng" aria-hidden="true" />}
          </span>
          {shownRes && (
            <>
              <span className="k" {...tipAttrs({ name: CLEAN_WORDS.quality, say: CLEAN_WORDS.qualityTip })}>{CLEAN_WORDS.quality}</span>
              <span className="v libp-cbres" role="radiogroup" aria-label={CLEAN_WORDS.quality} data-clean-res={String(resOn)} {...tipAttrs({ name: CLEAN_WORDS.quality, say: CLEAN_WORDS.qualityTip })}>
                {shownRes.options.map((o) => {
                  const w = resChoiceOf(o);
                  const on = String(o.value) === String(resOn);
                  return (
                    <button
                      key={String(o.value)}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      className={cls("lib-btn", on && "on")}
                      disabled={going}
                      data-clean-res-opt={o.label}
                      {...tipAttrs({ name: `${CLEAN_WORDS.quality} ${o.label}`, say: CLEAN_WORDS.qualityOptTip(o.label, o.title, w.price) })}
                      onClick={() => {
                        if (on || !model) return;
                        const pick = { field: shownRes.field, value: o.value };
                        setGoErr(null);
                        setRes(pick);
                        keepResPick(model, pick);
                      }}
                    >
                      <span className="l">{w.label}</span>
                      {w.price && <span className="p tnum">{w.price}</span>}
                    </button>
                  );
                })}
              </span>
            </>
          )}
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
          <span className="v tnum" data-clean-price={q ? q.total_usd : ""}>
            {q ? priceLineOf(q) : asking ? CLEAN_WORDS.asking : "—"}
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
