"use client";

// Batch monitor for a Wan 3.0 clips batch (redesign 2026-09 §5 R2; README "Screen: Batch
// monitor"; App Screens screen=monitor). A live view of the engine (useBatchEngine — the loop
// is the module core's, it keeps running across screens) + the batch-level actions:
//   · header: "Aria · 12 clips" + "batch 7af6 · running · started 21:03", Batches ▾, spend;
//   · the aggregate bar (done --ok · running --text · failed --bad), the counts line and
//     "about N min left" (+ "· you can leave" only when no tab note shows) (ETA = mean elapsed of the done items ×
//     ⌈remaining ÷ WAN_SUBMIT_PARALLEL⌉; "—" until one is done);
//   · one row per clip: source → result (▶; failed = the red wash), id · file · length · time,
//     Gemini's match (or the verbatim failure), the status, Reuse source / Retry;
//   · the rail: the character + recipe, the four counts, the cost split (Atlas key vs Gemini on
//     the app; failed = nothing charged; projected on the key), Download · zip, Retry failed, Send
//     to Board, Cancel batch, Reuse these inputs.
// A settled batch grows the result tiles for review (drop 13).
// 2026-09-26 (Daniel): a click on a clip row (anywhere but its thumb / links) swaps the rail for
// that clip's detail (WanItemDetail: status, inputs used, the prompt that shipped); the same row,
// Escape or "← Batch" brings the batch rail back. The rail's avatar is the live character's
// thumbnail (useBatchCharacter), not the snapshot's default face.
// 2026-09-26 (Daniel): the header's right side says whether the tab still matters (TabNote) —
// "Keep this tab open" while the loop still has clips to enhance / send, "You can close this tab"
// once every clip is on Atlas, "Paused · press Resume…" when the loop stopped with clips unsent.

import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import SidePanel from "@/components/ui/SidePanel";
import SpendChip from "@/components/costs/SpendChip";
import { ToastHost } from "@/components/ui/feedback";
import { confirm } from "@/components/ui/Dialog";
import SendToBoardChip from "@/components/board/SendToBoardChip";
import BatchesPopover from "@/components/bulk/BatchesPopover";
import BulkLightbox from "@/components/bulk/BulkLightbox";
import WanItemDetail from "@/components/bulk/WanItemDetail";
import TabNote, { type TabNoteState } from "@/components/bulk/TabNote";
import { batchAvatarUrl, useBatchCharacter } from "@/components/bulk/useBatchCharacter";
import { LookThumbs, clipId, firstFrame, hoverPlay } from "@/components/bulk/ClipGrid";
import { wanItemView, wanSeedOf, type WanBatchView } from "@/components/bulk/batchData";
import { cancelledBreakdown, genElapsedSec, itemState, shortId, wanEtaSec, wanMatchLine, type SourceGroup } from "@/components/bulk/bulkDerive";
import { WAN_NO_KEY_NOTICE, WAN_SUBMIT_PARALLEL } from "@/components/bulk/batchEngineCore";
import { wanBulkSeed } from "@/components/bulk/useBulkStaging";
import { openAtlasKeyDialog } from "@/components/rail/AccountPopover";
import { fmtClock } from "@/components/bar/RunColumn";
import { sendBulkSeed } from "@/lib/bulk-handoff";
import { estWanUsd, fmtUsdFlat } from "@/lib/pricing";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { wanAutoDuration } from "@/lib/wan/settings";
import { useIsPhone } from "@/lib/useIsPhone";
import type { BatchEngine } from "@/components/bulk/useBatchEngine";

const posNum = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const fileOf = (url: string) => {
  const last = url.split("?")[0].split("/").pop() || "clip";
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
};

/** A clip's status word and its colour (the design's "● done / generating / queued / failed"). */
function statusOf(g: SourceGroup): { word: string; tone: "ok" | "run" | "wait" | "bad" } {
  const st = g.slots[0]?.state;
  if (st === "done") return { word: "done", tone: "ok" };
  // a failed Wan clip was never billed on the Atlas key (the rail says the same)
  if (st === "failed") return { word: "failed · nothing charged", tone: "bad" };
  if (st === "analyzing") return { word: "analyzing", tone: "run" };
  if (st === "captioning" || st === "submitting" || st === "generating") return { word: "generating", tone: "run" };
  return { word: "queued", tone: "wait" };
}

/** ≈ $ a clip's video costs on the Atlas key: the generation's own figure once sent, else the
 *  estimate from its length (the clip's own, else the batch's; auto = wanAutoDuration). */
function clipUsd(it: BatchEngine["items"][number], e: BatchEngine, wan: WanBatchView): number {
  const gen = it.generation_id ? e.gens[it.generation_id] : undefined;
  const sent = posNum(gen?.params?.atlasUsd);
  if (sent) return sent;
  const ip = wanItemView(it.params);
  const d = ip.duration ?? wan.duration;
  const secs = d === "auto" ? (ip.seconds ? wanAutoDuration(ip.seconds) : 0) : d;
  return estWanUsd(secs, wan.resolution);
}

/** Whether this tab still matters (TabNote). A clip is still to send while it has no generation
 *  row (DB state pending / captioned — not failed) or the loop holds it (analyzing / submitting,
 *  a Retry's resend included). Every other clip is on Atlas or finished: the webhook + reconcile
 *  land it with no tab open. Cancelled or finished batches: no line. "Paused" only where the rail
 *  shows Resume (its exact condition) and only after the mount's auto-resume has made its call. */
function tabNoteOf(e: BatchEngine, settled: boolean, cancelled: boolean): { state: TabNoteState; left: number } | null {
  if (cancelled || settled || e.items.length === 0) return null;
  let left = 0;
  for (const it of e.items) {
    const s = itemState(it, e.gens, {});
    if (e.transient[it.id] || s === "pending" || s === "captioned") left++;
  }
  if (left === 0) return { state: "close", left };
  if (e.running) return { state: "keep", left };
  const resumable = e.counts.failed === 0 && e.counts.queued > 0; // the rail's Resume (not settled / running / cancelled: above)
  return e.hydrated && resumable ? { state: "paused", left } : null;
}

/** a click / key that landed on one of the row's own controls (the output thumb, Reuse source,
 *  Retry, a link) — those keep their job and never select the row (2026-09-26) */
const onControl = (ev: MouseEvent | KeyboardEvent): boolean => {
  const hit = (ev.target as Element).closest("button, a, input, [data-row-stop]");
  return hit != null && hit !== ev.currentTarget;
};

function Row({
  g,
  e,
  wan,
  onOpen,
  selected,
  onSelect,
}: {
  g: SourceGroup;
  e: BatchEngine;
  wan: WanBatchView;
  onOpen: (itemId: string) => void;
  selected: boolean;
  /** toggle this clip's detail in the rail */
  onSelect: (itemId: string) => void;
}) {
  const router = useRouter();
  const res = useRef<HTMLVideoElement>(null);
  const slot = g.slots[0];
  const it = slot.item;
  const gen = slot.gen;
  const ip = wanItemView(it.params);
  const name = ip.name ?? fileOf(g.sourceUrl);
  const st = statusOf(g);
  const out = slot.state === "done" ? gen?.image_urls?.[0] : undefined;
  const failed = slot.state === "failed";
  const running = st.tone === "run";
  const cancelled = e.batch?.status === "cancelled";
  const elapsed = genElapsedSec(gen);
  const time =
    elapsed != null
      ? `${Math.round(elapsed)} s`
      : running && g.activeSince != null
        ? `${Math.max(0, Math.round((e.now - g.activeSince) / 1000))} s`
        : "—";
  const line = failed
    ? (g.error ?? "failed")
    : (wanMatchLine(it.params, wan.characterName) ??
      (slot.state === "analyzing"
        ? "enhancing the prompt…"
        : wan.analyze
          ? cancelled
            ? "never sent"
            : "waiting for prompt enhance"
          : "Prompt enhance is off for this batch — the prompt is built from your notes"));
  return (
    <div
      className={`st-mrow${failed ? " bad" : ""}${selected ? " on" : ""}`}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={`${clipId(g.firstIdx)} · ${name} · ${st.word} — ${selected ? "back to the batch" : "show this clip’s details"}`}
      data-item-id={it.id}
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
        <video src={firstFrame(g.sourceUrl)} preload="metadata" muted playsInline />
      </div>
      {/* R8: the clip's own outfit / background (its snapshot), when it has one */}
      <span className="st-mlook">
        <LookThumbs
          className="col"
          outfit={ip.outfit ? { item: ip.outfit, own: true } : null}
          background={ip.background ? { item: ip.background, own: true } : null}
        />
      </span>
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
        onMouseEnter={() => hoverPlay(res.current, true)}
        onMouseLeave={() => hoverPlay(res.current, false)}
      >
        {out ? (
          <>
            <video ref={res} src={firstFrame(out)} preload="metadata" muted playsInline loop />
            <span className="play">▶</span>
          </>
        ) : failed ? (
          <span className="wash" />
        ) : running ? (
          <span className="st-shimmer" />
        ) : null}
      </div>
      <div className="meta">
        <div className="l1">
          <span className="id num">{clipId(g.firstIdx)}</span>
          <span className="fn">
            {name}
            {ip.seconds ? <> · {fmtClock(ip.seconds)}</> : null}
          </span>
          <span className="tm num">{time}</span>
        </div>
        <span className="l2" title={line}>
          {line}
        </span>
      </div>
      <span className={`st ${st.tone}`}>● {st.word}</span>
      <span className="act">
        {out && gen ? (
          <button
            type="button"
            className="st-link"
            title="Open this clip’s exact inputs in Studio"
            onClick={() => router.push(`/?reuse=${gen.id}`)}
          >
            Reuse source
          </button>
        ) : failed && !cancelled ? (
          <button
            type="button"
            className="st-link"
            disabled={e.running}
            title="Sends every failed clip again — a new video on your Atlas key each"
            onClick={() => void e.retryLoop()}
          >
            Retry
          </button>
        ) : null}
      </span>
    </div>
  );
}

function Rail({
  e,
  wan,
  avatar,
  avatarLoaded,
}: {
  e: BatchEngine;
  wan: WanBatchView;
  /** the character's thumbnail (else default face, else the snapshot's face) — useBatchCharacter */
  avatar: string | null;
  avatarLoaded: boolean;
}) {
  const router = useRouter();
  const { counts, batch } = e;
  const cancelled = batch?.status === "cancelled";
  const cb = cancelled ? cancelledBreakdown(e.items, e.gens) : null;
  const n = e.items.length || wan.clips;
  // the Atlas key: what the done videos cost, then the projection (done + in flight + the
  // estimate of the ones still to send; failed never billed; a cancelled batch sends no more)
  let doneUsd = 0;
  let projected = 0;
  let analyzed = 0;
  for (const it of e.items) {
    const gen = it.generation_id ? e.gens[it.generation_id] : undefined;
    if (wanItemView(it.params).analyzed) analyzed++;
    if (gen?.status === "completed") doneUsd += posNum(gen.params?.atlasUsd);
    if (gen) {
      if (gen.status !== "failed") projected += clipUsd(it, e, wan);
      continue;
    }
    if (cancelled || it.error || it.status === "failed") continue;
    projected += clipUsd(it, e, wan);
  }
  const analysisUsd = e.costInfo.analysisUsd ?? 0;
  const cancellable = batch != null && (batch.status === "preparing" || batch.status === "running") && !e.settled;
  const resumable = !e.settled && !e.running && !cancelled && counts.failed === 0 && counts.queued > 0;
  const outfit = wan.outfitName ? `outfit ${wan.outfitName.replace(/\.[a-z0-9]+$/i, "")}` : "clip outfits";
  const bg = wan.backgroundName ? `background ${wan.backgroundName.replace(/\.[a-z0-9]+$/i, "")}` : "clip backgrounds";

  function reuse() {
    sendBulkSeed(wanBulkSeed(wanSeedOf(wan, e.items)));
    router.push("/bulk");
  }

  // phone (2026-09-27, design M8): the rail flows after the rows; Download | Retry and Reuse pin above
  // the tab bar, Cancel batch stays in the scroll, Send to Board is desktop only
  const phone = useIsPhone();
  const cancelBtn = (
    <button
      type="button"
      className="st-mbtn bad"
      disabled={!cancellable}
      onClick={async () => {
        const ok = await confirm({
          title: "Cancel this batch?",
          body: "Nothing more is sent. Clips already on Atlas still finish — and are billed to your key.",
          confirmLabel: "Cancel batch",
          cancelLabel: "Keep it running",
          danger: true,
        });
        if (ok) void e.cancel();
      }}
    >
      Cancel batch
    </button>
  );

  const actions = (
    <>
      <div className="btns">
        <button type="button" className="st-mbtn" disabled={e.zipping || counts.done === 0} onClick={() => void e.downloadZip()}>
          {e.zipping ? (e.zipProgress?.label ?? "zipping…") : `Download ${counts.done} · zip`}
        </button>
        {/* Resume / Retry are off while e.running — but that is THIS tab's loop only: a second tab,
            or this one reloaded mid-run, shows them live while a submit is still in flight. The
            server's per-clip claim (generate-wan, 2026-09-26) is what stops a double payment. */}
        {resumable ? (
          <button type="button" className="st-mbtn" onClick={() => void e.runLoop()}>
            Resume
          </button>
        ) : (
          <button
            type="button"
            className="st-mbtn"
            disabled={counts.failed === 0 || e.running || cancelled}
            title={counts.failed > 0 ? "Sends every failed clip again — a new video on your Atlas key each" : undefined}
            onClick={() => void e.retryLoop()}
          >
            Retry {counts.failed} failed
          </button>
        )}
        {!phone && (
          <span className="st-mboard">
            <SendToBoardChip e={e} />
          </span>
        )}
        {!phone && cancelBtn}
      </div>
      <button type="button" className="st-mbtn primary" onClick={reuse}>
        Reuse these inputs
      </button>
    </>
  );

  return (
    <SidePanel bare className="st-mrail">
      <div className="who">
        {avatar ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbUrl(avatar, 64)} onError={thumbFallback} alt="" />
        ) : (
          <span className="av">{avatarLoaded ? (wan.characterName || "?").charAt(0).toUpperCase() : ""}</span>
        )}
        <div>
          <b>
            {wan.characterName || "Character"} · {n} {n === 1 ? "clip" : "clips"}
          </b>
          <span>
            {outfit} · {bg} · {wan.resolution}
          </span>
        </div>
      </div>
      {wan.props.length > 0 && (
        <div className="props" title={wan.props.map((p) => p.label).join(" · ")}>
          <span className="st-label">Props</span>
          {wan.props.map((p) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={p.url} src={thumbUrl(p.url, 64)} onError={thumbFallback} alt={p.label} title={p.label} />
          ))}
        </div>
      )}
      <div className="cards">
        {[
          { n: counts.done, k: "done" },
          { n: counts.running, k: "running" },
          { n: cb ? cb.neverSubmitted : counts.queued, k: cb ? "never sent" : "queued" },
          { n: counts.failed, k: "failed" },
        ].map((c) => (
          <div key={c.k} className="card">
            <span className="num">{c.n}</span>
            <span>{c.k}</span>
          </div>
        ))}
      </div>
      <div className="cost">
        <span className="st-h">Cost</span>
        <div className="r">
          <span>
            <span className="num">{counts.done}</span> done · Atlas key
          </span>
          <span className="num">{fmtUsdFlat(doneUsd)}</span>
        </div>
        {counts.failed > 0 && (
          <div className="r">
            <span>
              <span className="num">{counts.failed}</span> failed
            </span>
            <span>nothing charged</span>
          </div>
        )}
        {(wan.analyze || analysisUsd > 0) && (
          <div className="r">
            <span>
              Prompt enhance · <span className="num">{analyzed}</span> {analyzed === 1 ? "clip" : "clips"} (app)
            </span>
            <span className="num">{fmtUsdFlat(analysisUsd)}</span>
          </div>
        )}
        <div className="r tot">
          <span>{cancelled ? "On your key" : "Projected on your key"}</span>
          <span className="num">≈ {fmtUsdFlat(projected)}</span>
        </div>
      </div>
      <div className="st-spacer" />
      {phone && cancelBtn}
      {phone ? <div className="st-mpin">{actions}</div> : actions}
    </SidePanel>
  );
}

export default function WanMonitor({ e, wan }: { e: BatchEngine; wan: WanBatchView }) {
  const [lbId, setLbId] = useState<string | null>(null);
  // the clip whose detail fills the rail — by item id, so re-fetches and realtime keep it; no URL
  const [selId, setSelId] = useState<string | null>(null);
  const bc = useBatchCharacter(wan.characterId);
  const avatar = batchAvatarUrl(bc, wan.faceUrl);
  const sel = selId ? (e.groups.find((g) => g.slots[0]?.item.id === selId) ?? null) : null;
  const { batch, counts } = e;
  const cancelled = batch?.status === "cancelled";
  const settled = e.settled || batch?.status === "done";
  const big = settled || cancelled;
  const cb = cancelled ? cancelledBreakdown(e.items, e.gens) : null;
  const n = e.items.length || wan.clips;
  const started = batch ? new Date(batch.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }) : "—";
  const state = cancelled ? "cancelled" : settled ? "done" : batch?.status === "preparing" ? "preparing" : "running";
  const eta = wanEtaSec(e.items, e.gens, counts, WAN_SUBMIT_PARALLEL);
  const total = Math.max(1, counts.total);
  const tab = tabNoteOf(e, settled, cancelled);
  // the header's tab note owns "may I leave?" — the counts line drops its "· you can leave" whenever
  // the note shows (keep / close / paused), so the two never contradict or repeat (Fable, 2026-09-26)
  const leave = tab ? null : " · you can leave";
  const pct = (k: number) => `${(k / total) * 100}%`;

  // Escape closes the detail — not while the lightbox (it stops its own Esc in capture) or a
  // confirm dialog is up, nor from a text field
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
          {wan.characterName || "Batch"} · {n} {n === 1 ? "clip" : "clips"}
        </span>
        <span className="st-sub">
          batch <span className="num">{shortId(e.batchId)}</span> · {state} · started <span className="num">{started}</span>
        </span>
        <BatchesPopover currentId={e.batchId} />
        <span className="st-spacer" />
        {tab && <TabNote state={tab.state} left={tab.left} total={counts.total} />}
        <SpendChip />
      </div>
      <div className="st-magg">
        <div className="bar" role="img" aria-label={`${counts.done} of ${counts.total} done`}>
          {counts.done > 0 && <i className="ok" style={{ width: pct(counts.done) }} />}
          {counts.running > 0 && <i className="run" style={{ width: pct(counts.running) }} />}
          {counts.failed > 0 && <i className="bad" style={{ width: pct(counts.failed) }} />}
        </div>
        <div className="cnt">
          <span className="on">
            <span className="num">{counts.done}</span> of <span className="num">{counts.total}</span> done
          </span>
          <span>
            <span className="num">{counts.running}</span> running
          </span>
          <span>
            <span className="num">{cb ? cb.neverSubmitted : counts.queued}</span> {cb ? "never sent" : "queued"}
          </span>
          {counts.failed > 0 && (
            <span className="bad">
              <span className="num">{counts.failed}</span> failed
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
            wan={wan}
            onOpen={setLbId}
            selected={g.slots[0].item.id === selId}
            onSelect={(id) => setSelId((cur) => (cur === id ? null : id))}
          />
        ))}
        {e.groups.length === 0 && <div className="st-mempty">Loading the clips…</div>}
      </div>
      {sel ? (
        <WanItemDetail
          key={sel.slots[0].item.id}
          g={sel}
          e={e}
          wan={wan}
          avatar={avatar}
          avatarLoaded={bc.loaded}
          onBack={() => setSelId(null)}
          onOpen={setLbId}
        />
      ) : (
        <Rail e={e} wan={wan} avatar={avatar} avatarLoaded={bc.loaded} />
      )}
      <BulkLightbox
        groups={e.groups}
        openId={lbId}
        onOpen={setLbId}
        video
        batchLabel={`${wan.characterName || "batch"} · batch ${shortId(e.batchId)}`}
      />
      <ToastHost />
    </>
  );
}
