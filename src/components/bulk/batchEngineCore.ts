// The batch engine, framework-free. One EngineCore per batch lives in a
// module-level registry, so the run loop belongs to the browser realm, not to
// a screen: navigating Bulk ⇄ Batch monitor mid-run never interrupts or
// restarts it, and the `running` guard is realm-wide — at most one loop per
// batch per tab, by construction. Two TABS (or one tab reloaded mid-run — the
// old realm's sent requests still finish on the server) are not covered by it:
// since 2026-09-26 generate-wan claims each clip server-side (one submitter per
// item; the loser answers { skipped, claimed }), and submitDue below skips a clip
// that already has a live generation, linked or not.
//
// Only Wan 3.0 clips batches run (kind "wan", docs/CHARACTERS_BULK_WAN.md
// §8.4): two phases in runWan — Gemini's analysis per clip (3 in flight, only
// when the batch asked for it), then one Wan submit per clip (2 in flight) on
// the user's own Atlas key. Phase results flow through values returned by each
// call, never re-read from UI state mid-run.
// Every other batch is READ here, never run: old image batches (the caption →
// submit loop went with the image pipeline, 2026-09-26 — tag
// image-pipeline-final) and old SKY pairs batches (2026-09-24). Their monitor
// hydrates, polls the reconcile sweep and zips like before; runLoop only says
// why it stops.

import { createClient } from "@/lib/supabase/client";
import { parallel } from "@/lib/parallel";
import { isWanBatch } from "@/lib/bulkKind";
import type { WanBatchParams, WanItemParams } from "@/lib/bulkWan";
import { itemState, isSettled } from "@/components/bulk/bulkDerive";

export type BatchParams = {
  templateId?: string;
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
  // Old SKY video (pairs) batches (retired 2026-09-24) — still stored, read
  // only so the monitor can render them. kind absent = image batch.
  kind?: string;
  wanLoraUrl?: string;
  wanLoraStrength?: number;
  poseStrength?: number;
  poseEnd?: number;
  costPerItem?: number;
  // frames batches: captured-frame url → the ORIGINAL video it was scrubbed
  // from (remote/board-sent videos only). Cosmetic provenance — lets
  // Send-to-Board show the video as the row's input instead of the frame.
  frameOrigins?: Record<string, string>;
} & Partial<Omit<WanBatchParams, "kind" | "costPerItem">>; // Wan clips batches (kind "wan")

export type BatchRow = {
  id: string;
  name: string | null;
  total: number;
  status: string; // preparing | running | done | cancelled
  params: BatchParams | null;
  created_at: string;
};

export type ItemRow = {
  id: string;
  idx: number;
  source_url: string; // image batches: source image · video batches: DRIVING VIDEO
  width: number | null; // video batches: the pair's OUTPUT preset dims
  height: number | null;
  prompt: string | null;
  status: string; // pending | captioned | failed (failed = caption failed)
  error: string | null;
  generation_id: string | null;
  // Phase Z6 — video pairs (null on image batches / pre-migration rows)
  pair_url: string | null; // the character reference image
  fps: number | null;
  max_seconds: number | null;
  // Bulk Wan (phase-ac) — a clip's own data; read for Wan batches only
  // (WAN_ITEM_COLS), absent on every other batch
  params?: WanItemParams | null;
};

export type GenRow = {
  id: string;
  batch_id: string | null;
  status: string; // pending | processing | completed | failed
  prompt: string | null;
  image_urls: string[] | null;
  error: string | null;
  created_at: string;
  completed_at: string | null;
  params: Record<string, unknown> | null;
};

const GEN_COLS =
  "id, batch_id, status, prompt, image_urls, error, created_at, completed_at, params";
const ITEM_COLS =
  "id, idx, source_url, width, height, prompt, status, error, generation_id, pair_url, fps, max_seconds";
/** a Wan batch's items also carry bulk_items.params (phase-ac — a Wan batch cannot exist
 *  without that column, so image batches keep reading ITEM_COLS on any database) */
const WAN_ITEM_COLS = `${ITEM_COLS}, params`;
export const FALLBACK_MS = 6000;
const WAN_ANALYZE_PARALLEL = 8; // Gemini calls in flight (each ≈ 10–20 s, app spend) — 8 since 2026-09-26 (Daniel)
export const WAN_SUBMIT_PARALLEL = 8; // Wan submits in flight (each downloads the clip and uploads to Atlas) — 8 since 2026-09-26 (Daniel)
export const WAN_NO_KEY_NOTICE = "Save your Atlas key first — Account menu";
/** An old image batch can't be resumed (its monitor offers no Resume / Retry anyway). */
const IMAGES_REMOVED_NOTICE = "This image batch can't be resumed — the image pipeline was removed on 2026-09-26.";

const GEN_RANK: Record<string, number> = { pending: 0, processing: 1, completed: 2, failed: 2 };

/** The item ids with a pending / processing generation (params.bulk.itemId, written by
 *  startWanJob) — the same rule as generate-wan's second belt (2026-09-26). */
function liveItemIds(gens: Record<string, GenRow>): Set<string> {
  const out = new Set<string>();
  for (const g of Object.values(gens)) {
    if (g.status !== "pending" && g.status !== "processing") continue;
    const bulk = g.params?.bulk;
    if (bulk && typeof bulk === "object" && "itemId" in bulk && typeof bulk.itemId === "string") out.add(bulk.itemId);
  }
  return out;
}

export type EngineSnap = {
  batch: BatchRow | null;
  notFound: boolean;
  items: ItemRow[];
  gens: Record<string, GenRow>;
  transient: Record<string, string>;
  running: boolean;
  zipping: boolean;
  zipProgress: { label: string; pct: number } | null;
  notice: string | null;
};

const EMPTY_SNAP: Omit<EngineSnap, "batch"> & { batch: null } = {
  batch: null,
  notFound: false,
  items: [],
  gens: {},
  transient: {},
  running: false,
  zipping: false,
  zipProgress: null,
  notice: null,
};

export class EngineCore {
  readonly batchId: string;
  private snap: EngineSnap = { ...EMPTY_SNAP };
  private listeners = new Set<() => void>();
  private cancelFlag = false;
  /** survives navigation: the settle→PATCH-done write fires once per batch */
  private doneMarked = false;

  constructor(batchId: string) {
    this.batchId = batchId;
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getSnapshot = (): EngineSnap => this.snap;

  private patch(p: Partial<EngineSnap>) {
    this.snap = { ...this.snap, ...p };
    for (const fn of this.listeners) fn();
  }

  mergeGen = (row: GenRow) => {
    const cur = this.snap.gens[row.id];
    // Never let an optimistic/stale status downgrade a further-along one.
    if (cur && GEN_RANK[cur.status] > GEN_RANK[row.status]) return;
    this.patch({ gens: { ...this.snap.gens, [row.id]: { ...cur, ...row } } });
  };

  private setItemPatch(id: string, p: Partial<ItemRow>) {
    this.patch({
      items: this.snap.items.map((it) => (it.id === id ? { ...it, ...p } : it)),
    });
  }

  private markTransient(id: string, v: string | null) {
    const next = { ...this.snap.transient };
    if (v) next[id] = v;
    else delete next[id];
    this.patch({ transient: next });
  }

  /** true while any item is non-terminal — drives the fallback poll + ticks.
   *  On a CANCELLED batch only gen-backed work counts (jobs already queued
   *  still finish); never-submitted items stay "queued" forever and must not
   *  keep the poll alive. */
  hasActive(): boolean {
    const cancelled = this.snap.batch?.status === "cancelled";
    return this.snap.items.some((it) => {
      const s = itemState(it, this.snap.gens, {});
      if (isSettled(s)) return false;
      if (cancelled) return s === "queued" || s === "generating";
      return true;
    });
  }

  // Authoritative refetch — also what the run loop uses between phases.
  fetchAll = async (): Promise<{ items: ItemRow[]; gens: Record<string, GenRow> }> => {
    const supabase = createClient();
    const itemsQuery = (cols: string) =>
      supabase.from("bulk_items").select(cols).eq("batch_id", this.batchId).order("idx");
    const wanCols = isWanBatch(this.snap.batch?.params); // known after hydrate
    const [{ data: b }, { data: its }, { data: gs }] = await Promise.all([
      supabase.from("bulk_batches").select("*").eq("id", this.batchId).maybeSingle(),
      itemsQuery(wanCols ? WAN_ITEM_COLS : ITEM_COLS),
      supabase.from("generations").select(GEN_COLS).eq("batch_id", this.batchId),
    ]);
    let itemList = (its ?? []) as unknown as ItemRow[];
    // a Wan batch seen for the first time by this read: its items again, with their params
    if (!wanCols && b && isWanBatch(b.params)) {
      itemList = ((await itemsQuery(WAN_ITEM_COLS)).data ?? []) as unknown as ItemRow[];
    }
    const genMap: Record<string, GenRow> = {};
    for (const g of (gs ?? []) as GenRow[]) genMap[g.id] = g;
    const merged = { ...this.snap.gens };
    for (const g of Object.values(genMap)) {
      const cur = merged[g.id];
      if (!cur || GEN_RANK[g.status] >= GEN_RANK[cur.status]) merged[g.id] = { ...cur, ...g };
    }
    this.patch({
      ...(b ? { batch: b as BatchRow } : {}),
      items: itemList,
      gens: merged,
    });
    return { items: itemList, gens: genMap };
  };

  /** batch-row lookup on mount; flags notFound for the screen to handle.
   *  Hydrate first, reconcile after (2026-09-26): the rows render from a first fetchAll while the
   *  sweep runs beside it; once both are done fetchAll runs again (after the first resolved, so an
   *  older read never lands last). The promise still resolves only after that post-sweep read, so
   *  the caller's auto-resume decides on exactly the state it saw before. */
  hydrate = async (): Promise<boolean> => {
    const { data: b } = await createClient()
      .from("bulk_batches")
      .select("*")
      .eq("id", this.batchId)
      .maybeSingle();
    if (!b) {
      this.patch({ notFound: true });
      return false;
    }
    this.patch({ batch: b as BatchRow, notFound: false });
    const swept = fetch("/api/reconcile", { method: "POST" }).catch(() => {});
    await this.fetchAll();
    await swept;
    await this.fetchAll();
    return true;
  };

  reconcile = async () => {
    await fetch("/api/reconcile", { method: "POST" }).catch(() => {});
    await this.fetchAll();
  };

  /** Plain (auto-resume, Resume): runs whatever is missing. `retry` (the user's "Retry n failed"):
   *  also re-sends the Wan clips whose latest generation failed — each one a new paid prediction on
   *  the user's Atlas key, so a plain run never does. Only Wan batches run: an old SKY or image
   *  batch stops with a notice (its rows stay viewable). */
  runLoop = async (opts?: { retry?: boolean }) => {
    if (this.snap.running) return;
    this.cancelFlag = false;
    this.patch({ running: true, notice: null });
    try {
      const { items: fresh, gens: gens0 } = await this.fetchAll();
      // fetchAll just patched the batch row, so the kind is authoritative here.
      if (this.snap.batch?.params?.kind === "video") {
        this.patch({ notice: "This SKY video batch can't be resumed — the generator was removed." });
        return;
      }
      if (!isWanBatch(this.snap.batch?.params)) {
        this.patch({ notice: IMAGES_REMOVED_NOTICE });
        return;
      }
      await this.runWan(fresh, gens0, opts?.retry === true);
    } finally {
      this.patch({ running: false });
    }
  };

  /** A Wan 3.0 clips batch (§8.4), inside runLoop (which owns `running`):
   *  phase 1 — only when the batch asked for Gemini: every clip without an analysis — never
   *    analyzed, or its analysis failed ("analysis: …": re-run by any run, app spend of ≈ $0.01)
   *    → /api/bulk/analyze-wan, WAN_ANALYZE_PARALLEL at a time, shown as "analyzing";
   *  phase 2 — refetch; every clip that is ready (analyzed when the batch asked for it) and has no
   *    generation yet → /api/bulk/generate-wan, WAN_SUBMIT_PARALLEL at a time. A clip whose latest
   *    generation failed is sent again only by a `retry` run (the user's "Retry n failed"): every
   *    resend is a new paid prediction on the user's Atlas key, so auto-resume, Resume and the poll
   *    never make one (the clip shows failed, with the Retry chip).
   *  A 409 (cancelled elsewhere) stops quietly; a 428 (no Atlas key) stops with a notice and blames
   *  no clip. Nothing here moves credits: Wan is BYOK. */
  private runWan = async (fresh: ItemRow[], gens0: Record<string, GenRow>, retry: boolean) => {
    const analyze = this.snap.batch?.params?.analyze === true;
    const analysisDue = (it: ItemRow) =>
      analyze && !it.params?.analysis && (it.status !== "failed" || (it.error ?? "").startsWith("analysis:"));
    // DB truth: a clip whose analysis failed (status failed) or never landed is never sent
    const submitDue = (it: ItemRow, gens: Record<string, GenRow>, live: Set<string>) => {
      if (it.status === "failed" || (analyze && !it.params?.analysis)) return false;
      // a live generation for this clip, linked or not yet (2026-09-26: a submit in flight writes
      // the link only when it returns, ~10 s — a run in that window re-sent the clip, paid twice)
      if (live.has(it.id)) return false;
      if (!it.generation_id) return true; // never produced a generation row
      if (!retry) return false; // a resend = a new paid prediction: the user's Retry only
      const gen = gens[it.generation_id];
      return !gen || gen.status === "failed"; // generate-wan itself skips a live one
    };

    // Retry-after-settle: a done batch with real work is running again (the next settle re-marks it)
    const live0 = liveItemIds(gens0);
    if (this.snap.batch?.status === "done" && fresh.some((it) => analysisDue(it) || submitDue(it, gens0, live0))) {
      this.doneMarked = false;
      await fetch("/api/bulk/batch", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ batchId: this.batchId, status: "running" }),
      }).catch(() => {});
      if (this.snap.batch) this.patch({ batch: { ...this.snap.batch, status: "running" } });
    }

    // ── phase 1: Gemini's analysis, one call per clip ──
    await parallel(fresh.filter(analysisDue), WAN_ANALYZE_PARALLEL, async (it) => {
      if (this.cancelFlag) return;
      this.markTransient(it.id, "analyzing");
      try {
        const res = await fetch("/api/bulk/analyze-wan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ itemId: it.id }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 409) {
          this.cancelFlag = true;
          return;
        }
        if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
        this.setItemPatch(it.id, {
          status: "captioned",
          error: null,
          prompt: typeof data.prompt === "string" ? data.prompt : it.prompt,
          params: { ...it.params, analysis: data.analysis, analysisUsd: data.usd },
        });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        this.setItemPatch(it.id, { status: "failed", error: msg.startsWith("analysis:") ? msg : `analysis: ${msg}` });
      } finally {
        this.markTransient(it.id, null);
      }
    });
    if (this.cancelFlag) return;

    // ── phase 2: every analysis settled — submit each ready clip ──
    const { items: fresh2, gens: freshGens } = await this.fetchAll();
    const live2 = liveItemIds(freshGens);
    let noKey = false;
    await parallel(fresh2.filter((it) => submitDue(it, freshGens, live2)), WAN_SUBMIT_PARALLEL, async (it) => {
      if (this.cancelFlag || noKey) return;
      this.markTransient(it.id, "submitting");
      try {
        const res = await fetch("/api/bulk/generate-wan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ itemId: it.id }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 409) {
          // batch cancelled from another tab — stop, don't stamp errors
          this.cancelFlag = true;
          return;
        }
        if (res.status === 428 || data.error === "no_atlas_key") {
          // every further submit would fail the same way: stop, blame no clip
          noKey = true;
          return;
        }
        if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
        // another request holds this clip's claim (another tab, a run before a reload): its own
        // link lands with the next refetch — leave the row as it is (2026-09-26)
        if (data.claimed) return;
        this.setItemPatch(it.id, { generation_id: data.generationId, error: null });
        if (!data.skipped) {
          this.mergeGen({
            id: data.generationId,
            batch_id: this.batchId,
            status: "pending",
            prompt: null,
            image_urls: null,
            error: null,
            created_at: new Date().toISOString(),
            completed_at: null,
            // the Atlas estimate rides along until the real row lands (the cost card reads it)
            params: typeof data.usd === "number" ? { wan: true, atlasUsd: data.usd } : null,
          });
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        this.setItemPatch(it.id, { error: msg.startsWith("submit:") ? msg : `submit: ${msg}` });
      } finally {
        this.markTransient(it.id, null);
      }
    });
    if (noKey) this.patch({ notice: WAN_NO_KEY_NOTICE });
  };

  cancel = async () => {
    this.cancelFlag = true;
    await fetch("/api/bulk/batch", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ batchId: this.batchId, status: "cancelled" }),
    }).catch(() => {});
    this.patch({
      batch: this.snap.batch ? { ...this.snap.batch, status: "cancelled" } : null,
      notice: "Cancelled — nothing further will be submitted; jobs already queued will finish.",
    });
  };

  // When everything settles, flip the batch to done (once, not if cancelled).
  // Called from the hook's settle effect; the once-guard lives here so it
  // survives screen switches.
  maybeMarkDone = () => {
    const { batch, items, gens, running } = this.snap;
    if (running || this.doneMarked) return;
    if (!batch || batch.status !== "running" || items.length === 0) return;
    const allSettled = items.every((it) => isSettled(itemState(it, gens, {})));
    if (!allSettled) return;
    this.doneMarked = true;
    fetch("/api/bulk/batch", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ batchId: this.batchId, status: "done" }),
    })
      .then(() => {
        const b = this.snap.batch;
        if (b && b.status === "running") this.patch({ batch: { ...b, status: "done" } });
      })
      .catch(() => {
        this.doneMarked = false;
      });
  };

  downloadZip = async () => {
    const { items, gens, batch } = this.snap;
    const done = items
      .map((it) => ({ it, gen: it.generation_id ? gens[it.generation_id] : undefined }))
      .filter((x) => x.gen?.status === "completed" && x.gen.image_urls?.[0]);
    if (done.length === 0 || this.snap.zipping) return;
    this.patch({
      zipping: true,
      notice: null,
      zipProgress: { label: `fetching 0/${done.length}`, pct: 0 },
    });
    try {
      const JSZip = (await import("jszip")).default; // zip code loads on demand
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
          // videos ride the same zip — never file an .mp4 as .png
          const ext = raw.match(/\.(png|jpe?g|webp|gif|mp4|webm|mov)(\?|$)/i)?.[1]
            ?? ((res.headers.get("content-type") ?? "").startsWith("video/") ? "mp4" : "png");
          zip.file(`${String(it.idx + 1).padStart(3, "0")}.${ext}`, await res.blob());
        } catch {
          failures++;
        } finally {
          fetched++;
          this.patch({
            zipProgress: {
              label: `fetching ${fetched}/${done.length}`,
              pct: (fetched / done.length) * 70,
            },
          });
        }
      });
      if (Object.keys(zip.files).length === 0) {
        this.patch({
          notice:
            "Couldn't fetch any images for the zip — if images display but won't zip, the R2 bucket needs a CORS rule for this origin.",
        });
        return;
      }
      const blob = await zip.generateAsync({ type: "blob" }, (meta) =>
        this.patch({
          zipProgress: {
            label: `compressing ${Math.round(meta.percent)}%`,
            pct: 70 + meta.percent * 0.3,
          },
        }),
      );
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${batch?.name || "bulk"}-${this.batchId.slice(0, 8)}.zip`;
      a.click();
      URL.revokeObjectURL(a.href);
      if (failures > 0) {
        this.patch({
          notice: `${failures} image(s) couldn't be fetched into the zip — still viewable in the rows.`,
        });
      }
    } finally {
      this.patch({ zipping: false, zipProgress: null });
    }
  };
}

const registry = new Map<string, EngineCore>();

export function getEngine(batchId: string): EngineCore {
  let core = registry.get(batchId);
  if (!core) {
    core = new EngineCore(batchId);
    registry.set(batchId, core);
  }
  return core;
}
