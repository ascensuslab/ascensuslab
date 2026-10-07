"use client";

// Costs · Content view (Adam's tracking ask, 2026-08-20): the spend ledger at
// full resolution — every completed generation in the window shown as
// clickable content, grouped by Day/Week/Month with real costs. Batches
// collapse to ONE row whose cost is the SUM of their rows' real costs (never
// BatchDrawer's count×estimate math, so this reconciles with the Summary
// ledger); studio one-offs are tiles that open the shared lightbox. Failed
// rows are invisible by design (completed-only, "failed never billed") and
// carousels are absent by design (BYOK — the user's own Atlas key). Wan 3.0
// videos are BYOK too: they show as content, their Atlas bill is labelled as
// such, and only Gemini's analysis before each counts in the totals (a Bulk
// Wan clips batch is one batch row; its Atlas bill rides that row's sub line).
// Upscale (2026-09-30): an upscale row's kind reads "upscale" (its money comes through the row like a Wan one's).
// Carousel slides (2026-10-04): kind "carousel"; isWanRow takes them (the Atlas line, the "Key:" text).
// The Describe rows and their side-panel note went with the Describe page (Daniel, 2026-10-06).
// Model runs (2026-10-06, docs/MODELS.md §3 D): kind "model · <params.run.kind>"; isWanRow takes them (their
// params.atlasUsd is the key's line, never app spend). A run whose output 0 is a sound or another file (glb …) has
// no picture: its tile shows History's FileGlyph, its lightbox History's run item and stage (the glyph; a sound's
// <audio controls preload="none">) — never a broken <img>.
// RB1 (2026-10-07): a run a workflow made (the raw `model` node — a Wan video about a character) is one of these rows:
// its cost is the key's line (params.atlasUsd) + the Gemini part (params.analysisUsd — the llm step that wrote
// its prompt, app spend: the totals count it once); the lightbox's Item table names the key that paid (every BYOK row —
// Wan, upscale, carousel, run) and, for a workflow's row, "workflow run <short id>" (jobs.ts workflowRunOf).

import { runHref } from "@/components/models/modelsView";
import SidePanel from "@/components/ui/SidePanel";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Group } from "@/components/ui/Group";
import { Hint } from "@/components/ui/fields";
import Button from "@/components/ui/Button";
import GridTile from "@/components/ui/GridTile";
import VideoStill from "@/components/ui/VideoStill";
import MediaLightbox, { type LightboxItem } from "@/components/ui/MediaLightbox";
import { createClient } from "@/lib/supabase/client";
import { pageAll } from "@/lib/pageAll";
import { useCredits } from "@/lib/useCredits";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { isCarouselRow } from "@/lib/carousel/types";
import { workflowRunOf } from "@/lib/jobs";
import { isModelRunRow, readRunParams } from "@/lib/models/types";
import { FileGlyph, extOf, runLightboxItem, runOutputKindOf, runStageOf } from "@/components/history/GenerationsScope";
import { isVideoRow, isWanRow, rowUsd, wanAtlasUsd, type SpendRow } from "@/lib/useSpend";
import { useKeyMeta } from "@/components/rail/AccountPopover";
import { keyRefText, rowAtlasKey } from "@/lib/atlasKeys";
import { BILLING_MODE, fmtUsd, fmtUsdFlat, rowGpuSeconds } from "@/lib/pricing";
import { relTime } from "@/components/bulk/bulkDerive";
import {
  dayKey,
  dayLabel,
  monthKey,
  monthLabel,
  weekKey,
  weekLabel,
} from "@/components/history/useHistoryData";

const CHUNK_DAYS = 60;

type Granularity = "day" | "week" | "month";

type ContentGen = SpendRow & {
  id: string;
  status: string;
  batch_id?: string | null;
  created_at: string;
};

/** The lightbox's kind cell: "upscale" · "carousel" · "video" · "image"; a model run (2026-10-06): "model · <its kind>". */
export const kindCellOf = (row: SpendRow, video: boolean): string =>
  isModelRunRow(row)
    ? ["model", readRunParams(row.params)?.kind].filter(Boolean).join(" · ")
    : row.mode === "upscale" ? "upscale" : isCarouselRow(row) ? "carousel" : video ? "video" : "image";

/** Where the lightbox's Reuse (R, the phone's Reuse) goes: the Studio (`/?reuse=<id>`), or nowhere for a model run
 *  (2026-10-06 — as History's canReuse: its Reuse will live on the Models page). */
/** Reuse from the Costs lightbox: a model run fills the Models page (`/models?run=<id>`, 2026-10-07 — the same path
 *  History takes), everything else the Studio's `?reuse=`. */
export const reuseHrefOf = (id: string, row: SpendRow | undefined): string | null =>
  row && isModelRunRow(row) ? runHref(id) : `/?reuse=${id}`;

const fmtCost = (n: number) =>
  BILLING_MODE === "usd" ? fmtUsd(n) : `${Math.round(n).toLocaleString()} cr`;

const tileTime = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

// Offset pagination can serve a boundary row twice when a completion lands
// mid-drain (desc order shifts by one) — dedupe so totals, React keys and the
// lightbox never see a row twice.
function dedupeById(rows: ContentGen[]): ContentGen[] {
  const seen = new Set<string>();
  return rows.filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true)));
}

// ── data: the Summary ledger's exact query shapes, kept at row resolution ──

function useContentLedger() {
  const [gens, setGens] = useState<ContentGen[] | null>(null);
  const [names, setNames] = useState<Map<string, string | null>>(new Map());
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [chunks, setChunks] = useState(1);
  // resolved column list (batch_id probe — pre-Phase-K DBs lack the column)
  const selRef = useRef<string | null>(null);
  // stamped in the mount effect — render must stay pure (react-compiler rule)
  const windowStartRef = useRef<string | null>(null);

  async function fetchChunk(gte: string, lt?: string) {
    const supabase = createClient();
    const cols = "id, status, mode, prompt, params, image_urls, created_at";
    if (selRef.current === null) {
      const probe = await supabase.from("generations").select(`${cols}, batch_id`).limit(1);
      selRef.current = probe.error ? cols : `${cols}, batch_id`;
    }
    // archived rows are not counted anywhere below, the "older" probes included (phase-ag,
    // 2026-09-26: their spend lives in archive/image-pipeline/ARCHIVED_SPEND_2026-09-26.md)
    // maxPages 60 → 60k rows per chunk: triples pageAll's default headroom so
    // a heavy 60-day window can't silently truncate (pages only fetch while full)
    const gens = await pageAll<ContentGen>((from, to) => {
      let q = supabase
        .from("generations")
        .select(selRef.current!)
        .eq("status", "completed")
        .is("archived_at", null)
        .gte("created_at", gte);
      if (lt) q = q.lt("created_at", lt);
      return q.order("created_at", { ascending: false }).range(from, to).returns<ContentGen[]>();
    }, 1000, 60);
    const ids = [...new Set(gens.map((g) => g.batch_id).filter(Boolean))] as string[];
    const names = new Map<string, string | null>();
    if (ids.length > 0) {
      const { data } = await supabase.from("bulk_batches").select("id, name").in("id", ids);
      for (const b of (data ?? []) as { id: string; name: string | null }[]) names.set(b.id, b.name);
    }
    const pg = await supabase
      .from("generations")
      .select("created_at")
      .eq("status", "completed")
      .is("archived_at", null)
      .lt("created_at", gte)
      .limit(1);
    const older = (pg.data?.length ?? 0) > 0;
    return { gens, names, older };
  }

  useEffect(() => {
    let on = true;
    (async () => {
      const since = new Date(Date.now() - CHUNK_DAYS * 86_400_000).toISOString();
      windowStartRef.current = since;
      const r = await fetchChunk(since);
      if (!on) return;
      setGens(dedupeById(r.gens));
      setNames(r.names);
      setHasOlder(r.older);
    })();
    return () => {
      on = false;
    };
    // mount-only, same as the Summary ledger
  }, []);

  async function loadOlder() {
    if (loadingOlder || windowStartRef.current === null) return;
    setLoadingOlder(true);
    try {
      const lt = windowStartRef.current;
      const gte = new Date(new Date(lt).getTime() - CHUNK_DAYS * 86_400_000).toISOString();
      const r = await fetchChunk(gte, lt);
      windowStartRef.current = gte;
      // chunks are strictly older, so appending preserves global desc order
      setGens((prev) => dedupeById([...(prev ?? []), ...r.gens]));
      setNames((prev) => new Map([...prev, ...r.names]));
      setHasOlder(r.older);
      setChunks((c) => c + 1);
    } finally {
      setLoadingOlder(false);
    }
  }

  return { gens, names, hasOlder, loadingOlder, loadOlder, windowDays: chunks * CHUNK_DAYS };
}

// ── derivation: pure regroup per granularity — zero refetch on switch ──

type BatchItem = {
  kind: "batch";
  batchId: string;
  name: string | null;
  n: number;
  videos: number;
  cost: number;
  /** Wan clips batches: Σ of their videos' Atlas estimates (the user's own key, never in cost) */
  atlasUsd: number;
  thumbs: { url: string; video: boolean }[];
  latestIso: string;
};
type GenItem = { kind: "gen"; row: ContentGen; cost: number; video: boolean };
type SectionItem = BatchItem | GenItem;

type Section = {
  key: string;
  label: string;
  items: SectionItem[];
  total: number;
  img: number;
  vid: number;
  n: number;
};

function buildSections(
  gens: ContentGen[],
  names: Map<string, string | null>,
  gran: Granularity,
  unit: number,
): Section[] {
  const keyOf = gran === "day" ? dayKey : gran === "week" ? weekKey : monthKey;
  const labelOf = gran === "day" ? dayLabel : gran === "week" ? weekLabel : monthLabel;
  const map = new Map<string, Section>();
  const sec = (k: string) => {
    let s = map.get(k);
    if (!s) {
      s = { key: k, label: labelOf(k), items: [], total: 0, img: 0, vid: 0, n: 0 };
      map.set(k, s);
    }
    return s;
  };
  const rowCost = (g: ContentGen) => {
    if (BILLING_MODE === "usd") return rowUsd(g);
    if (isWanRow(g)) return 0; // BYOK: no credits move (creditCost 0 is not "unknown")
    const cc = Number((g.params as { creditCost?: unknown } | null)?.creditCost);
    return Number.isFinite(cc) && cc > 0 ? cc : unit;
  };
  const batchAt = new Map<string, BatchItem>();
  for (const g of gens) {
    const s = sec(keyOf(g.created_at));
    const cost = rowCost(g);
    const video = isVideoRow(g);
    s.total += cost;
    s.n++;
    if (video) s.vid++;
    else s.img++;
    if (g.batch_id) {
      const bk = `${s.key}|${g.batch_id}`;
      let b = batchAt.get(bk);
      if (!b) {
        b = {
          kind: "batch",
          batchId: g.batch_id,
          name: names.get(g.batch_id) ?? null,
          n: 0,
          videos: 0,
          cost: 0,
          atlasUsd: 0,
          thumbs: [],
          latestIso: g.created_at, // rows arrive desc — first seen is newest
        };
        batchAt.set(bk, b);
        s.items.push(b);
      }
      b.n++;
      b.cost += cost; // a Wan row: its Gemini analysis only (app spend)
      if (isWanRow(g)) b.atlasUsd += wanAtlasUsd(g);
      if (video) b.videos++;
      const u = g.image_urls?.[0];
      if (u && b.thumbs.length < 4) b.thumbs.push({ url: u, video });
    } else {
      s.items.push({ kind: "gen", row: g, cost, video });
    }
  }
  // all key shapes ("YYYY-MM-DD" day + week-Monday, "YYYY-MM" month) sort
  // lexicographically = chronologically, so one desc sort fits every granularity
  return [...map.values()].sort((a, b) => (a.key < b.key ? 1 : -1));
}

/** consecutive same-kind items render as one grid / one row list */
function runsOf(items: SectionItem[]): { batch: boolean; items: SectionItem[] }[] {
  const runs: { batch: boolean; items: SectionItem[] }[] = [];
  for (const it of items) {
    const isB = it.kind === "batch";
    const last = runs[runs.length - 1];
    if (last && last.batch === isB) last.items.push(it);
    else runs.push({ batch: isB, items: [it] });
  }
  return runs;
}

// ── the view ──

export default function ContentCosts({ viewSeg }: { viewSeg: ReactNode }) {
  const router = useRouter();
  const { cost: unit } = useCredits();
  // a Wan tile's badge names the key it ran on in its tooltip (2026-09-26; params.atlasKey)
  const { meta: keys } = useKeyMeta();
  const led = useContentLedger();
  const [gran, setGran] = useState<Granularity>("day");
  const [lbId, setLbId] = useState<string | null>(null);

  const sections = useMemo(
    () => (led.gens ? buildSections(led.gens, led.names, gran, unit) : null),
    [led.gens, led.names, gran, unit],
  );

  // lightbox walks every studio item with media, in display order
  const lb = useMemo(() => {
    const items: LightboxItem[] = [];
    const info = new Map<string, GenItem>();
    for (const s of sections ?? []) {
      for (const it of s.items) {
        if (it.kind === "gen" && it.row.image_urls?.[0]) {
          // a model run: History's item (output 0; a sound / other file has no strip picture)
          items.push(runLightboxItem(it.row) ?? { id: it.row.id, url: it.row.image_urls[0], video: it.video });
          info.set(it.row.id, it);
        }
      }
    }
    return { items, info };
  }, [sections]);

  const grand = useMemo(() => {
    let n = 0;
    let total = 0;
    for (const s of sections ?? []) {
      n += s.n;
      total += s.total;
    }
    return { n, total };
  }, [sections]);

  // Wan 3.0 (BYOK): their Atlas bill, on its own line — never in the totals
  const wan = useMemo(() => {
    let n = 0;
    let usd = 0;
    for (const g of led.gens ?? []) {
      if (!isWanRow(g)) continue;
      n++;
      usd += wanAtlasUsd(g);
    }
    return { n, usd };
  }, [led.gens]);

  return (
    <>
      <div className="st-crbar">
        {viewSeg}
        <span className="st-seg" role="group" aria-label="Group by">
          {(["day", "week", "month"] as const).map((g) => (
            <button key={g} type="button" className={gran === g ? "on" : ""} aria-pressed={gran === g} onClick={() => setGran(g)}>
              {g === "day" ? "Day" : g === "week" ? "Week" : "Month"}
            </button>
          ))}
        </span>
        <span className="st-spacer" />
        {sections && (
          <span className="st-count st-clife">
            last {led.windowDays} days · {grand.n.toLocaleString()} item
            {grand.n === 1 ? "" : "s"} · {fmtCost(grand.total)}
          </span>
        )}
      </div>
        <div className="st-hbody st-content">
          {sections == null && <div className="st-hempty"><b>Loading spend…</b></div>}
          {sections != null && sections.length === 0 && (
            <div className="st-hempty"><b>Nothing generated in this window.</b></div>
          )}
          {sections?.map((s, si) => (
            <section key={s.key} className="st-day">
              <div className="st-dayh">
                <b>{s.label}</b>
                <span>
                  {s.n} item{s.n === 1 ? "" : "s"}
                  {s.img > 0 ? ` · ${s.img} img` : ""}
                  {s.vid > 0 ? ` · ${s.vid} video` : ""}
                </span>
                {/* the loaded window starts INSIDE the oldest period — its
                    total is not the whole week/month until older data loads */}
                {led.hasOlder && si === sections.length - 1 && (
                  <span title="the loaded window starts inside this period — load older to complete it">
                    · partial
                  </span>
                )}
                <span className="st-spacer" />
                <b className="num tot">{fmtCost(s.total)}</b>
              </div>
              {runsOf(s.items).map((run, i) =>
                run.batch ? (
                  <div key={i} className="rs-clist">
                    {run.items.map((b) => {
                      if (b.kind !== "batch") return null;
                      return (
                        <div
                          key={b.batchId}
                          className="rs-crow"
                          onClick={() => router.push(`/bulk/${b.batchId}`)}
                        >
                          <span className="cvs">
                            {[0, 1, 2, 3].map((j) => {
                              const t = b.thumbs[j];
                              if (!t) return <span key={j} className="gap" />;
                              return (
                                <span key={j}>
                                  {t.video ? (
                                    // the batch's video as its poster still (INSTANT, 2026-10-06)
                                    <VideoStill src={t.url} thumbWidth={200} hoverPlay={false} className="flow" />
                                  ) : (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img
                                      src={thumbUrl(t.url, 64)}
                                      alt=""
                                      onError={thumbFallback}
                                      loading="lazy"
                                    />
                                  )}
                                </span>
                              );
                            })}
                          </span>
                          <span className="m">
                            <span className="nm">{b.name || `batch ${b.batchId.slice(0, 4)}`}</span>
                            <span className="sub rs-mono">
                              Bulk · {b.n} item{b.n === 1 ? "" : "s"}
                              {b.videos > 0 ? ` · ${b.videos} video` : ""}
                              {b.atlasUsd > 0 ? ` · ≈ ${fmtUsdFlat(b.atlasUsd)} on your key` : ""}
                            </span>
                          </span>
                          <span className="cost rs-mono rs-money">{fmtCost(b.cost)}</span>
                          <span className="when rs-mono">{relTime(b.latestIso)}</span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div key={i} className="st-grid7">
                    {run.items.map((it) => {
                      if (it.kind !== "gen") return null;
                      const u = it.row.image_urls?.[0];
                      if (!u) return null; // no media — cost stays in the totals
                      // a model run's sound or other file: the glyph, never a broken <img>
                      const fk = runOutputKindOf(it.row);
                      const glyph = fk === "audio" || fk === "file" ? fk : null;
                      return (
                        <GridTile
                          key={it.row.id}
                          url={u}
                          aspect={9 / 16}
                          thumbWidth={400}
                          title={it.row.prompt ?? undefined}
                          meta={`${it.row.id.slice(0, 4)} · ${tileTime(it.row.created_at)}`}
                          renderMedia={
                            glyph
                              ? () => <FileGlyph kind={glyph} label={extOf(u)} z={0} />
                              : it.video
                                ? () => <VideoStill src={u} />
                                : undefined
                          }
                          onOpen={() => setLbId(it.row.id)}
                        >
                          <span
                            className="rs-costbadge rs-mono"
                            title={isWanRow(it.row) ? `Key: ${keyRefText(rowAtlasKey(it.row, keys))}` : undefined}
                          >
                            {isWanRow(it.row)
                              ? `${fmtUsdFlat(wanAtlasUsd(it.row))} · your key`
                              : fmtCost(it.cost)}
                          </span>
                        </GridTile>
                      );
                    })}
                  </div>
                ),
              )}
            </section>
          ))}
          {sections != null && led.hasOlder && (
            <div style={{ display: "flex", justifyContent: "center" }}>
              <Button
                variant="ghost"
                className="st-loadmore"
                disabled={led.loadingOlder}
                onClick={led.loadOlder}
              >
                {led.loadingOlder ? "Loading…" : `Load older · ${CHUNK_DAYS} days`}
              </Button>
            </div>
          )}
        </div>
      <SidePanel className="st-hside">
        <div className="st-dsec">
          <span className="st-h">How costs are counted</span>
          <span className="dim">
            {BILLING_MODE === "usd"
              ? "Real GPU seconds at list price where captured; conservative estimates otherwise. Failed runs are never billed and never shown here."
              : "Each item shows the credits deducted when it ran. Failed runs are refunded and never shown here."}
          </span>
        </div>
        <div className="st-dsec">
          <span className="st-h">Batches</span>
          <span className="dim">
            A batch is one row — the sum of its items that finished in that period. Click it to open
            the batch monitor.
          </span>
        </div>
        <div className="st-dsec">
          <span className="st-h">Wan 3.0 videos · on your key</span>
          <div className="st-cline">
            <span>{led.gens ? `${wan.n.toLocaleString()} video${wan.n === 1 ? "" : "s"}` : "—"}</span>
            <b className="num">{led.gens ? fmtUsdFlat(wan.usd) : "—"}</b>
          </div>
          <span className="dim">
            In the loaded window. They are billed to your own key, so they are not in the totals;
            only the Gemini analysis before each video (about a cent) is.
          </span>
        </div>
        <div className="st-dsec">
          <span className="st-h">Carousels</span>
          <span className="dim">Carousel slides bill your own key, never app spend.</span>
        </div>
      </SidePanel>
      <MediaLightbox
        items={lb.items}
        openId={lbId}
        onOpen={setLbId}
        topLeft={(it) => it.id.slice(0, 4)}
        topContext="costs · content"
        onReuse={(it) => {
          // a model run never goes to the Studio (its Reuse will live on the Models page)
          const href = reuseHrefOf(it.id, lb.info.get(it.id)?.row);
          if (href) router.push(href);
        }}
        renderMedia={(it) => {
          // a model run's sound / other file: the glyph (and the player); else the default stage
          const d = lb.info.get(it.id);
          return d ? runStageOf(d.row) : null;
        }}
        renderRail={(it) => {
          const d = lb.info.get(it.id);
          if (!d) return null;
          const sec = rowGpuSeconds(d.row.params);
          const p = (d.row.params ?? {}) as { seed?: unknown; width?: unknown; height?: unknown };
          const size =
            typeof p.width === "number" && typeof p.height === "number"
              ? `${p.width}×${p.height}`
              : "—";
          const wanRow = isWanRow(d.row);
          const wf = workflowRunOf(d.row.params);
          return (
            <>
              <Group title="Cost">
                {wanRow ? (
                  <Hint>
                    <b>≈ {fmtUsdFlat(wanAtlasUsd(d.row))}</b> on your key
                    {BILLING_MODE === "usd" && ` · Gemini ${fmtUsd(d.cost)} (app spend)`}
                  </Hint>
                ) : (
                  <Hint>
                    <b>{fmtCost(d.cost)}</b>
                    {BILLING_MODE === "usd" &&
                      (sec != null ? ` · ${sec.toFixed(1)} GPU-seconds` : " · estimated")}
                  </Hint>
                )}
              </Group>
              <Group title="Item">
                <table className="rs-kv">
                  <tbody>
                    <tr>
                      <td>kind</td>
                      <td>{kindCellOf(d.row, d.video)}</td>
                    </tr>
                    {wanRow && (
                      <tr>
                        <td>key</td>
                        <td>{keyRefText(rowAtlasKey(d.row, keys))}</td>
                      </tr>
                    )}
                    {wf && (
                      <tr>
                        <td>workflow run</td>
                        <td className="rs-mono" data-workflow-run={wf.id}>{wf.short}</td>
                      </tr>
                    )}
                    <tr>
                      <td>size</td>
                      <td className="rs-mono">{size}</td>
                    </tr>
                    <tr>
                      <td>seed</td>
                      <td className="rs-mono">{typeof p.seed === "number" ? p.seed : "—"}</td>
                    </tr>
                    <tr>
                      <td>when</td>
                      <td>{new Date(d.row.created_at).toLocaleString()}</td>
                    </tr>
                  </tbody>
                </table>
              </Group>
            </>
          );
        }}
      />
    </>
  );
}
