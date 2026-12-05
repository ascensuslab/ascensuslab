"use client";

// Saved › Trash (docs/SAVED.md "Trash"): the outputs the Feed's `Move {n} to Trash` took out, as the Feed's media tiles,
// newest made first. ONE verb, `Restore {n}` (the rows go back into the Feed, their pointers leave the folder), plus
// `Download {n}` (a trashed row still has its files). No empty, no delete — nothing is ever deleted. The view is always in
// Select mode: a click picks its row; a press that moves past 8 px paints (usePaint). The page (SavedPage) places the
// parts this hook answers.

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import FeedGrid from "@/components/feed/FeedGrid";
import { DEFAULT_SIZE, feedItemsOf, lightboxItemsOf, restorableItem, rowIdOf, sectionsOf, selectAllRows, setRow, toggleRow, type FeedRuns, type FeedShape } from "@/components/feed/feedItems";
import { PhoneSelBarFrame, PhoneSelSummaryFrame, SetBarFrame } from "@/components/trending/TrendingSelect";
import { toast } from "@/components/ui/feedback";
import { mergeRows } from "@/lib/jobs";
import { TRASH_COPY, TRASH_ERR } from "@/lib/saved/trashModel";
import { Glyph } from "@/components/saved/SavePicker";
import { outSavesOf } from "@/components/saved/savedView";
import { SavedApiError, readTrash, restoreFromTrash, type TrashRowView } from "@/components/saved/useSaved";
import { PhoneSetCompareButton, PhoneSetDownloadButton, SetCompareButton, SetDownloadButton } from "@/components/saved/SetButtons";
import CompareLightbox from "@/components/lightbox/CompareLightbox";
import { useDownloadSet } from "@/components/feed/useDownloadSet";

const NO_RUNS: FeedRuns = new Map();
const NO_ROWS: ReadonlySet<string> = new Set();
type State = { rows: TrashRowView[] | null; setup: boolean; error: string | null };

export type TrashParts = {
  /** the grid (or the words when there is nothing to show) */
  body: ReactNode;
  /** desktop: the set bar for header row 1 */
  setBar: ReactNode;
  /** phone: the summary line atop the grid */
  phoneSummary: ReactNode;
  /** phone: the bottom action bar */
  phoneBar: ReactNode;
  /** `{n} in Trash` (the rows — as the tree counts them), "" while it loads */
  countText: string;
  reload: () => void;
};

export function useTrashView({ on, phone, shape }: { on: boolean; phone: boolean; shape: FeedShape }): TrashParts {
  const [state, setState] = useState<State>({ rows: null, setup: false, error: null });
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  useEffect(() => {
    if (!on) return;
    let live = true;
    readTrash()
      .then((b) => live && setState({ rows: b.ready === false ? [] : b.rows, setup: b.ready === false, error: null }))
      .catch((e: unknown) => {
        if (!live) return;
        const setup = e instanceof SavedApiError && e.setup;
        setState((s) => ({ rows: setup ? [] : s.rows, setup, error: setup ? null : e instanceof Error ? e.message : String(e) }));
      });
    return () => {
      live = false;
    };
  }, [on, tick]);

  const jobs = useMemo(() => (state.rows ? mergeRows([], state.rows) : []), [state.rows]);
  const items = useMemo(() => feedItemsOf(jobs, NO_RUNS), [jobs]);
  const sections = useMemo(() => sectionsOf(items, "all", 0), [items]);
  const [sel, setSel] = useState<ReadonlySet<string>>(NO_ROWS);
  // SV4: the set in outputs (rows — a swap ×4 is one, as `{n} in Trash` counts them); `files` = the tiles (Download)
  const tiles = useMemo(() => items.map((it) => ({ key: it.key, row: rowIdOf(it), can: restorableItem(it) })), [items]);
  const set = outSavesOf(sel, tiles, tiles);
  // CP1: Compare — the picked outputs (their files) side by side in the Lightbox
  const [comparing, setComparing] = useState(false);
  if (comparing && sel.size === 0) setComparing(false);
  const compareItems = useMemo(() => (sel.size ? lightboxItemsOf(items.filter((it) => it.status === "done" && it.url && sel.has(rowIdOf(it))), items) : []), [sel, items]);
  const [busy, setBusy] = useState(false);
  const off = set.n === 0 || busy;
  const dl = useDownloadSet();
  const download = () => void dl.download(set.rows);

  const restore = async () => {
    const rows = set.rows;
    const n = set.n;
    if (!rows.length || busy) return;
    setBusy(true);
    try {
      await restoreFromTrash(rows);
      setSel(NO_ROWS);
      setState((s) => ({ ...s, rows: (s.rows ?? []).filter((x) => !rows.includes(x.id)) }));
      toast({ kind: "ok", title: TRASH_COPY.restored(n) });
      reload();
    } catch (e) {
      toast({ kind: "err", title: TRASH_COPY.notRestored, detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };
  const onToggle = (key: string) => {
    const it = items.find((x) => x.key === key);
    if (it) setSel((s) => toggleRow(s, it, restorableItem));
  };
  // a paint over an output — its row in or out
  const onPaint = (key: string, value: boolean) => {
    const it = items.find((x) => x.key === key);
    if (it) setSel((s) => setRow(s, it, value, restorableItem));
  };
  const selectAll = () => setSel((s) => selectAllRows(s, items, restorableItem));
  const clear = () => setSel(NO_ROWS);

  const body: ReactNode = !on ? null : state.setup ? (
    <div className="tr-empty col" data-trash-setup>
      <b>{TRASH_COPY.trash}</b>
      <span>{TRASH_ERR.missingList}</span>
    </div>
  ) : state.error && !state.rows ? (
    <div className="tr-empty">
      <span>{state.error}</span>
      <button type="button" onClick={reload}>
        Reload
      </button>
    </div>
  ) : state.rows && items.length === 0 ? (
    <div className="tr-empty" data-trash-empty>
      <span>{TRASH_COPY.empty}</span>
    </div>
  ) : state.rows ? (
    <div className="svd-trash-grid" data-trash-grid>
      <FeedGrid sections={sections} shape={shape} size={DEFAULT_SIZE} phone={phone} select selectedRows={sel} onToggle={onToggle} canPick={restorableItem} onPaint={onPaint} />
      {comparing && compareItems.length > 0 && <CompareLightbox items={compareItems} onClose={() => setComparing(false)} />}
    </div>
  ) : null;

  const verb = (cls: string, size: number) => (
    <button type="button" className={cls} aria-disabled={off} title={TRASH_COPY.restoreTip} onClick={off ? undefined : () => void restore()} data-restore>
      {Glyph.restore(size)}
      {cls === "pri" ? <span className="t">{TRASH_COPY.restore(set.n)}</span> : TRASH_COPY.restore(set.n)}
    </button>
  );
  const ready = on && !state.setup && !!state.rows && items.length > 0;
  return {
    body,
    setBar:
      ready && !phone ? (
        <SetBarFrame n={set.n} hidden={0} allN={set.allN} none={TRASH_COPY.selectNone} onSelectAll={selectAll} onClear={clear}>
          {/* CT5's order: Restore (the bar's verb, where Save to… stands) · Compare · Download */}
          {verb("tr-copyset", 14)}
          <SetCompareButton n={compareItems.length} onClick={() => setComparing(true)} />
          <SetDownloadButton n={set.files} busy={dl.busy} onClick={download} />
        </SetBarFrame>
      ) : null,
    phoneSummary: ready && phone ? <PhoneSelSummaryFrame n={set.n} hidden={0} allN={set.allN} none={TRASH_COPY.selectNonePhone} onSelectAll={selectAll} /> : null,
    phoneBar:
      ready && phone ? (
        <PhoneSelBarFrame n={set.n} onClear={clear}>
          {verb("pri", 16)}
          <PhoneSetCompareButton n={compareItems.length} onClick={() => setComparing(true)} />
          <PhoneSetDownloadButton n={set.files} busy={dl.busy} label={TRASH_COPY.download(set.files)} onClick={download} />
        </PhoneSelBarFrame>
      ) : null,
    countText: state.rows && !state.setup ? TRASH_COPY.meta(state.rows.length) : "",
    reload,
  };
}
