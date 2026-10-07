"use client";

// History · Batches (Stone redesign 2026-09): day-grouped rows (--surface-2, radius 16):
// result thumbs · name + character/template · counts + composition bar · cost · when · state.
// Click → the batch monitor (an old image or SKY batch opens it read-only); Reuse → seeds Bulk
// staging via the localStorage hand-off (we're not on the bulk page). The data helpers are
// bulk/batchData's; the row's cost math is bulk/batchRowCore's.
// Wan 3.0 clips batches: the row's cost is Atlas's (the user's own key); reuse re-stages the clips
// in Bulk's clips mode (docs/CHARACTERS_BULK_WAN.md §8.5). Only a Wan batch can be reused: an
// image batch's Reuse is disabled since the image pipeline was removed (2026-09-26), an old SKY
// batch's since SKY was (2026-09-24) — each with a title saying so, no toast.
// Bulk › Photos (swap) batches (docs/BULK_SWAP.md, 2026-09-29): the row reads "n of m photos · k
// images", its cost is the app's spend so far (RunPod + Gemini); it opens the monitor like any
// batch. Its Reuse (bulk-k): the photos + the frozen inputs → Bulk's photos mode (fetchSwapItems →
// swapSeedOf → the staging's `swap` seed), as the monitor's "Reuse these inputs".
// Bulk › Upscale batches (2026-09-30, docs/BULK_UPSCALE.md): the row reads "n of m clips upscaled", its cost
// "$x" over "Atlas key" (Σ atlasUsd of the clips sent — the user's own key); Reuse = the clips + the resolution
// → Bulk's upscale mode (fetchUpscaleItems → upscaleSeedOf → the staging's `upscale` seed), as the monitor's.
// Bulk › Carousels batches (2026-10-04, docs/BULK_CAROUSELS.md): the row reads "n of m photos · k slides", "nano
// banana" under the character, its cost "$x" over "Atlas key" (Σ atlasUsd of the slides that did not fail) + the
// readings; Reuse = the photos + the character / face / plan → Bulk › Carousels (fetchCarouselItems →
// carouselSeedOf → the staging's `carousel` seed).
// INSTANT (2026-10-06, docs/INSTANT.md): a video among a row's thumbs is its poster still (VideoStill), never the mp4.
// History › Runs (slice U3, 2026-10-07 — design/handoff-workflows-2026-10-07/CHANGES.md "History › Batches → Runs"): the
// scope lists the old batches AND the workflow runs (listRuns — the agent's and yours) in one list, newest first, day-
// grouped; a run's row is a batch row with the step chip row under its name (the run view's words — runs/
// runModel.chipLine — "… → Wan 3.0", the free steps not shown (FR), slice U1's StepChip); it opens /runs/<id>; its Reuse opens the Run sheet with the run's inputs
// (and its items). Old image / SKY batches stay read-only, as before.

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  carouselBatchView,
  carouselSeedOf,
  fetchBatchAggs,
  fetchCarouselItems,
  fetchSwapItems,
  fetchUpscaleItems,
  fetchWanItems,
  swapBatchView,
  swapSeedOf,
  upscaleBatchView,
  upscaleSeedOf,
  wanBatchView,
  wanSeedOf,
  type BatchAgg,
} from "@/components/bulk/batchData";
import { batchRowMath, type BatchRowProps } from "@/components/bulk/batchRowCore";
import { wanBulkSeed } from "@/components/bulk/useBulkStaging";
import { sendBulkSeed } from "@/lib/bulk-handoff";
import { relTime } from "@/components/bulk/bulkDerive";
import { BILLING_MODE, fmtUsd, fmtUsdFlat } from "@/lib/pricing";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { VIDEO_URL_RE } from "@/lib/media";
import VideoStill from "@/components/ui/VideoStill";
import {
  dayLabel,
  groupByDay,
} from "@/components/history/useHistoryData";
import { useLatestRuns, type ListedRun } from "@/components/runs/RunsList";
import { StepChipRow } from "@/components/runs/StepCell";
import { fetchRunThumbs } from "@/components/runs/useRunData";
import { shortRunId, summaryCost, summaryCounts } from "@/components/runs/runModel";
import { useRunSheet } from "@/components/run/useRunSheet";
import { createClient } from "@/lib/supabase/client";

const BATCH_LIMIT = 100;

export function useBatchHistory(active: boolean) {
  const [rows, setRows] = useState<BatchAgg[] | null>(null);
  const anyLiveRef = useRef(false);

  const load = useCallback(async () => {
    // paged inside: 100 batches easily own >1,000 generations (the PostgREST clamp)
    const next = await fetchBatchAggs(BATCH_LIMIT);
    // the 15s refresh only earns its keep while something is actually moving
    anyLiveRef.current = next.some((b) => b.status === "running" || b.running > 0);
    setRows(next);
  }, []);

  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  // load when the scope first becomes visible, then keep fresh-ish while shown
  const loadedOnce = useRef(false);
  useEffect(() => {
    if (!active) return;
    if (!loadedOnce.current) {
      loadedOnce.current = true;
      queueMicrotask(() => loadRef.current());
    }
    // idle batches don't change — skip the periodic drain (it re-reads every
    // generation row in 100 batches) unless something was running last load
    const t = setInterval(() => {
      if (anyLiveRef.current) loadRef.current();
    }, 15_000);
    return () => clearInterval(t);
  }, [active]);

  return rows;
}

/** the workflow runs for History › Runs (the latest 100) and their first results as thumbs */
export function useRunHistory(active: boolean): { runs: ListedRun[] | null; thumbs: Record<string, string[]> } {
  const { runs } = useLatestRuns(100, active);
  const [thumbs, setThumbs] = useState<Record<string, string[]>>({});
  const sig = (runs ?? []).map((r) => `${r.id}:${r.status}`).join(",");
  useEffect(() => {
    if (!runs || !runs.length) return;
    let on = true;
    fetchRunThumbs(runs.map((r) => ({ id: r.id, batch: typeof r.counts?.items === "number" })))
      .then((t) => on && setThumbs(t))
      .catch(() => {});
    return () => {
      on = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-read when the list's ids / states change
  }, [sig]);
  return { runs, thumbs };
}

/** "$0.03" — a sub-cent figure keeps its third digit (Studio › Upscale's rule) */
const usdShort = (usd: number) => (usd > 0 && usd < 0.01 ? `$${usd.toFixed(3)}` : fmtUsdFlat(usd));

const STATE_WORD: Record<string, string> = {
  done: "done",
  running: "running",
  preparing: "preparing",
  cancelled: "cancelled",
};

/** One batch as a Stone row. Money: a Wan batch's videos are billed to the user's own Atlas
 *  key (Σ atlasUsd of what was sent) — never app spend; its app part is Gemini's analysis. */
function BatchRowStone({ b, unit, onOpen, onReuse, reuseTitle }: BatchRowProps) {
  const { isVideo, usd, credits, pct } = batchRowMath(b, unit);
  const wan = wanBatchView(b.params);
  const swap = swapBatchView(b.params);
  const up = upscaleBatchView(b.params);
  const car = carouselBatchView(b.params);
  const cost = car
    ? usdShort(b.atlasUsd ?? 0) // the slides that did not fail, on the user's key — "Atlas key" under it
    : wan
    ? `${fmtUsdFlat(b.atlasUsd ?? 0)} · your key`
    : up
      ? usdShort(b.atlasUsd ?? 0) // the clips sent so far (a failed one is never billed) — "Atlas key" under it (the
      // narrow note keeps "n of m clips upscaled · k failed" whole at 1440)
      : swap
      ? fmtUsd(b.swapUsd ?? 0) // the app's spend so far: RunPod seconds + Gemini's prompts
      : BILLING_MODE === "usd"
        ? `≈ ${fmtUsd(usd)}`
        : `${credits.toLocaleString()} cr`;
  const costNote = wan && (b.analysisUsd ?? 0) > 0 ? `+ ${fmtUsd(b.analysisUsd ?? 0)} Gemini` : up || car ? "your key" : null;
  const who = car
    ? [car.characterName || "character", "nano banana", `${car.slides} a photo`]
    : wan
    ? [wan.characterName || "character", `${wan.resolution} · ${wan.duration === "auto" ? "auto length" : `${wan.duration} s`}`]
    : swap
      ? [swap.characterName || "character", `${swap.steps} steps · ×${swap.batch}`]
      : up
        ? ["BytePlus", `${up.resolution} · ${up.fps} fps`]
        : [b.params?.templateName, (b.params?.repeats ?? 1) > 1 ? `×${b.params?.repeats}` : null];
  const noun = swap || car
    ? b.total === 1 ? "photo" : "photos"
    : up
      ? b.total === 1 ? "clip upscaled" : "clips upscaled"
      : wan || isVideo ? (b.total === 1 ? "clip" : "clips") : b.total === 1 ? "image" : "images";
  return (
    <div
      className="st-brow"
      role="button"
      tabIndex={0}
      title="open monitor"
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter") onOpen();
      }}
    >
      <span className="thumbs">
        {Array.from({ length: 5 }).map((_, i) => {
          const u = b.thumbs[i];
          if (!u) return <span key={i} className="ph" />;
          return VIDEO_URL_RE.test(u) ? (
            <VideoStill key={u} src={u} thumbWidth={64} hoverPlay={false} className="flow" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={u} src={thumbUrl(u, 64)} onError={thumbFallback} alt="" loading="lazy" />
          );
        })}
      </span>
      <span className="nm">
        <b>{b.name || `batch ${b.id.slice(0, 4)}`}</b>
        <span>{who.filter(Boolean).join(" · ") || (wan ? "wan3" : swap ? "qwen 2.1" : up ? "upscale" : car ? "nano banana" : "bulk")}</span>
      </span>
      <span className="prog">
        <span className="bar">
          <i style={{ width: pct(b.done), background: "var(--ok)" }} />
          <i style={{ width: pct(b.running), background: "var(--text)" }} />
          <i style={{ width: pct(b.failed), background: "var(--bad)" }} />
        </span>
        <span className="num">
          {Math.min(b.done, b.total)} of {b.total} {noun}
          {swap && (b.images ?? 0) > 0 ? ` · ${b.images} image${b.images === 1 ? "" : "s"}` : ""}
          {car && (b.slides ?? 0) > 0 ? ` · ${b.slides} slide${b.slides === 1 ? "" : "s"}` : ""}
          {b.failed > 0 ? ` · ${b.failed} failed` : ""}
        </span>
      </span>
      <span
        className="cost"
        title={
          up
            ? `${cost} on your key — the clips sent so far`
            : car
              ? `${cost} on your key — the slides that did not fail${(b.analysisUsd ?? 0) > 0 ? ` · + ${fmtUsd(b.analysisUsd ?? 0)} reading the photos (app)` : ""}`
              : undefined
        }
      >
        <b className="num">{cost}</b>
        {costNote && <span className="num">{costNote}</span>}
      </span>
      <span className="when num">{relTime(b.created_at)}</span>
      <span className={`state ${b.status}`}>{STATE_WORD[b.status] ?? b.status}</span>
      <span className="acts" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="st-link" title={reuseTitle} disabled={!onReuse} onClick={onReuse ?? undefined}>
          Reuse
        </button>
      </span>
    </div>
  );
}

const RUN_STATE: Record<string, string> = { done: "done", running: "running", queued: "queued", paused: "paused", failed: "failed", cancelled: "cancelled" };

/** One workflow run as a Stone row: its first results · name + who + the step chips · the items bar · the cost ·
 *  when · its state · Reuse (the Run sheet with its inputs). A click opens the run view. */
function RunRowStone({ r, thumbs, onOpen, onReuse }: { r: ListedRun; thumbs: string[]; onOpen: () => void; onReuse: () => void }) {
  const c = summaryCounts(r);
  const total = Math.max(1, c.total);
  const pct = (n: number) => `${(n / total) * 100}%`;
  const live = r.status === "running" || r.status === "queued" || r.status === "paused";
  return (
    <div
      className="st-brow"
      role="button"
      tabIndex={0}
      title="open the run"
      data-run={r.id}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter") onOpen();
      }}
    >
      <span className="thumbs">
        {Array.from({ length: 5 }).map((_, i) => {
          const u = thumbs[i];
          if (!u) return <span key={i} className="ph" />;
          return VIDEO_URL_RE.test(u) ? (
            <VideoStill key={u} src={u} thumbWidth={64} hoverPlay={false} className="flow" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={u} src={thumbUrl(u, 64)} onError={thumbFallback} alt="" loading="lazy" />
          );
        })}
      </span>
      <span className="nm">
        <b>{r.workflow.name || `run ${shortRunId(r.id)}`}</b>
        <span>
          {r.who} · run {shortRunId(r.id)}
        </span>
        <StepChipRow chips={r.chips.chips} />
      </span>
      <span className="prog">
        <span className="bar">
          <i style={{ width: pct(c.done), background: "var(--ok)" }} />
          <i style={{ width: pct(c.running), background: "var(--text)" }} />
          <i style={{ width: pct(c.failed), background: "var(--bad)" }} />
        </span>
        <span className="num">
          {c.done} of {c.total} {c.total === 1 ? r.noun : `${r.noun}s`}
          {c.failed > 0 ? ` · ${c.failed} failed` : ""}
        </span>
      </span>
      <span className="cost">
        <b className="num">{summaryCost(r)}</b>
        <span className="num">{live ? "estimate" : "spent"}</span>
      </span>
      <span className="when num">{relTime(r.createdAt)}</span>
      <span className={`state ${r.status}`}>{RUN_STATE[r.status] ?? r.status}</span>
      <span className="acts" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="st-link" title="this run’s inputs in the Run sheet" disabled={!r.workflow.ref} onClick={onReuse}>
          Reuse
        </button>
      </span>
    </div>
  );
}

/** The Reuse link's title: what it does, or why it can't. */
function reuseTitleOf(b: BatchAgg): string {
  if (wanBatchView(b.params)) return "load this batch’s clips and inputs into Bulk";
  if (swapBatchView(b.params)) return "load this batch’s photos and inputs into Bulk";
  if (upscaleBatchView(b.params)) return "load this batch’s clips and resolution into Bulk › Upscale";
  if (carouselBatchView(b.params)) return "load this batch’s photos, character and slide plan into Bulk › Carousels";
  if (b.params?.kind === "video") return "SKY was removed 2026-09-24 — this batch stays viewable, not reusable";
  return "images were removed 2026-09-26 — this batch stays viewable, not reusable";
}

type Entry = { kind: "batch"; at: string; b: BatchAgg } | { kind: "run"; at: string; r: ListedRun };

export function BatchList({
  rows,
  runs,
  thumbs = {},
  unit,
  search,
}: {
  rows: BatchAgg[] | null;
  /** the workflow runs (History › Runs, 2026-10-07); null while loading */
  runs?: ListedRun[] | null;
  thumbs?: Record<string, string[]>;
  unit: number;
  search: string;
}) {
  const router = useRouter();
  const sheet = useRunSheet();

  // A run: its inputs (+ its items) → the Run sheet (the only manual runner)
  async function reuseRun(r: ListedRun) {
    if (!r.workflow.ref) return;
    const { data } = await createClient().from("workflow_runs").select("inputs, items").eq("id", r.id).maybeSingle();
    const row = (data ?? {}) as { inputs?: Record<string, unknown> | null; items?: Record<string, unknown>[] | null };
    sheet.open({ workflow: r.workflow.ref, values: row.inputs ?? {}, ...(Array.isArray(row.items) && row.items.length ? { items: row.items } : {}), source: "run" });
  }

  // A Wan batch: its clips + frozen inputs → Bulk's clips mode.
  async function reuseWan(b: BatchAgg) {
    const wan = wanBatchView(b.params);
    if (!wan) return;
    sendBulkSeed(wanBulkSeed(wanSeedOf(wan, await fetchWanItems(b.id))));
    router.push("/bulk");
  }
  // A photos batch: its photos + frozen inputs → Bulk's photos mode.
  async function reuseSwap(b: BatchAgg) {
    const swap = swapBatchView(b.params);
    if (!swap) return;
    sendBulkSeed(swapSeedOf(swap, await fetchSwapItems(b.id)));
    router.push("/bulk");
  }
  // An upscale batch: its clips + resolution → Bulk's upscale mode (a clip that no longer exists is
  // skipped there, and said).
  async function reuseUpscale(b: BatchAgg) {
    const up = upscaleBatchView(b.params);
    if (!up) return;
    sendBulkSeed(upscaleSeedOf(up, await fetchUpscaleItems(b.id)));
    router.push("/bulk");
  }

  // A carousels batch: its photos + character / face / plan → Bulk's carousels mode.
  async function reuseCarousel(b: BatchAgg) {
    const car = carouselBatchView(b.params);
    if (!car) return;
    sendBulkSeed(carouselSeedOf(car, await fetchCarouselItems(b.id)));
    router.push("/bulk");
  }

  if (rows === null && !runs) {
    return <div className="st-hempty"><b>Loading…</b></div>;
  }
  const q = search.toLowerCase();
  const runsShown = (runs ?? []).filter((r) => !q || `${r.workflow.name} ${r.who} ${r.chips.chips.join(" ")} ${r.id.slice(0, 8)} ${r.status}`.toLowerCase().includes(q));
  const visibleBatches = search
    ? (rows ?? []).filter((b) =>
        `${b.name ?? ""} ${b.params?.templateName ?? ""} ${wanBatchView(b.params)?.characterName ?? swapBatchView(b.params)?.characterName ?? ""} ${upscaleBatchView(b.params) ? "upscale" : ""} ${carouselBatchView(b.params) ? `carousel carousels nano banana ${carouselBatchView(b.params)?.characterName ?? ""}` : ""} ${b.id.slice(0, 8)}`
          .toLowerCase()
          .includes(search.toLowerCase()),
      )
    : (rows ?? []);
  // one list, newest first: the runs and the old batches
  const visible: Entry[] = [
    ...runsShown.map((r): Entry => ({ kind: "run", at: r.createdAt, r })),
    ...visibleBatches.map((b): Entry => ({ kind: "batch", at: b.created_at, b })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  if (visible.length === 0) {
    const none = (rows ?? []).length === 0 && (runs ?? []).length === 0;
    return (
      <div className="st-hempty">
        <b>{none ? "No runs yet — run a workflow, or ask the agent." : "Nothing matches."}</b>
        <span>runs from the agent and yours land here</span>
      </div>
    );
  }
  const groups = groupByDay(visible, (e) => e.at);
  return (
    <>
      {groups.map((g) => (
        <section key={g.key} className="st-day">
          <div className="st-dayh">
            <b>{dayLabel(g.key)}</b>
            <span>
              {g.rows.length} run{g.rows.length === 1 ? "" : "s"}
            </span>
          </div>
          <div className="st-brows">
            {g.rows.map((e) => {
              if (e.kind === "run") {
                return (
                  <RunRowStone
                    key={`run-${e.r.id}`}
                    r={e.r}
                    thumbs={thumbs[e.r.id] ?? []}
                    onOpen={() => router.push(`/runs/${e.r.id}`)}
                    onReuse={() => void reuseRun(e.r)}
                  />
                );
              }
              const b = e.b;
              return (
              <BatchRowStone
                key={b.id}
                b={b}
                unit={unit}
                onOpen={() => router.push(`/bulk/${b.id}`)}
                onReuse={
                  wanBatchView(b.params)
                    ? () => void reuseWan(b)
                    : swapBatchView(b.params)
                      ? () => void reuseSwap(b)
                      : upscaleBatchView(b.params)
                        ? () => void reuseUpscale(b)
                        : carouselBatchView(b.params)
                          ? () => void reuseCarousel(b)
                          : null
                }
                reuseTitle={reuseTitleOf(b)}
              />
              );
            })}
          </div>
        </section>
      ))}
    </>
  );
}
