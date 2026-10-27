"use client";

// Saved › Trash (slice AR5, 2026-10-24 — opus5-changes/2026-10-24-adam-review/BRIEFS.md "AR5"; docs/SAVED.md "Trash
// (AR5)"). Daniel: "nobody can really delete — you can just move it from the feed to the saved". The outputs the Feed's
// `Move {n} to Trash` took out, as the Feed's own media tiles (FeedGrid — the output's still, a video plays on hover),
// newest made first. ONE verb: `Restore {n}` (the rows go back into the Feed, their pointers leave the folder). No empty,
// no delete, no move — nothing else. The view is always in Select mode (there is nothing else to do with a tile): a click
// picks its row (a swap ×4 comes back whole); the set bar sits where Saved's does (header row 1, desktop) — `{n}
// selected` · `Select all {n}` · `Clear` · the black `Restore {n}`; the phone: the summary line atop the grid and the
// bottom action bar (Clear · Restore {n}), the tab bar hidden. Before phase-bk: "The Trash migration is not applied yet —
// nothing is in Trash." The page (SavedPage) places the parts this hook answers.
// SP1 (2026-10-25): a mouse press that moves past 8 px paints (FeedGrid / useHold usePaint) — the first output takes the
// opposite of its state, every output entered the same (its row in / out). Always selecting: an empty set stays here
// (`0 selected` → the hint), nothing to leave.
// DL1 (2026-10-27 — docs/HAIRLINE_2026-10.md §12): `Download {n}` beside Restore (desktop; the phone: the icon) — a
// trashed row still has its files: the set's rows as a zip of the originals (useDownloadSet; one file directly).

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import FeedGrid from "@/components/feed/FeedGrid";
import { DEFAULT_SIZE, feedItemsOf, feedSelOf, restorableItem, sectionsOf, selectAllRows, setRow, toggleRow, type FeedRuns, type FeedShape } from "@/components/feed/feedItems";
import { PhoneSelBarFrame, PhoneSelSummaryFrame, SetBarFrame } from "@/components/trending/TrendingSelect";
import { toast } from "@/components/ui/feedback";
import { mergeRows } from "@/lib/jobs";
import { TRASH_COPY, TRASH_ERR } from "@/lib/saved/trashModel";
import { Glyph } from "@/components/saved/SavePicker";
import { SavedApiError, readTrash, restoreFromTrash, type TrashRowView } from "@/components/saved/useSaved";
import { PhoneSetDownloadButton, SetDownloadButton } from "@/components/saved/SetButtons";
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
  const set = feedSelOf(sel, items, items, restorableItem);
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
  // SP1: a paint over an output — its row in or out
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
          <SetDownloadButton n={set.n} busy={dl.busy} onClick={download} />
          {verb("tr-copyset", 14)}
        </SetBarFrame>
      ) : null,
    phoneSummary: ready && phone ? <PhoneSelSummaryFrame n={set.n} hidden={0} allN={set.allN} none={TRASH_COPY.selectNonePhone} onSelectAll={selectAll} /> : null,
    phoneBar:
      ready && phone ? (
        <PhoneSelBarFrame n={set.n} onClear={clear}>
          <PhoneSetDownloadButton n={set.n} busy={dl.busy} label={TRASH_COPY.download(set.n)} onClick={download} />
          {verb("pri", 16)}
        </PhoneSelBarFrame>
      ) : null,
    countText: state.rows && !state.setup ? TRASH_COPY.meta(state.rows.length) : "",
    reload,
  };
}
