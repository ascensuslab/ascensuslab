"use client";

// One clip of a Bulk › Upscale batch, in the monitor's side panel (2026-09-30, opus5-changes/2026-09-30-bulk-upscale/
// PLAN.md — WanItemDetail's pattern: a click on a row swaps the batch rail for this; the same row, Escape or
// "← Batch" bring it back). Read-only over the engine snapshot (items + gens), so Realtime and the reconcile
// flow in:
//   1. The clip — the output (its first frame; a click opens the lightbox), the clip's id, name, length and
//      frame, and the Atlas key it ran on once a row exists (History's words: rowAtlasKey + keyRefText);
//   2. Source · output — Studio's own lightbox rail for an upscale (UpscaleRail, UpscaleRailParts.tsx — fed
//      this clip as a feed Job: "720p · 60 fps" + when / took, the source's first frame (the file in a new
//      tab), source · engine · output · length · cost · file; the failure verbatim). Its state pill is hidden
//      here (stone.css .st-umdet-rail) — the clip's own pill above says it in the monitor's words ("sending",
//      "never sent" — the rail only knows the feed's three);
//   3. The actions — Studio's foot (UpscaleFoot: Download original — the mirrored mp4, byte for byte, its
//      size — and Run again = this clip's source + resolution in Studio › Upscale, `/?reuse=<row>`), or for a
//      failed clip Retry (the engine's retryLoop, the row's Retry: every failed clip, and it says so).
// Also here, pure, for the monitor's rows (UpscaleMonitor imports them — one direction, no cycle): a clip's
// generation (its linked row, else the unlinked live one of a submit in flight — swapRowView.unlinkedLive, the
// same params.bulk.itemId rule), its state and words, the counts, its name / frame, and the clip as a feed Job.
// INSTANT (2026-10-06, docs/INSTANT.md): the output (else the source) is its poster still — VideoStill, never the mp4 at rest.

import { useRouter } from "next/navigation";
import SidePanel from "@/components/ui/SidePanel";
import StatusPill, { type PillState } from "@/components/ui/StatusPill";
import { useKeyMeta } from "@/components/rail/AccountPopover";
import { clipId } from "@/components/bulk/ClipGrid";
import VideoStill from "@/components/ui/VideoStill";
import { unlinkedLive } from "@/components/bulk/swapRowView";
import type { UpscaleBatchView } from "@/components/bulk/batchData";
import type { GenRow } from "@/components/bulk/batchEngineCore";
import type { SlotView, SourceGroup } from "@/components/bulk/bulkDerive";
import type { BatchEngine } from "@/components/bulk/useBatchEngine";
import { fmtClock } from "@/components/bar/RunColumn";
import { UpscaleFoot, UpscaleRail } from "@/components/studio/UpscaleRailParts";
import { keyRefText, rowAtlasKey } from "@/lib/atlasKeys";
import { rowToJob, type Job } from "@/lib/jobs";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const posNum = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

// ── a clip's row, pure ───────────────────────────────────────────────────────

/** Where a clip is:
 *    unsent    — no generation yet, nothing in flight (waiting for the loop; "never sent" once cancelled)
 *    sending   — the loop's submit is in flight (the server downloads + measures the clip, then Atlas),
 *                or its row is in and Atlas has not answered yet (pending)
 *    upscaling — at Atlas (processing)
 *    done · failed */
export type UpscaleClipState = "unsent" | "sending" | "upscaling" | "done" | "failed";

/** The generation a clip shows: its linked one, else the live one of a submit in flight (the row lands by
 *  Realtime before the submit answers and links it). */
export function upscaleClipGen(slot: SlotView, gens: Record<string, GenRow>): GenRow | undefined {
  return slot.gen ?? unlinkedLive(slot.item.id, gens);
}

export function upscaleClipState(slot: SlotView, gen: GenRow | undefined): UpscaleClipState {
  if (slot.state === "done") return "done";
  if (slot.state === "failed") return "failed";
  if (gen?.status === "processing") return "upscaling";
  if (gen?.status === "pending" || slot.state === "submitting") return "sending";
  return "unsent";
}

/** The row's status word, its tone and the detail's pill (the Wan monitor's "● done / … / failed"). */
export function upscaleClipStatus(st: UpscaleClipState, cancelled: boolean): { word: string; tone: "ok" | "run" | "wait" | "bad"; pill: PillState } {
  switch (st) {
    case "done":
      return { word: "done", tone: "ok", pill: "done" };
    case "failed":
      // Atlas bills no failed task (UpscaleRail says the same)
      return { word: "failed · nothing charged", tone: "bad", pill: "failed" };
    case "upscaling":
      return { word: "upscaling", tone: "run", pill: "running" };
    case "sending":
      return { word: "sending", tone: "run", pill: "running" };
    default:
      return { word: cancelled ? "never sent" : "queued", tone: "wait", pill: "queued" };
  }
}

/** The four counts over the clips: running = sent and not settled (sending or upscaling), queued = not sent
 *  yet ("never sent" once cancelled); `unsent` = the ones Resume would send. */
export type UpscaleClipCounts = { total: number; done: number; running: number; queued: number; failed: number; unsent: number };
export function upscaleClipCounts(groups: readonly SourceGroup[], gens: Record<string, GenRow>): UpscaleClipCounts {
  const c: UpscaleClipCounts = { total: groups.length, done: 0, running: 0, queued: 0, failed: 0, unsent: 0 };
  for (const g of groups) {
    const slot = g.slots[0];
    if (!slot) continue;
    const st = upscaleClipState(slot, upscaleClipGen(slot, gens));
    if (st === "done") c.done++;
    else if (st === "failed") c.failed++;
    else if (st === "unsent") {
      c.queued++;
      c.unsent++;
    } else c.running++;
  }
  return c;
}

/** The staged file's name, else the URL's. */
export function upscaleClipName(it: SlotView["item"]): string {
  const own = str(obj(it.params).name);
  if (own) return own;
  const last = it.source_url.split("?")[0].split("/").pop() || "clip";
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}
/** "720×1280" (the item's columns, else its params), "" when unknown. */
export function upscaleClipFrame(it: SlotView["item"]): string {
  const ip = obj(it.params);
  const w = posNum(it.width) || posNum(ip.width);
  const h = posNum(it.height) || posNum(ip.height);
  return w && h ? `${w}×${h}` : "";
}
/** The clip's length (s): its row's (the server's measure), else the item's. 0 = unknown. */
export function upscaleClipSeconds(it: SlotView["item"], gen: GenRow | undefined): number {
  return posNum(obj(obj(gen?.params).upscale).sourceSeconds) || posNum(obj(it.params).seconds);
}

/** A clip as the Studio's feed Job (what UpscaleRail / UpscaleFoot read): its generation through rowToJob
 *  (params.upscale completed from the batch — an engine's optimistic row carries only a part), else — not sent,
 *  sending, or refused before any row — a Job of the batch's snapshot (`since` = when it was queued). */
export function upscaleClipJob(slot: SlotView, gen: GenRow | undefined, v: UpscaleBatchView, since: number): Job {
  const it = slot.item;
  const secs = posNum(obj(it.params).seconds);
  const snap: Obj = {
    engine: v.engine,
    toolVersion: v.toolVersion,
    resolution: v.resolution,
    fps: v.fps,
    bitrate: v.bitrate,
    scene: v.scene,
    sourceId: null,
    sourceUrl: it.source_url,
    sourceSeconds: secs || null,
    usdPerSecond: v.usdPerSecond,
  };
  if (gen) {
    const gp = obj(gen.params);
    const own = obj(gp.upscale);
    return rowToJob({
      id: gen.id,
      provider_job_id: null,
      status: gen.status,
      prompt: gen.prompt,
      mode: "upscale",
      model: null,
      // the row's own figures win; a null the optimistic row carries never hides the snapshot's
      params: { ...gp, upscale: { ...snap, ...Object.fromEntries(Object.entries(own).filter(([, x]) => x !== null && x !== undefined)) } },
      image_urls: gen.image_urls,
      error: gen.error,
      created_at: gen.created_at,
      completed_at: gen.completed_at,
    });
  }
  const failed = slot.state === "failed";
  return {
    id: it.id,
    seed: 0,
    prompt: "",
    width: 0,
    height: 0,
    status: failed ? "error" : slot.state === "submitting" ? "submitting" : "queued",
    ...(failed ? { error: it.error ?? "failed" } : {}),
    startedAt: since,
    mode: "upscale",
    params: { upscale: snap },
  };
}

// ── the detail ───────────────────────────────────────────────────────────────

export default function UpscaleItemDetail({
  g,
  e,
  v,
  onBack,
  onOpen,
}: {
  g: SourceGroup;
  e: BatchEngine;
  v: UpscaleBatchView;
  onBack: () => void;
  /** open the output in the monitor's lightbox */
  onOpen: (itemId: string) => void;
}) {
  const router = useRouter();
  const { meta: keys } = useKeyMeta();
  const slot = g.slots[0];
  const it = slot.item;
  const gen = upscaleClipGen(slot, e.gens);
  const st = upscaleClipState(slot, gen);
  const cancelled = e.batch?.status === "cancelled";
  const status = upscaleClipStatus(st, cancelled);
  const id = clipId(g.firstIdx);
  const name = upscaleClipName(it);
  const frame = upscaleClipFrame(it);
  const secs = upscaleClipSeconds(it, gen);
  const failed = st === "failed";
  const active = st === "sending" || st === "upscaling";
  const out = st === "done" ? (gen?.image_urls?.[0] ?? null) : null;
  const since = e.batch ? new Date(e.batch.created_at).getTime() : e.now;
  const job = upscaleClipJob(slot, gen, v, since);
  const nFailed = e.counts.failed;

  return (
    <SidePanel bare className="st-mdet st-umdet" phone={{ open: true, onClose: onBack }}>
      <div className="st-mdet-head">
        <button type="button" className="st-link back" onClick={onBack} title="back to the batch · esc">
          ← Batch
        </button>
        <span className="st-spacer" />
        <span className="num dim">{id}</span>
      </div>
      <div className="st-mdet-body" data-item-id={it.id}>
        <section className="st-mdet-sec" data-sec="clip" aria-label="The clip">
          <div className="st-hsel">
            <button
              type="button"
              className="res"
              disabled={!out}
              onClick={() => out && onOpen(it.id)}
              title={out ? "open · ← → · i · esc" : undefined}
            >
              {out ? (
                <VideoStill src={out} hoverPlay={false} />
              ) : failed ? (
                <span className="wash" />
              ) : active ? (
                <span className="st-shimmer" />
              ) : (
                <VideoStill src={it.source_url} hoverPlay={false} />
              )}
            </button>
            <div className="facts">
              <b className="id">{id}</b>
              <span className="nm" title={name}>
                {name}
              </span>
              <span className="dim">
                {[secs ? fmtClock(secs) : "", frame].filter(Boolean).join(" · ") || "length and frame not measured yet"}
              </span>
              <StatusPill state={status.pill}>{status.word}</StatusPill>
              {gen && <span className="dim" data-gen-key>Key: {keyRefText(rowAtlasKey(gen, keys))}</span>}
            </div>
          </div>
        </section>

        <section className="st-mdet-sec st-umdet-rail" data-sec="upscale" aria-label="Source and output">
          <span className="st-h">Source · output</span>
          <UpscaleRail job={job} sourceTitle={name} />
        </section>
      </div>
      {(out || (failed && !cancelled)) && (
        <div className="st-mdet-acts">
          {out && gen ? (
            <UpscaleFoot job={job} onRunAgain={() => router.push(`/?reuse=${gen.id}`)} />
          ) : (
            // the engine's retryLoop — the row's Retry, the only resend path; generate-upscale's claim stops a
            // double submit. It re-sends EVERY failed clip (each a new upscale on the key), so the label says so.
            <button
              type="button"
              className="st-mbtn primary"
              disabled={e.running}
              title="Sends every failed clip again — a new upscale on your Atlas key each"
              onClick={() => void e.retryLoop()}
            >
              {nFailed > 1 ? `Retry all ${nFailed} failed` : "Retry this clip"}
            </button>
          )}
        </div>
      )}
    </SidePanel>
  );
}
