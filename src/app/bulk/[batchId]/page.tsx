"use client";

// Bulk batch runner (Phase K §5). State lives in Postgres — this page
// rehydrates bulk_batches + bulk_items + generations on mount, so reopening
// the URL resumes exactly where things stand. The client orchestrates two
// strictly ordered phases:
//
//   1. caption every item missing a prompt (6 in flight, persisted per call)
//   2. only after ALL captions settled: submit every captioned item (4 in
//      flight) — each submit deducts credits and queues one RunPod job
//
// From there webhooks update the generations rows and Supabase Realtime pushes
// them here; a slow reconcile fallback covers local dev and dropped events.
// Phase results flow through values returned by each call, never re-read from
// React state mid-run (state commits lag awaits and can silently skip items).

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import JSZip from "jszip";
import StudioHeader from "@/components/StudioHeader";
import { createClient } from "@/lib/supabase/client";
import { parallel } from "@/lib/parallel";

type BatchParams = {
  templateId?: string; // Phase R: batches run from a template snapshot
  templateName?: string;
  trigger?: string;
  features?: string;
  hfUrl?: string;
  strength?: number;
  steps?: number;
  cfg?: number;
  sampler?: string;
  scheduler?: string;
  turboLoraStrength?: number;
  aspect?: string;
  width?: number;
  height?: number;
  mp?: number;
  denoise?: number;
  repeats?: number;
};

type BatchRow = {
  id: string;
  name: string | null;
  total: number;
  status: string; // preparing | running | done | cancelled
  params: BatchParams | null;
  created_at: string;
};

type ItemRow = {
  id: string;
  idx: number;
  source_url: string;
  prompt: string | null;
  status: string; // pending | captioned | failed (failed = caption failed)
  error: string | null;
  generation_id: string | null;
};

type GenRow = {
  id: string;
  batch_id: string | null;
  status: string; // pending | processing | completed | failed
  prompt: string | null;
  image_urls: string[] | null;
  error: string | null;
  created_at: string;
  completed_at: string | null;
};

const GEN_COLS = "id, batch_id, status, prompt, image_urls, error, created_at, completed_at";
const ITEM_COLS = "id, idx, source_url, prompt, status, error, generation_id";
const FALLBACK_MS = 6000;
const CAPTION_PARALLEL = 6; // spec: 4–8 in flight
const SUBMIT_PARALLEL = 4;

const GEN_RANK: Record<string, number> = { pending: 0, processing: 1, completed: 2, failed: 2 };

// Per-image display state, derived: transient client action > generation row
// (DB truth once submitted) > item row (caption lifecycle).
function itemState(
  it: ItemRow,
  gens: Record<string, GenRow>,
  transient: Record<string, string>,
): string {
  const t = transient[it.id];
  if (t) return t; // "captioning" | "submitting"
  const gen = it.generation_id ? gens[it.generation_id] : undefined;
  if (gen) {
    if (gen.status === "completed") return "done";
    if (gen.status === "failed") return "failed";
    if (gen.status === "processing") return "generating";
    return "queued";
  }
  if (it.status === "failed") return "failed";
  if (it.error) return "failed"; // submit failed before a row existed
  if (it.prompt) return "captioned";
  return "pending";
}

function BulkBatchPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { batchId } = useParams<{ batchId: string }>();

  const [batch, setBatch] = useState<BatchRow | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [items, setItems] = useState<ItemRow[]>([]);
  const [gens, setGens] = useState<Record<string, GenRow>>({});
  const [transient, setTransient] = useState<Record<string, string>>({});
  const [running, setRunning] = useState(false);
  const [zipping, setZipping] = useState(false);
  // Zip progress: fetching = 0–70 % (per image), compressing = 70–100 % (JSZip).
  const [zipProgress, setZipProgress] = useState<{ label: string; pct: number } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const itemsRef = useRef<ItemRow[]>([]);
  const gensRef = useRef<Record<string, GenRow>>({});
  useEffect(() => {
    itemsRef.current = items;
    gensRef.current = gens;
  }, [items, gens]);
  const runningRef = useRef(false);
  const cancelRef = useRef(false);
  const autoStarted = useRef(false);
  const doneMarked = useRef(false);

  const mergeGen = useCallback((row: GenRow) => {
    setGens((prev) => {
      const cur = prev[row.id];
      // Never let an optimistic/stale status downgrade a further-along one.
      if (cur && GEN_RANK[cur.status] > GEN_RANK[row.status]) return prev;
      return { ...prev, [row.id]: { ...cur, ...row } };
    });
  }, []);

  const setItemPatch = useCallback((id: string, patch: Partial<ItemRow>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  }, []);

  const markTransient = useCallback((id: string, v: string | null) => {
    setTransient((prev) => {
      const next = { ...prev };
      if (v) next[id] = v;
      else delete next[id];
      return next;
    });
  }, []);

  // Authoritative refetch — also what the run loop uses between phases.
  const fetchAll = useCallback(async (): Promise<{
    items: ItemRow[];
    gens: Record<string, GenRow>;
  }> => {
    const supabase = createClient();
    const [{ data: b }, { data: its }, { data: gs }] = await Promise.all([
      supabase.from("bulk_batches").select("*").eq("id", batchId).maybeSingle(),
      supabase.from("bulk_items").select(ITEM_COLS).eq("batch_id", batchId).order("idx"),
      supabase.from("generations").select(GEN_COLS).eq("batch_id", batchId),
    ]);
    if (b) setBatch(b as BatchRow);
    const itemList = (its ?? []) as ItemRow[];
    setItems(itemList);
    const genMap: Record<string, GenRow> = {};
    for (const g of (gs ?? []) as GenRow[]) genMap[g.id] = g;
    setGens((prev) => {
      const merged = { ...prev };
      for (const g of Object.values(genMap)) {
        const cur = merged[g.id];
        if (!cur || GEN_RANK[g.status] >= GEN_RANK[cur.status]) merged[g.id] = { ...cur, ...g };
      }
      return merged;
    });
    return { items: itemList, gens: genMap };
  }, [batchId]);

  // Hydrate + Realtime mirror.
  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || cancelled) return;

      channel = supabase
        .channel(`bulk-batch-${batchId}-${crypto.randomUUID()}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "generations", filter: `user_id=eq.${user.id}` },
          (payload) => {
            const row = payload.new as GenRow;
            if (!row?.id || row.batch_id !== batchId) return;
            mergeGen(row);
            if (row.status === "failed") window.dispatchEvent(new Event("credits-changed"));
          },
        )
        .subscribe();

      const { data: b } = await supabase
        .from("bulk_batches")
        .select("*")
        .eq("id", batchId)
        .maybeSingle();
      if (cancelled) return;
      if (!b) {
        setNotFound(true);
        return;
      }
      await fetch("/api/reconcile", { method: "POST" }).catch(() => {});
      await fetchAll();
    })();

    return () => {
      cancelled = true;
      if (channel) supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [batchId]);

  // Slow fallback while anything is non-terminal — the only resolver in local
  // dev (no reachable webhook) and the safety net for dropped Realtime. Also
  // picks up caption progress written by another tab.
  useEffect(() => {
    const t = setInterval(async () => {
      const active = itemsRef.current.some((it) => {
        const s = itemState(it, gensRef.current, {});
        return s !== "done" && s !== "failed";
      });
      if (!active || itemsRef.current.length === 0) return;
      await fetch("/api/reconcile", { method: "POST" }).catch(() => {});
      await fetchAll();
    }, FALLBACK_MS);
    return () => clearInterval(t);
  }, [fetchAll]);

  const runLoop = useCallback(async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    cancelRef.current = false;
    setRunning(true);
    setNotice(null);
    try {
      // ── phase 1: caption everything that needs it ──
      const { items: fresh } = await fetchAll();
      const toCaption = fresh.filter((it) => !it.prompt?.trim());
      const captioned = new Set(fresh.filter((it) => it.prompt?.trim()).map((it) => it.id));
      const captionOne = async (it: ItemRow) => {
        if (cancelRef.current) return;
        markTransient(it.id, "captioning");
        try {
          const res = await fetch("/api/bulk/caption", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ itemId: it.id }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
          captioned.add(it.id);
          setItemPatch(it.id, { prompt: data.prompt, status: "captioned", error: null });
        } catch (e) {
          setItemPatch(it.id, {
            status: "failed",
            error: `caption: ${e instanceof Error ? e.message : e}`,
          });
        } finally {
          markTransient(it.id, null);
        }
      };
      // Phase O repeats: sibling items share a source_url and must get ONE
      // Grok caption per image. Caption the first of each source in wave 1;
      // wave 2 (the duplicates) then hits the server's sibling-copy path —
      // two waves so a duplicate can never race its original into Grok.
      const seenSource = new Set<string>();
      const firstOfSource: ItemRow[] = [];
      const duplicates: ItemRow[] = [];
      for (const it of toCaption) {
        if (seenSource.has(it.source_url)) duplicates.push(it);
        else {
          seenSource.add(it.source_url);
          firstOfSource.push(it);
        }
      }
      await parallel(firstOfSource, CAPTION_PARALLEL, captionOne);
      if (cancelRef.current) return;
      await parallel(duplicates, CAPTION_PARALLEL, captionOne);
      if (cancelRef.current) return;

      // ── phase 2: all captions settled — submit every runnable item ──
      const { items: fresh2, gens: freshGens } = await fetchAll();
      const toSubmit = fresh2.filter((it) => {
        if (!it.prompt?.trim() || !captioned.has(it.id)) return false;
        const gen = it.generation_id ? freshGens[it.generation_id] : undefined;
        return !gen || gen.status === "failed";
      });
      let stop = false;
      await parallel(toSubmit, SUBMIT_PARALLEL, async (it) => {
        if (cancelRef.current || stop) return;
        markTransient(it.id, "submitting");
        try {
          const res = await fetch("/api/bulk/generate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ itemId: it.id }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
          setItemPatch(it.id, { generation_id: data.generationId, error: null });
          if (!data.skipped) {
            mergeGen({
              id: data.generationId,
              batch_id: batchId,
              status: "pending",
              prompt: null,
              image_urls: null,
              error: null,
              created_at: new Date().toISOString(),
              completed_at: null,
            });
          }
          window.dispatchEvent(new Event("credits-changed"));
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          setItemPatch(it.id, { error: `submit: ${msg}` });
          // Out of credits ends the batch deterministically — every further
          // submit would fail the same way.
          if (msg.includes("out of credits")) stop = true;
        } finally {
          markTransient(it.id, null);
        }
      });
      if (stop) setNotice("Ran out of credits — remaining images were not submitted.");
    } finally {
      runningRef.current = false;
      setRunning(false);
    }
  }, [batchId, fetchAll, markTransient, mergeGen, setItemPatch]);

  // Arriving from setup with ?run=1 — kick off once, then clean the URL.
  useEffect(() => {
    if (autoStarted.current || !batch || items.length === 0) return;
    if (searchParams.get("run") !== "1") return;
    if (batch.status !== "preparing" && batch.status !== "running") return;
    autoStarted.current = true;
    router.replace(`/bulk/${batchId}`);
    runLoop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [batch, items.length]);

  // When everything settles, flip the batch to done (once, not if cancelled).
  useEffect(() => {
    if (running || doneMarked.current) return;
    if (!batch || batch.status !== "running" || items.length === 0) return;
    const allSettled = items.every((it) => {
      const s = itemState(it, gens, {});
      return s === "done" || s === "failed";
    });
    if (!allSettled) return;
    doneMarked.current = true;
    fetch("/api/bulk/batch", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ batchId, status: "done" }),
    })
      .then(() => setBatch((b) => (b && b.status === "running" ? { ...b, status: "done" } : b)))
      .catch(() => {
        doneMarked.current = false;
      });
  }, [running, items, gens, batch, batchId]);

  async function cancel() {
    cancelRef.current = true;
    await fetch("/api/bulk/batch", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ batchId, status: "cancelled" }),
    }).catch(() => {});
    setBatch((b) => (b ? { ...b, status: "cancelled" } : b));
    setNotice("Cancelled — nothing further will be submitted; jobs already queued will finish.");
  }

  async function downloadZip() {
    const done = items
      .map((it) => ({ it, gen: it.generation_id ? gens[it.generation_id] : undefined }))
      .filter((x) => x.gen?.status === "completed" && x.gen.image_urls?.[0]);
    if (done.length === 0) return;
    setZipping(true);
    setNotice(null);
    setZipProgress({ label: `fetching 0/${done.length}`, pct: 0 });
    try {
      const zip = new JSZip();
      let failures = 0;
      let fetched = 0;
      await parallel(done, 4, async ({ it, gen }) => {
        try {
          const raw = gen!.image_urls![0];
          // A unique query param dodges BOTH caches that serve CORS-less copies:
          // the browser's opaque <img> entry AND — the real culprit —
          // Cloudflare's edge, which HITs on objects cached before the bucket
          // CORS rule (or from no-Origin <img> loads) and returns them with no
          // access-control-allow-origin. A fresh key forces a MISS → R2 →
          // proper CORS headers. cache: "reload" alone can't reach past the edge.
          const url = `${raw}${raw.includes("?") ? "&" : "?"}cors=${Date.now()}-${it.idx}`;
          let res: Response | null = null;
          for (let attempt = 0; attempt < 3 && !res?.ok; attempt++) {
            if (attempt) await new Promise((r) => setTimeout(r, 400 * attempt));
            res = await fetch(url, { cache: "reload", mode: "cors" }).catch(() => null);
          }
          if (!res?.ok) throw new Error(res ? String(res.status) : "fetch failed");
          const ext = url.match(/\.(png|jpe?g|webp)(\?|$)/i)?.[1] ?? "png";
          zip.file(`${String(it.idx + 1).padStart(3, "0")}.${ext}`, await res.blob());
        } catch {
          failures++;
        } finally {
          fetched++;
          setZipProgress({
            label: `fetching ${fetched}/${done.length}`,
            pct: (fetched / done.length) * 70,
          });
        }
      });
      if (Object.keys(zip.files).length === 0) {
        setNotice(
          "Couldn't fetch any images for the zip — if images display but won't zip, the R2 bucket needs a CORS rule for this origin.",
        );
        return;
      }
      const blob = await zip.generateAsync({ type: "blob" }, (meta) =>
        setZipProgress({
          label: `compressing ${Math.round(meta.percent)}%`,
          pct: 70 + meta.percent * 0.3,
        }),
      );
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${batch?.name || "bulk"}-${batchId.slice(0, 8)}.zip`;
      a.click();
      URL.revokeObjectURL(a.href);
      if (failures > 0) {
        setNotice(`${failures} image(s) couldn't be fetched into the zip — still viewable below.`);
      }
    } finally {
      setZipping(false);
      setZipProgress(null);
    }
  }

  if (notFound) {
    return (
      <div className="wrap">
        <StudioHeader />
        <div className="placeholder">Batch not found (or it isn&apos;t yours).</div>
      </div>
    );
  }

  const counts = { done: 0, failed: 0, active: 0, waiting: 0 };
  for (const it of items) {
    const s = itemState(it, gens, transient);
    if (s === "done") counts.done++;
    else if (s === "failed") counts.failed++;
    else if (s === "pending" || s === "captioned") counts.waiting++;
    else counts.active++;
  }
  const settled = counts.done + counts.failed;
  const pct = items.length > 0 ? Math.round((settled / items.length) * 100) : 0;
  const showResume =
    !running &&
    batch != null &&
    batch.status !== "cancelled" &&
    items.length > 0 &&
    settled < items.length;
  const showRetry =
    !running && batch != null && batch.status !== "cancelled" && counts.failed > 0 &&
    settled === items.length;

  return (
    <div className="wrap">
      <StudioHeader />
      <div className="lab-head">
        <h2 className="txn-title">
          {batch?.name || "Bulk batch"}{" "}
          {batch && <span className={`bulk-badge bulk-badge--${batch.status}`}>{batch.status}</span>}
        </h2>
        <p className="packs-hint">
          {batch?.params?.templateName
            ? `template “${batch.params.templateName}” · `
            : batch?.params?.trigger
              ? `character “${batch.params.trigger}” · `
              : ""}
          {batch?.params?.aspect === "source"
            ? `source aspect ~${batch?.params?.mp ?? 2.2} MP`
            : batch?.params?.width && batch?.params?.height
              ? `${batch.params.width}×${batch.params.height}`
              : "3:4 (1288×1712)"}{" "}
          ·{" "}
          {batch?.params?.denoise != null ? `denoise ${batch.params.denoise} · ` : ""}
          {(batch?.params?.repeats ?? 1) > 1 ? `×${batch?.params?.repeats} per image · ` : ""}
          {items.length} generation{items.length === 1 ? "" : "s"} — captions first, then all jobs queue at once;
          progress is live and survives reloads.
        </p>
      </div>

      <div className="bulk-toolbar">
        <div className="bulk-progress" title={`${settled}/${items.length} settled`}>
          <div className="bulk-progress-fill" style={{ width: `${pct}%` }} />
        </div>
        <span className="bulk-counts">
          {counts.done} done
          {counts.failed > 0 ? ` · ${counts.failed} failed` : ""}
          {counts.active > 0 ? ` · ${counts.active} working` : ""}
          {counts.waiting > 0 ? ` · ${counts.waiting} waiting` : ""} / {items.length}
        </span>
        {(showResume || showRetry) && (
          <button type="button" className="add-lora add-lora--accent" onClick={runLoop}>
            {showRetry ? `Retry ${counts.failed} failed` : "Resume"}
          </button>
        )}
        {(running || showResume) && (
          <button type="button" className="add-lora" onClick={cancel}>
            Cancel
          </button>
        )}
        {counts.done > 0 && (
          <>
            <button type="button" className="add-lora" disabled={zipping} onClick={downloadZip}>
              {zipping ? (zipProgress?.label ?? "Zipping…") : `Download all (${counts.done})`}
            </button>
            {zipProgress && (
              <div className="bulk-progress" title={zipProgress.label} style={{ marginTop: 6 }}>
                <div className="bulk-progress-fill" style={{ width: `${zipProgress.pct}%` }} />
              </div>
            )}
          </>
        )}
      </div>

      {notice && <div className="banner banner--warn">{notice}</div>}

      <div className="bulk-list">
        {items.map((it) => {
          const s = itemState(it, gens, transient);
          const gen = it.generation_id ? gens[it.generation_id] : undefined;
          const resultUrl = gen?.status === "completed" ? gen.image_urls?.[0] : undefined;
          const finalPrompt =
            gen?.prompt ||
            (it.prompt && batch?.params?.trigger
              ? `${batch.params.trigger}, Iphone 16 PRO max, HDR quality, ${it.prompt}`
              : it.prompt);
          const errText = s === "failed" ? (gen?.error ?? it.error) : null;
          return (
            <div key={it.id} className={`bulk-row bulk-row--${s}`}>
              <a className="bulk-cell-img" href={it.source_url} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={it.source_url} alt={`source ${it.idx + 1}`} loading="lazy" />
              </a>
              <div className="bulk-cell-img bulk-cell-result">
                {resultUrl ? (
                  <a href={resultUrl} target="_blank" rel="noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={resultUrl} alt={`result ${it.idx + 1}`} loading="lazy" />
                  </a>
                ) : s === "failed" ? (
                  <span className="bulk-x">✕</span>
                ) : (
                  <span className="spinner" />
                )}
              </div>
              <div className="bulk-cell-meta">
                <div className="dcard-meta">
                  <b>#{it.idx + 1}</b>
                  <span className={`bulk-badge bulk-badge--${s}`}>{s}</span>
                  {gen?.completed_at && gen.created_at && gen.status === "completed" && (
                    <span className="muted">
                      {((new Date(gen.completed_at).getTime() -
                        new Date(gen.created_at).getTime()) /
                        1000).toFixed(0)}
                      s
                    </span>
                  )}
                  {resultUrl && (
                    <button
                      type="button"
                      className="char-mini"
                      title="load this generation's exact inputs into the studio"
                      onClick={() => router.push(`/?reuse=${gen!.id}`)}
                    >
                      reuse →
                    </button>
                  )}
                </div>
                {errText && <div className="err-text">{errText}</div>}
                {finalPrompt && (
                  <details className="bulk-prompt">
                    <summary>prompt</summary>
                    <p>{finalPrompt}</p>
                  </details>
                )}
              </div>
            </div>
          );
        })}
        {items.length === 0 && !notFound && <div className="placeholder">Loading batch…</div>}
      </div>
    </div>
  );
}

export default function BulkBatchPageWrapper() {
  return (
    <Suspense>
      <BulkBatchPage />
    </Suspense>
  );
}
