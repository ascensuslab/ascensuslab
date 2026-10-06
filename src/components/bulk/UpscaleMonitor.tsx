"use client";

// Batch monitor for a Bulk › Upscale batch (2026-09-30, opus5-changes/2026-09-30-bulk-upscale/PLAN.md): the Wan
// monitor's structure and words (WanMonitor.tsx) over clips, each one BytePlus upscale on the user's own Atlas
// key at the batch's resolution. A live view of the engine (useBatchEngine — runUpscale, the Realtime channel +
// the 6 s reconcile: upscale rows are Atlas rows) + the batch-level actions:
//   · header: "Upscale · 12 clips" + "batch 7af6 · running · started 21:03 · 720p · 60 fps", Batches ▾, the tab
//     note (TabNote, the Wan rule: "Keep this tab open · N of M clips still to send" while the loop still has
//     clips to send; "You can close this tab · the videos finish on their own" once every clip is at Atlas;
//     "Paused · press Resume…"), spend;
//   · the aggregate bar (done --ok · running --text · failed --bad), the counts line and "about N min left"
//     (wanEtaSec over UPSCALE_SUBMIT_PARALLEL lanes — the mean of the done clips; "—" until one is done);
//   · one row per clip: source → result (▶ the upscaled video; running = the shimmer; failed = the red wash),
//     c-001 · name · length · frame, the "720p · 60fps" badge (Studio's tile badge), sent · elapsed, line 2 (what
//     happens / what it cost / the failure verbatim), the status (queued · sending · upscaling · done · failed ·
//     nothing charged), Reuse source (`/?reuse=<row>` = this clip's source + resolution in Studio › Upscale) /
//     Retry (retryLoop: every failed clip, a new upscale on the key each);
//   · a click on a row (anywhere but its video / links) swaps the rail for that clip's detail (UpscaleItemDetail);
//     the same row, Escape or "← Batch" brings the batch rail back;
//   · the rail: the recipe (BytePlus · 720p · 60 fps · standard · high bitrate), the four counts, the cost on the
//     key (the done clips' own figures · failed = nothing charged · projected: batchCost's upscaleUsd, "≈" while
//     a clip is priced from the client's measure), Download n · zip, Resume / Retry n failed, Send to Board,
//     Cancel batch, Reuse these inputs (→ Bulk › Upscale: upscaleSeedOf).
// A settled (or cancelled) batch grows the result tiles for review, like Wan's. The lightbox is BulkLightbox
// (video). Desktop only: BatchMonitor mounts this under PhoneGate.
// INSTANT (2026-10-06, docs/INSTANT.md): a row's source and result are poster stills; the result's box hover plays it — VideoStill, never the mp4 at rest.

import { useEffect, useState, type KeyboardEvent, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import SidePanel from "@/components/ui/SidePanel";
import SpendChip from "@/components/costs/SpendChip";
import { ToastHost } from "@/components/ui/feedback";
import { confirm } from "@/components/ui/Dialog";
import BatchesPopover from "@/components/bulk/BatchesPopover";
import BulkLightbox from "@/components/bulk/BulkLightbox";
import TabNote, { type TabNoteState } from "@/components/bulk/TabNote";
import UpscaleItemDetail, {
  upscaleClipCounts,
  upscaleClipFrame,
  upscaleClipGen,
  upscaleClipName,
  upscaleClipSeconds,
  upscaleClipState,
  upscaleClipStatus,
  type UpscaleClipCounts,
} from "@/components/bulk/UpscaleItemDetail";
import { clipId } from "@/components/bulk/ClipGrid";
import VideoStill from "@/components/ui/VideoStill";
import { upscaleSeedOf, type UpscaleBatchView } from "@/components/bulk/batchData";
import { cancelledBreakdown, itemState, shortId, wanEtaSec, type SourceGroup } from "@/components/bulk/bulkDerive";
import { UPSCALE_SUBMIT_PARALLEL, WAN_NO_KEY_NOTICE } from "@/components/bulk/batchEngineCore";
import { openAtlasKeyDialog } from "@/components/rail/AccountPopover";
import { fmtClock } from "@/components/bar/RunColumn";
import { engineName, upscaleBadge, upscaleUsdOf } from "@/components/studio/useUpscale";
import { sendBulkSeed } from "@/lib/bulk-handoff";
import { fmtUsdFlat } from "@/lib/pricing";
import type { BatchEngine } from "@/components/bulk/useBatchEngine";

const hhmm = (iso: string | null | undefined): string | null =>
  iso ? new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }) : null;
/** "$0.03" — a sub-cent figure keeps its third digit (Studio's rule) */
const usdShort = (usd: number) => (usd < 0.01 ? `$${usd.toFixed(3)}` : fmtUsdFlat(usd));

/** Whether this tab still matters (TabNote), the Wan rule: a clip is still to send while it has no generation
 *  (DB state pending / captioned — not failed) or the loop holds it (submitting, a Retry's resend included).
 *  Every other clip is at Atlas or finished — the webhook, the reconcile and the cron land it with no tab open.
 *  Cancelled or finished batches: no line. "Paused" only where the rail shows Resume, after the mount's
 *  auto-resume has made its call. */
function tabNoteOf(e: BatchEngine, uc: UpscaleClipCounts, settled: boolean, cancelled: boolean): { state: TabNoteState; left: number } | null {
  if (cancelled || settled || e.items.length === 0) return null;
  let left = 0;
  for (const it of e.items) {
    const s = itemState(it, e.gens, {});
    if (e.transient[it.id] || s === "pending" || s === "captioned") left++;
  }
  if (left === 0) return { state: "close", left };
  if (e.running) return { state: "keep", left };
  const resumable = uc.failed === 0 && uc.unsent > 0; // the rail's Resume (not settled / running / cancelled: above)
  return e.hydrated && resumable ? { state: "paused", left } : null;
}

/** a click / key that landed on one of the row's own controls (the output, Reuse source, Retry, a link) —
 *  those keep their job and never select the row */
const onControl = (ev: MouseEvent | KeyboardEvent): boolean => {
  const hit = (ev.target as Element).closest("button, a, input, [data-row-stop]");
  return hit != null && hit !== ev.currentTarget;
};

function Row({
  g,
  e,
  v,
  onOpen,
  selected,
  onSelect,
}: {
  g: SourceGroup;
  e: BatchEngine;
  v: UpscaleBatchView;
  onOpen: (itemId: string) => void;
  selected: boolean;
  onSelect: (itemId: string) => void;
}) {
  const router = useRouter();
  // the result's box hovered → its still plays (VideoStill `playing`)
  const [hot, setHot] = useState(false);
  const slot = g.slots[0];
  const it = slot.item;
  const gen = upscaleClipGen(slot, e.gens);
  const st = upscaleClipState(slot, gen);
  const cancelled = e.batch?.status === "cancelled";
  const status = upscaleClipStatus(st, cancelled);
  const name = upscaleClipName(it);
  const frame = upscaleClipFrame(it);
  const secs = upscaleClipSeconds(it, gen);
  const failed = st === "failed";
  const active = st === "sending" || st === "upscaling";
  const out = st === "done" ? gen?.image_urls?.[0] : undefined;
  const badge = upscaleBadge({ resolution: v.resolution, fps: v.fps });
  const usd = gen ? upscaleUsdOf({ mode: "upscale", params: gen.params }) : secs ? secs * v.usdPerSecond : null;
  const sent = hhmm(gen?.created_at);
  const end = gen?.completed_at && (st === "done" || st === "failed") ? new Date(gen.completed_at).getTime() : null;
  const elapsed = gen ? ((end ?? (active ? e.now : null)) ?? NaN) - new Date(gen.created_at).getTime() : NaN;
  const time = sent ? `${sent}${Number.isFinite(elapsed) ? ` · ${fmtClock(Math.max(0, elapsed) / 1000)}` : ""}` : "—";
  const cost = usd != null ? `≈ ${usdShort(usd)} on your Atlas key` : "on your Atlas key";
  const line = failed
    ? (g.error ?? gen?.error ?? it.error ?? "failed")
    : st === "done"
      ? `${frame ? `${frame} → ` : ""}${v.resolution} · ${v.fps} fps · ${usd != null ? `${usdShort(usd)} on your Atlas key` : "on your Atlas key"}`
      : st === "upscaling"
        ? `upscaling at Atlas to ${v.resolution} · ${v.fps} fps · ${cost}`
        : st === "sending"
          ? "sending — the clip is measured, then submitted to Atlas"
          : cancelled
            ? "never sent — the batch was cancelled"
            : `waiting to be sent · ${cost}`;
  return (
    <div
      className={`st-mrow st-umrow${failed ? " bad" : ""}${selected ? " on" : ""}`}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={`${clipId(g.firstIdx)} · ${name} · ${status.word} — ${selected ? "back to the batch" : "show this clip’s details"}`}
      data-item-id={it.id}
      data-state={st}
      onClick={(ev) => {
        if (!onControl(ev)) onSelect(it.id);
      }}
      onKeyDown={(ev) => {
        if (ev.key === "Enter" && !onControl(ev)) {
          ev.preventDefault();
          onSelect(it.id);
        }
      }}
    >
      <div className="src" title={name}>
        <VideoStill src={it.source_url} thumbWidth={200} hoverPlay={false} />
      </div>
      <svg className="arr" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
        <path d="M4 12h15M14 7l5 5-5 5" />
      </svg>
      <div
        className={`out${out ? " done" : ""}`}
        role={out ? "button" : undefined}
        tabIndex={out ? 0 : undefined}
        data-row-stop={out ? "" : undefined}
        title={out ? "Open · ← → · i · esc" : undefined}
        onClick={() => out && onOpen(it.id)}
        onKeyDown={(ev) => {
          if (out && (ev.key === "Enter" || ev.key === " ")) {
            ev.preventDefault();
            onOpen(it.id);
          }
        }}
        onMouseEnter={() => setHot(true)}
        onMouseLeave={() => setHot(false)}
      >
        {out ? (
          <>
            <VideoStill src={out} playing={hot} />
            <span className="play">▶</span>
          </>
        ) : failed ? (
          <span className="wash" />
        ) : active ? (
          <span className="st-shimmer" />
        ) : null}
      </div>
      <div className="meta">
        <div className="l1">
          <span className="id num">{clipId(g.firstIdx)}</span>
          <span className="fn">
            {name}
            {secs ? <> · {fmtClock(secs)}</> : null}
          </span>
          <span className="st-badge num st-umbadge">{badge}</span>
          <span className="tm num">{time}</span>
        </div>
        <span className={`l2${failed ? " bad" : ""}`} title={line}>
          {line}
        </span>
      </div>
      <span className={`st ${status.tone}`}>● {status.word}</span>
      <span className="act">
        {gen && (st === "done" || failed) ? (
          <button
            type="button"
            className="st-link"
            title="Open this clip in Studio › Upscale — its source and resolution"
            onClick={() => router.push(`/?reuse=${gen.id}`)}
          >
            Reuse source
          </button>
        ) : null}
        {failed && !cancelled && (
          <button
            type="button"
            className="st-link"
            disabled={e.running}
            title="Sends every failed clip again — a new upscale on your Atlas key each"
            onClick={() => void e.retryLoop()}
          >
            Retry
          </button>
        )}
      </span>
    </div>
  );
}

function Rail({ e, v, uc }: { e: BatchEngine; v: UpscaleBatchView; uc: UpscaleClipCounts }) {
  const router = useRouter();
  const { batch } = e;
  const cancelled = batch?.status === "cancelled";
  const n = e.items.length || v.clips;
  const ci = e.costInfo;
  // the key: what the done clips cost (their rows' own figures), then the projection (batchCost's: every clip
  // not failed — done, at Atlas, and the ones still to send; a cancelled batch sends no more)
  let doneUsd = 0;
  for (const it of e.items) {
    const gen = it.generation_id ? e.gens[it.generation_id] : undefined;
    if (gen?.status === "completed") doneUsd += upscaleUsdOf({ mode: "upscale", params: gen.params }) ?? 0;
  }
  const projected = ci.upscaleUsd ?? 0;
  const estimated = (ci.upscaleEstimated ?? 0) > 0;
  const seconds = ci.upscaleSeconds ?? 0;
  const cancellable = batch != null && (batch.status === "preparing" || batch.status === "running") && !e.settled;
  const resumable = !e.settled && !e.running && !cancelled && uc.failed === 0 && uc.unsent > 0;

  function reuse() {
    sendBulkSeed(upscaleSeedOf(v, e.items));
    router.push("/bulk");
  }

  return (
    <SidePanel bare className="st-mrail st-umrail">
      <div className="who">
        <span className="av num" aria-hidden>
          {v.resolution}
        </span>
        <div>
          <b>
            Upscale · {n} {n === 1 ? "clip" : "clips"}
          </b>
          <span>
            {engineName(v.engine)} · {v.resolution} · {v.fps} fps · {v.toolVersion} · {v.bitrate} bitrate
          </span>
        </div>
      </div>
      <div className="cards">
        {[
          { n: uc.done, k: "done" },
          { n: uc.running, k: "running" },
          { n: uc.queued, k: cancelled ? "never sent" : "queued" },
          { n: uc.failed, k: "failed" },
        ].map((c) => (
          <div key={c.k} className="card">
            <span className="num">{c.n}</span>
            <span>{c.k}</span>
          </div>
        ))}
      </div>
      <div className="cost">
        <span className="st-h">Cost · on your Atlas key</span>
        <div className="r">
          <span>
            <span className="num">{uc.done}</span> done
          </span>
          <span className="num">{usdShort(doneUsd)}</span>
        </div>
        {uc.failed > 0 && (
          <div className="r">
            <span>
              <span className="num">{uc.failed}</span> failed
            </span>
            <span>nothing charged</span>
          </div>
        )}
        <div className="r">
          <span>
            <span className="num">{fmtClock(seconds)}</span> of video · <span className="num">{usdShort(v.usdPerSecond)}</span> / s
          </span>
          <span />
        </div>
        <div className="r tot">
          <span>{cancelled ? "On your key" : "Projected on your key"}</span>
          <span className="num">
            {estimated ? "≈ " : ""}
            {usdShort(projected)}
          </span>
        </div>
      </div>
      <div className="st-spacer" />
      <div className="btns">
        <button type="button" className="st-mbtn" disabled={e.zipping || uc.done === 0} onClick={() => void e.downloadZip()}>
          {e.zipping ? (e.zipProgress?.label ?? "zipping…") : `Download ${uc.done} · zip`}
        </button>
        {/* Resume / Retry are off while e.running — THIS tab's loop only; generate-upscale's per-clip claim is
            what stops a second tab (or a reload mid-run) from sending a clip twice */}
        {resumable ? (
          <button type="button" className="st-mbtn" onClick={() => void e.runLoop()}>
            Resume
          </button>
        ) : (
          <button
            type="button"
            className="st-mbtn"
            disabled={uc.failed === 0 || e.running || cancelled}
            title={uc.failed > 0 ? "Sends every failed clip again — a new upscale on your Atlas key each" : undefined}
            onClick={() => void e.retryLoop()}
          >
            Retry {uc.failed} failed
          </button>
        )}
        <button
          type="button"
          className="st-mbtn bad"
          disabled={!cancellable}
          onClick={async () => {
            const ok = await confirm({
              title: "Cancel this batch?",
              body: "Nothing more is sent. Clips already at Atlas still finish — and are billed to your key.",
              confirmLabel: "Cancel batch",
              cancelLabel: "Keep it running",
              danger: true,
            });
            if (ok) void e.cancel();
          }}
        >
          Cancel batch
        </button>
      </div>
      <button type="button" className="st-mbtn primary" onClick={reuse}>
        Reuse these inputs
      </button>
    </SidePanel>
  );
}

export default function UpscaleMonitor({ e, v }: { e: BatchEngine; v: UpscaleBatchView }) {
  const [lbId, setLbId] = useState<string | null>(null);
  // the clip whose detail fills the rail — by item id, so re-fetches and Realtime keep it
  const [selId, setSelId] = useState<string | null>(null);
  const sel = selId ? (e.groups.find((g) => g.slots[0]?.item.id === selId) ?? null) : null;
  const { batch, counts } = e;
  const cancelled = batch?.status === "cancelled";
  const settled = e.settled || batch?.status === "done";
  const big = settled || cancelled;
  const cb = cancelled ? cancelledBreakdown(e.items, e.gens) : null;
  const uc = upscaleClipCounts(e.groups, e.gens);
  const n = e.items.length || v.clips;
  const started = batch ? new Date(batch.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }) : "—";
  const state = cancelled ? "cancelled" : settled ? "done" : batch?.status === "preparing" ? "preparing" : "running";
  const eta = wanEtaSec(e.items, e.gens, counts, UPSCALE_SUBMIT_PARALLEL);
  const total = Math.max(1, uc.total);
  const tab = tabNoteOf(e, uc, settled, cancelled);
  // the header's tab note owns "may I leave?" — the counts line drops its "· you can leave" whenever the note
  // shows (the Wan monitor's rule)
  const leave = tab ? null : " · you can leave";
  const pct = (k: number) => `${(k / total) * 100}%`;

  // Escape closes the detail — not while the lightbox (it stops its own Esc in capture) or a confirm dialog is
  // up, nor from a text field
  useEffect(() => {
    if (!selId) return;
    const onKey = (ev: globalThis.KeyboardEvent) => {
      if (ev.key !== "Escape" || ev.defaultPrevented || lbId) return;
      if (document.querySelector(".rs-dialog")) return;
      const t = ev.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      setSelId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selId, lbId]);

  return (
    <>
      <div className="st-head">
        <span className="st-title">
          Upscale · {n} {n === 1 ? "clip" : "clips"}
        </span>
        <span className="st-sub">
          batch <span className="num">{shortId(e.batchId)}</span> · {state} · started <span className="num">{started}</span> ·{" "}
          {v.resolution} · <span className="num">{v.fps}</span> fps
        </span>
        <BatchesPopover currentId={e.batchId} />
        <span className="st-spacer" />
        {tab && <TabNote state={tab.state} left={tab.left} total={counts.total} />}
        <SpendChip />
      </div>
      <div className="st-magg">
        <div className="bar" role="img" aria-label={`${uc.done} of ${uc.total} done`}>
          {uc.done > 0 && <i className="ok" style={{ width: pct(uc.done) }} />}
          {uc.running > 0 && <i className="run" style={{ width: pct(uc.running) }} />}
          {uc.failed > 0 && <i className="bad" style={{ width: pct(uc.failed) }} />}
        </div>
        <div className="cnt">
          <span className="on">
            <span className="num">{uc.done}</span> of <span className="num">{uc.total}</span> done
          </span>
          <span>
            <span className="num">{uc.running}</span> running
          </span>
          <span>
            <span className="num">{uc.queued}</span> {cancelled ? "never sent" : "queued"}
          </span>
          {uc.failed > 0 && (
            <span className="bad">
              <span className="num">{uc.failed}</span> failed
            </span>
          )}
          <span className="st-spacer" />
          <span>
            {cancelled ? (
              cb && cb.inFlight > 0 ? (
                <>
                  cancelled · <span className="num">{cb.inFlight}</span> already sent will still land
                </>
              ) : (
                "cancelled"
              )
            ) : settled ? (
              "finished"
            ) : eta != null ? (
              <>
                about <span className="num">{Math.max(1, Math.ceil(eta / 60))} min</span> left{leave}
              </>
            ) : (
              <>about — left{leave}</>
            )}
          </span>
        </div>
        {e.notice && (
          <div className="note">
            {e.notice}
            {e.notice === WAN_NO_KEY_NOTICE && (
              <>
                {" · "}
                <button type="button" className="st-link" onClick={openAtlasKeyDialog}>
                  Add the key
                </button>
              </>
            )}
          </div>
        )}
      </div>
      <div className={`st-mrows${big ? " big" : ""}`}>
        {e.groups.map((g) => (
          <Row
            key={g.slots[0].item.id}
            g={g}
            e={e}
            v={v}
            onOpen={setLbId}
            selected={g.slots[0].item.id === selId}
            onSelect={(id) => setSelId((cur) => (cur === id ? null : id))}
          />
        ))}
        {e.groups.length === 0 && <div className="st-mempty">Loading the clips…</div>}
      </div>
      {sel ? (
        <UpscaleItemDetail key={sel.slots[0].item.id} g={sel} e={e} v={v} onBack={() => setSelId(null)} onOpen={setLbId} />
      ) : (
        <Rail e={e} v={v} uc={uc} />
      )}
      <BulkLightbox groups={e.groups} openId={lbId} onOpen={setLbId} video batchLabel={`upscale · ${v.resolution} · batch ${shortId(e.batchId)}`} />
      <ToastHost />
    </>
  );
}
