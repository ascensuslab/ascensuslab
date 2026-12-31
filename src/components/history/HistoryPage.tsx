"use client";

// History `/history`: the one page for every run — the workflow runs (the agent's and yours), the old bar rows and the
// old Bulk batches — newest first, Running first, then per day. The title row (60 px): "History" + "22 runs this week ·
// $X spent"; the filters Any workflow · Any character · Any status (28 px outlined, ▾, popovers on the popup glass;
// `?status=running` — the strip's "N running" link — preselects Running). The layout (List → Board → Strips, kept in
// localStorage "rs.history.layout") cycles from the floating control (ViewTools.tsx: the glyph · | · the sound); the
// content keeps 68 px (72 on the phone) at its foot, clear of it. The layouts are HistoryViews.tsx; the data
// useHistoryRuns.ts; the words historyModel.ts. The page scrolls inside the shell's panel, never the window.
// Actions (no retry buttons): Copy run id (a tick for 1.4 s), Download / Download all (the zip helper, the first 50, with a
// toast past that), Open workflow. A done output opens the Panel lightbox (src/components/lightbox — PhoneLightbox below
// 700 px); a failed one's "Failed" opens its run view.
// Phone: "History" is the strip's title (the shell's), a 44 px row under the strip holds the week line and the three
// filters (sideways; each opens a bottom Sheet), and the content scrolls under it in the phone layouts of HistoryViews.tsx.
// Team mode (docs/TEAM.md): the lightbox's last Info row says who started the run ("By | daniel · 5 Nov" — the run's
// started_by, an old bar row's own; whoRowOf).

import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Lightbox from "@/components/lightbox/Lightbox";
import Sheet from "@/components/shell/Sheet";
import { CycleTool, SoundTool, ViewToolsView, VtDivider, useViewTools } from "@/components/shell/ViewTools";
import { useIsPhone } from "@/lib/useIsPhone";
import { peopleNames, whoRowOf } from "@/lib/team";
import { useTeam } from "@/lib/useTeam";
import { toast } from "@/components/ui/feedback";
import { useAmbient } from "@/components/shell/Ambient";
import { downloadUrl } from "@/lib/download";
import { zipFiles } from "@/lib/zip";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { useHistoryRuns } from "@/components/history/useHistoryRuns";
import { useScrollPlace } from "@/lib/ui/useScrollPlace";
import { useBackState } from "@/lib/ui/useBackState";
import { useUrlQuery } from "@/lib/ui/useUrlQuery";
import { useViewerBack } from "@/lib/ui/useViewerBack";
import { noteListLeft } from "@/lib/scrollPlace";
import {
  ACT_COPY,
  HistDrawMore,
  HistoryBoard,
  HistoryList,
  HistoryStrips,
  ICON,
  Icon,
  PhoneHistoryBoard,
  PhoneHistoryList,
  PhoneHistoryStrips,
  type ViewActions,
} from "@/components/history/HistoryViews";
import {
  FILTER_COPY,
  LAYOUT_ICON,
  LAYOUT_KEY,
  LAYOUT_TITLE,
  LAYOUT_TITLE_PHONE,
  PHONE_HISTORY_COPY,
  lbItemsOf,
  NO_FILTERS,
  STATUS_OPTIONS,
  boardDaysOf,
  drawPrefixOf,
  histDrawKeyOf,
  histKeptOf,
  histMoreOf,
  HIST_FILL_STEP,
  HIST_FILL_WAIT_MS,
  type HistDrawn,
  filterLabel,
  filterOptions,
  matchesFilters,
  nextLayout,
  readLayout,
  sectionsOf,
  filtersFromQuery,
  weekMeta,
  zipCapToast,
  zipEntriesOf,
  type HistFilters,
  type HistRun,
  type HistTile,
  type Layout,
} from "@/components/history/historyModel";

export const PAGE_COPY = {
  title: "History",
  loading: "Loading…",
  empty: "No runs yet — run a workflow, or ask the agent.",
  emptySub: "Runs from the agent and yours land here.",
  none: "Nothing matches.",
  clear: "Clear the filters",
} as const;

const COPIED_MS = 1400;

// ── the filter popovers ─────────────────────────────────────────────────────────────────────────────────────────
type Opt = { value: string; label: string; count?: number; avatar?: string | null };
function FilterButton({ label, on, open, onOpen, onPick, opts, any, value }: {
  label: string;
  on: boolean;
  open: boolean;
  onOpen: () => void;
  onPick: (v: string | null) => void;
  opts: Opt[];
  any: string;
  value: string | null;
}) {
  return (
    <span className="hh-fwrap">
      <button type="button" className={`hh-fbtn${on ? " on" : ""}${open ? " open" : ""}`} aria-haspopup="listbox" aria-expanded={open} onClick={onOpen} data-filter={any}>
        {label}
        <Icon d={ICON.down} size={10} stroke={2.4} />
      </button>
      {open && (
        <div className="hh-pop hl-pop" role="listbox" aria-label={any}>
          {[{ value: "", label: any } as Opt, ...opts].map((o) => {
            const sel = (o.value || null) === value;
            return (
              <button key={o.value || "any"} type="button" role="option" aria-selected={sel} className={`hh-popr${sel ? " sel" : ""}`} onClick={() => onPick(o.value || null)}>
                {o.avatar !== undefined &&
                  (o.avatar ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img className="hh-av" src={thumbUrl(o.avatar, 64)} onError={thumbFallback} alt="" />
                  ) : (
                    <span className="hh-av" aria-hidden />
                  ))}
                <span className="n">{o.label}</span>
                {o.count !== undefined && <span className="c num">{o.count}</span>}
                <span className="k" aria-hidden>
                  {sel ? <Icon d={ICON.check} size={12} stroke={2.2} /> : null}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </span>
  );
}

/** the ambient's still: the newest finished output's (the 400 px variant — it is blurred 80 px) */
function ambientOf(runs: readonly HistRun[]): string | null {
  for (const r of runs) for (const t of r.tiles) if (t.state === "done" && t.still) return thumbUrl(t.still, 400);
  return null;
}

function readStoredLayout(): Layout {
  try {
    return readLayout(window.localStorage.getItem(LAYOUT_KEY));
  } catch {
    return "list";
  }
}

export default function HistoryPage() {
  const [query, editQuery] = useUrlQuery();
  const data = useHistoryRuns();
  const [layout, setLayout] = useState<Layout>("list");
  // the stored layout, once mounted (the server render has no storage)
  useEffect(() => {
    const stored = readStoredLayout();
    if (stored !== "list") queueMicrotask(() => setLayout(stored));
  }, []);
  const cycle = () => {
    const n = nextLayout(layout);
    setLayout(n);
    try {
      window.localStorage.setItem(LAYOUT_KEY, n);
    } catch {
      // a private window: the layout lasts the visit
    }
  };

  // BK1: the filters live in the address, so Back finds them (and the strip's "N running" link, ?status=running, is one)
  const filters = useMemo(() => filtersFromQuery(query), [query]);
  // a run's own page goes back to the list as it was left
  useEffect(() => noteListLeft(), [query]);
  const [pop, setPop] = useState<keyof HistFilters | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!pop) return;
    const onDown = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) setPop(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPop(null);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [pop]);

  const all = useMemo(() => data.runs ?? [], [data.runs]);
  // "Today" / "Yesterday" follow the clock (a minute is fine)
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  const shown = useMemo(() => all.filter((r) => matchesFilters(r, filters)), [all, filters]);
  const opts = useMemo(() => filterOptions(all), [all]);
  const sections = useMemo(() => sectionsOf(shown, now), [shown, now]);
  const days = useMemo(() => boardDaysOf(shown, now), [shown, now]);

  // the ambient: the newest finished output's still, fixed for the visit (never a hover)
  const amb = useMemo(() => ambientOf(all), [all]);
  const [ambFixed, setAmbFixed] = useState<string | null>(null);
  if (amb && !ambFixed) setAmbFixed(amb);
  useAmbient(ambFixed);

  // ── expand (List rows, Board cards); an old batch's outputs are read when it opens ──
  // ?run=<id>[&item=c-005] (the ⌘K palette's rows for old bar rows and batches, which have no run view): that row opens
  // expanded, its batch outputs are read, and the item (when named) opens the lightbox
  const qRun = (query.get("run") ?? "").trim().slice(0, 64) || null;
  const qItem = (query.get("item") ?? "").trim().slice(0, 16) || null;
  const [expanded, setExpanded] = useBackState<Set<string>>("history-open", () => new Set(qRun ? [qRun] : []));
  const { loadBatches } = data;
  const onToggle = useCallback(
    (r: HistRun) => {
      setExpanded((s) => {
        const n = new Set(s);
        if (n.has(r.id)) n.delete(r.id);
        else n.add(r.id);
        return n;
      });
      if (r.source === "batch" && !r.tilesComplete) loadBatches([r.id]);
    },
    [loadBatches, setExpanded],
  );
  // Strips shows every output: read the shown batches' own
  const stripBatches = layout === "strips" ? shown.filter((r) => r.source === "batch" && !r.tilesComplete).map((r) => r.id).join(",") : "";
  useEffect(() => {
    if (stripBatches) loadBatches(stripBatches.split(","));
  }, [stripBatches, loadBatches]);
  // the rows open from the start (?run=, or Back to the list): their batches' own too
  const openBatches = all.filter((r) => r.source === "batch" && !r.tilesComplete && (r.id === qRun || expanded.has(r.id))).map((r) => r.id).join(",");
  useEffect(() => {
    if (openBatches) loadBatches(openBatches.split(","));
  }, [openBatches, loadBatches]);

  // ── Copy id ──
  const [copied, setCopied] = useState<string | null>(null);
  const copyT = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (copyT.current) clearTimeout(copyT.current);
  }, []);
  const onCopy = useCallback((r: HistRun) => {
    void navigator.clipboard?.writeText(r.short).catch(() => {});
    setCopied(r.short);
    if (copyT.current) clearTimeout(copyT.current);
    copyT.current = setTimeout(() => setCopied(null), COPIED_MS);
  }, []);

  // ── Download / Download all (the first 50) ──
  const zipping = useRef(false);
  const onDownload = useCallback(async (r: HistRun) => {
    const { files, of } = zipEntriesOf(r);
    if (!files.length || zipping.current) return;
    if (files.length === 1 && of === 1) return void downloadUrl(files[0].url);
    if (of > files.length) toast({ kind: "ok", ...zipCapToast(of) });
    zipping.current = true;
    try {
      // DP1: the zip's progress, its end and any file not fetched are the running-jobs tray's row
      await zipFiles(files, `${r.workflow.replace(/[^\w.-]+/g, "-").replace(/^-|-$/g, "") || "run"}-${r.short}`, { from: `History · ${r.short}` });
    } catch {
      // said on the tray's row
    } finally {
      zipping.current = false;
    }
  }, []);

  // ── the lightbox: the opened run's done outputs ──
  const [lb, setLb] = useState<{ run: string; id: string } | null>(null);
  // ?run=&item=: once that run's outputs are here, the named one opens (state adjusted while rendering, once per URL)
  const [urlOpened, setUrlOpened] = useState<string | null>(null);
  const urlKey = qRun && qItem ? `${qRun}/${qItem}` : null;
  if (urlKey && urlOpened !== urlKey) {
    const r = all.find((x) => x.id === qRun);
    const t = r?.tiles.find((x) => x.key === qItem || x.displayId.endsWith(`/${qItem}`));
    if (t && t.state === "done") {
      setUrlOpened(urlKey);
      setLb({ run: r!.id, id: t.key });
    }
  }
  const lbRun = lb ? all.find((r) => r.id === lb.run) ?? null : null;
  // who started it — the lightbox's last Info row "By | daniel · 5 Nov", team mode only (never on a row or a tile)
  const team = useTeam();
  const people = useMemo(() => peopleNames(team.people), [team.people]);
  const lbBy = lbRun ? whoRowOf(team.mode, lbRun.startedBy, people, lbRun.at) : null;
  const lbItems = useMemo(() => (lbRun ? lbItemsOf(lbRun, lbBy) : []), [lbRun, lbBy]);
  const onOpenTile = useCallback((r: HistRun, t: HistTile) => setLb({ run: r.id, id: t.key }), []);
  // BK1: Back opens it again on the output it was left on (its items are the opened run's, so the page asks, not the
  // Lightbox): "<run>|<output>"
  const lbAt = (k: string) => ({ run: k.slice(0, k.indexOf("|")), id: k.slice(k.indexOf("|") + 1) });
  useViewerBack(
    "history",
    lb ? `${lb.run}|${lb.id}` : null,
    (k) => !!all.find((r) => r.id === lbAt(k).run)?.tiles.some((t) => t.key === lbAt(k).id && t.state === "done"),
    (k) => setLb(lbAt(k)),
  );

  // one object while nothing in it changes: the memoised rows (HistoryViews sameRow) compare its callbacks
  const onDownloadRun = useCallback((r: HistRun) => void onDownload(r), [onDownload]);
  const a: ViewActions = useMemo(() => ({ expanded, copied, onToggle, onCopy, onDownload: onDownloadRun, onOpenTile }), [expanded, copied, onToggle, onCopy, onDownloadRun, onOpenTile]);

  // ── OP11: draw only the rows near the screen (historyModel histKeptOf) — the run the Lightbox shows and the ?run= row
  // always drawn; the groups' heads, the filters, the Lightbox and expand on the whole list. List and Strips only: their
  // sections stack, so a prefix in run order is what is near the screen. The Board's days stand side by side (four to a
  // row; the phone's columns sideways): a prefix would draw one long day and leave the others empty, so the Board draws
  // every day as before and keeps only the memoised cards (a cut across the columns is a later step if its numbers ask) ──
  const windowed = layout !== "board";
  const order = useMemo(() => sections.flatMap((g) => g.runs), [sections]);
  const drawKey = histDrawKeyOf(layout, filters);
  const [drawnKept, setDrawnKept] = useState<HistDrawn | null>(null);
  const must = [lb ? order.findIndex((r) => r.id === lb.run) : -1, qRun ? order.findIndex((r) => r.id === qRun) : -1];
  const drawnNow = histKeptOf(drawnKept, drawKey, must);
  if (drawnNow !== drawnKept) setDrawnKept(drawnNow);
  const drawn = windowed ? Math.min(order.length, drawnNow.n) : order.length;
  const allDrawn = drawn >= order.length;
  const drawnSections = useMemo(() => drawPrefixOf(sections, drawn), [sections, drawn]);
  const orderLen = useRef(0);
  useEffect(() => {
    orderLen.current = order.length;
  });
  const drawMore = useCallback(() => setDrawnKept((k) => (k ? histMoreOf(orderLen.current, k) : k)), [setDrawnKept]);

  const foot = !allDrawn ? (
    <HistDrawMore n={drawn} onMore={drawMore} />
  ) : data.more ? (
    <div className="hh-more">
      <button type="button" className="hh-fbtn" disabled={data.loadingOlder} onClick={data.showOlder}>
        {data.loadingOlder ? ACT_COPY.loadingOlder : ACT_COPY.showOlder}
      </button>
    </div>
  ) : null;

  const filtered = filters.workflow || filters.character || filters.status;

  // the three filters, one definition for both frames
  const pick = (kind: keyof HistFilters, v: string | null) => {
    editQuery((p) => (v ? p.set(kind, v) : p.delete(kind)));
    setPop(null);
  };
  const FILTERS: { kind: keyof HistFilters; any: string; opts: Opt[] }[] = [
    { kind: "workflow", any: FILTER_COPY.workflow, opts: opts.workflows },
    { kind: "character", any: FILTER_COPY.character, opts: opts.characters },
    { kind: "status", any: FILTER_COPY.status, opts: STATUS_OPTIONS.map((o) => ({ value: o.value, label: o.label, count: all.filter((r) => matchesFilters(r, { ...NO_FILTERS, status: o.value })).length })) },
  ];

  // ── the phone ──
  const phone = useIsPhone();
  // KS1: Back to History (from a run's page) lands where it was left, per layout (the desktop page or the phone's scroller)
  const placeRef = useScrollPlace(`history:${phone ? "phone" : "desk"}:${layout}`);
  // OP11: on the desktop the rest of what is loaded is drawn in the background, a step per idle moment (each step arms the
  // next), so one jump to the end (End, a scrollbar drag) reaches Show older and the browser's find sees every row; the end
  // marker stays the fast path. Not on the phone frame (no End key or scrollbar drag; a slow CPU makes the steps rough).
  useEffect(() => {
    if (phone || allDrawn) return;
    const w = window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (h: number) => void };
    const step = () => startTransition(() => setDrawnKept((k) => (k ? histMoreOf(orderLen.current, k, HIST_FILL_STEP) : k)));
    const h = w.requestIdleCallback ? w.requestIdleCallback(step, { timeout: HIST_FILL_WAIT_MS }) : window.setTimeout(step, 60);
    return () => (w.requestIdleCallback && w.cancelIdleCallback ? w.cancelIdleCallback(h) : window.clearTimeout(h));
  }, [phone, drawn, allDrawn, setDrawnKept]);
  // the floating control — the cycling layout glyph · | · the sound (a new element each render is fine: the slot's
  // setter lives in its own context, so this page never re-renders from it)
  useViewTools(
    <ViewToolsView phone={phone}>
      <CycleTool phone={phone} d={LAYOUT_ICON[layout]} label={(phone ? LAYOUT_TITLE_PHONE : LAYOUT_TITLE)[layout]} onCycle={cycle} view={layout} />
      <VtDivider />
      <SoundTool phone={phone} />
    </ViewToolsView>,
  );
  const empty = (
    <>
      {data.error && !data.runs && <div className="hh-empty"><b>{data.error}</b></div>}
      {!data.runs && !data.error && <div className="hh-empty"><b>{PAGE_COPY.loading}</b></div>}
      {data.runs && all.length === 0 && (
        <div className="hh-empty">
          <b>{PAGE_COPY.empty}</b>
          <span>{PAGE_COPY.emptySub}</span>
        </div>
      )}
      {data.runs && all.length > 0 && shown.length === 0 && (
        <div className="hh-empty">
          <b>{PAGE_COPY.none}</b>
          {filtered && (
            <button type="button" className="hh-fbtn" onClick={() => editQuery((p) => (["workflow", "character", "status"] as const).forEach((k) => p.delete(k)))}>
              {PAGE_COPY.clear}
            </button>
          )}
        </div>
      )}
    </>
  );
  const lightbox = <Lightbox items={lbItems} openKey={lb?.id ?? null} onOpen={(k) => setLb(k && lb ? { ...lb, id: k } : null)} />;
  if (phone) {
    const sheet = pop ? FILTERS.find((f) => f.kind === pop) : null;
    return (
      <div className="hp-page" data-history data-phone>
        <div className="hp-bar" data-flush>
          {data.runs && <span className="m num">{weekMeta(all, now)}</span>}
          {FILTERS.map((f) => (
            <button key={f.kind} type="button" className={`hp-fbtn${filters[f.kind] ? " on" : ""}`} onClick={() => setPop(f.kind)} data-filter={f.any}>
              {filterLabel(f.kind, filters, all)}
              <Icon d={ICON.down} size={10} stroke={2.4} />
            </button>
          ))}
          <span className="end" aria-hidden />
        </div>
        <div className="hp-scroll" data-flush ref={placeRef}>
          {empty}
          {shown.length > 0 &&
            (layout === "list" ? (
              <PhoneHistoryList sections={drawnSections} a={a} foot={foot} />
            ) : layout === "board" ? (
              <PhoneHistoryBoard days={days} a={a} foot={foot} />
            ) : (
              <PhoneHistoryStrips sections={drawnSections} a={a} foot={foot} />
            ))}
        </div>
        {sheet && (
          <Sheet title={PHONE_HISTORY_COPY.sheet[sheet.kind]} onClose={() => setPop(null)}>
            <div className="hp-opts" role="listbox" aria-label={sheet.any}>
              {[{ value: "", label: sheet.any } as Opt, ...sheet.opts].map((o) => {
                const sel = (o.value || null) === filters[sheet.kind];
                return (
                  <button key={o.value || "any"} type="button" role="option" aria-selected={sel} className={`hp-opt${sel ? " sel" : ""}`} onClick={() => pick(sheet.kind, o.value || null)}>
                    {o.avatar !== undefined &&
                      (o.avatar ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img className="hh-av" src={thumbUrl(o.avatar, 64)} onError={thumbFallback} alt="" />
                      ) : (
                        <span className="hh-av" aria-hidden />
                      ))}
                    <span className="n">{o.label}</span>
                    {o.count !== undefined && <span className="c num">{o.count}</span>}
                    <span className="k" aria-hidden>
                      {sel ? <Icon d={ICON.check} size={14} stroke={2.2} /> : null}
                    </span>
                  </button>
                );
              })}
            </div>
          </Sheet>
        )}
        {lightbox}
      </div>
    );
  }
  return (
    <div className="hh-page" data-history ref={placeRef}>
      <div className="hh-title" ref={barRef}>
        <span className="t">{PAGE_COPY.title}</span>
        {data.runs && <span className="m">{weekMeta(all, now)}</span>}
        <span className="sp" />
        {FILTERS.map((f) => (
          <FilterButton
            key={f.kind}
            label={filterLabel(f.kind, filters, all)}
            on={!!filters[f.kind]}
            open={pop === f.kind}
            onOpen={() => setPop(pop === f.kind ? null : f.kind)}
            onPick={(v) => pick(f.kind, v)}
            opts={f.opts}
            any={f.any}
            value={filters[f.kind]}
          />
        ))}
      </div>
      {empty}
      {shown.length > 0 &&
        (layout === "list" ? (
          <HistoryList sections={drawnSections} a={a} foot={foot} />
        ) : layout === "board" ? (
          <HistoryBoard days={days} a={a} foot={foot} />
        ) : (
          <HistoryStrips sections={drawnSections} a={a} foot={foot} />
        ))}
      {lightbox}
    </div>
  );
}
