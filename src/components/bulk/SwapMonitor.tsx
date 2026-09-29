"use client";

// Batch monitor for a Bulk › Photos batch (bulk-k, 2026-09-29 — docs/BULK_SWAP.md "The monitor"): the
// Wan monitor's structure and words (WanMonitor.tsx) over photos × one character, each photo one
// Qwen 2.1 BFS swap on the app's RunPod account. A live view of the engine (useBatchEngine — runSwap,
// the 3 s pollSwap, the 6 s reconcile, the swap zip) + the batch-level actions:
//   · header: "Aria · 12 photos" + "batch 7af6 · running · started 21:03", Batches ▾, the tab note
//     ("Keep this tab open · N of M photos still to send" / "You can close this tab" / "Paused · press
//     Resume…" — TabNote, the Wan rule), spend;
//   · the aggregate bar (done --ok · running --text · failed --bad), the counts line and "about N min
//     left" (swapEtaSec over SWAP_SUBMIT_PARALLEL lanes; "· you can leave" only when no tab note shows);
//   · one row per photo: the photo → its result — while it runs the Studio's ticks card (SwapTile's
//     TicksRow / swapTintStage over GenTint, the neutral tones; the ticks = tickState of
//     params.progress, "writing prompt" the fast sweep; the tooltip = swapTooltip), once done its
//     graded images as ONE joined group (SwapTile's BatchPic — the gallery's 3 px joins, 4 px inner
//     corners, the row tile's outer ones), failed = the red card ("failed at <stage>", the reason);
//     then p-001 · name · size · sent · elapsed, the stage / prompt / failure line, the status, and
//     Reuse source (the photo → Studio › Image's canvas, lib/studio-handoff) and Retry (retryLoop);
//     a photo with its own clothing / notes (bulk-l — photoLook): line 2 starts with the notes it runs
//     (its own, else the batch's), and a column beside the photo shows its own clothing ("own"; a
//     dashed box = none for it) — the column only when some photo of the batch has its own;
//   · a click on a row (anywhere but its pictures / links) swaps the rail for that photo's detail
//     (SwapItemDetail); the same row, Escape or "← Batch" brings the batch rail back;
//   · the rail: the character (live thumbnail) + "80 steps · ×2 per photo · seed 482913", the pictures
//     every photo uses, the notes, the four counts, the cost split (RunPod GPU vs Prompt enhance, the
//     failed photos' GPU time), Download · zip, Resume / Retry n failed, Send to Board, Cancel batch,
//     Reuse these inputs (→ Bulk › Photos, swapSeedOf).
// A settled (or cancelled) batch grows the tiles for review, like Wan's. A picture opens the lightbox
// (SwapBulkLightbox: the Studio's strip + rail). Desktop only: BatchMonitor mounts this under PhoneGate.

import { useEffect, useState, type CSSProperties, type KeyboardEvent, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import SidePanel from "@/components/ui/SidePanel";
import SpendChip from "@/components/costs/SpendChip";
import { ToastHost } from "@/components/ui/feedback";
import { confirm } from "@/components/ui/Dialog";
import { TileFail } from "@/components/ui/unified";
import SendToBoardChip from "@/components/board/SendToBoardChip";
import BatchesPopover from "@/components/bulk/BatchesPopover";
import SwapBulkLightbox from "@/components/bulk/SwapBulkLightbox";
import SwapItemDetail from "@/components/bulk/SwapItemDetail";
import TabNote, { type TabNoteState } from "@/components/bulk/TabNote";
import { photoId } from "@/components/bulk/PhotoGrid";
import { batchAvatarUrl, useBatchCharacter } from "@/components/bulk/useBatchCharacter";
import { swapSeedOf, type SwapBatchView } from "@/components/bulk/batchData";
import { cancelledBreakdown, itemState, shortId, swapEtaSec, type SourceGroup } from "@/components/bulk/bulkDerive";
import { SWAP_SUBMIT_PARALLEL } from "@/components/bulk/batchEngineCore";
import {
  clock,
  lastPhaseOf,
  notePhases,
  photoCounts,
  photoFailedAt,
  photoGen,
  photoJob,
  photoLook,
  photoName,
  photoSize,
  photoState,
  photoStatus,
  type PhotoCounts,
  type PhotoState,
} from "@/components/bulk/swapRowView";
import GenTint from "@/components/studio/GenTint";
import { BatchPic, TicksRow, swapTintStage } from "@/components/studio/SwapTile";
import { swapLightboxId } from "@/components/studio/SwapCompare";
import { NEUTRAL_PALETTE } from "@/components/studio/cardTint";
import { swapProgressOf, swapTooltip, tickState, type StudioJob } from "@/components/studio/studioJobs";
import { swapInputs } from "@/components/studio/SwapRailParts";
import TokenChip from "@/components/bar/TokenChip";
import { InputLink } from "@/components/studio/RailBits";
import { sendBulkSeed } from "@/lib/bulk-handoff";
import { sendStudioCanvas } from "@/lib/studio-handoff";
import { fmtUsd, gpuUsd, rowGpuSeconds } from "@/lib/pricing";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import type { BatchEngine } from "@/components/bulk/useBatchEngine";

const noop = () => {};
const hhmm = (iso: string | null | undefined): string | null =>
  iso ? new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }) : null;
/** a settled row's picture width by images per photo (the rows grow for review, Wan's 140 px; a ×3 / ×4
 *  group narrows so the row keeps room for its words at 1280 px) */
const BIG_W = [140, 140, 140, 112, 92];
/** the ticks in a row's card: 12 in the 54 px running tile (the Studio's 40 need its 190 px), 40 when big */
const TICKS_SMALL = 12;
const TICKS_BIG = 40;

/** Whether this tab still matters (TabNote), the Wan rule: a photo is still to send while it has no
 *  generation (DB state pending / captioned — not failed) or the loop holds it (submitting, a
 *  Retry's resend included). Every other photo is on RunPod or finished — the status poll, the
 *  reconcile and the webhook land it with no tab open. Cancelled or finished batches: no line.
 *  "Paused" only where the rail shows Resume, after the mount's auto-resume has made its call. */
function tabNoteOf(e: BatchEngine, pc: PhotoCounts, settled: boolean, cancelled: boolean): { state: TabNoteState; left: number } | null {
  if (cancelled || settled || e.items.length === 0) return null;
  let left = 0;
  for (const it of e.items) {
    const s = itemState(it, e.gens, {});
    if (e.transient[it.id] || s === "pending" || s === "captioned") left++;
  }
  if (left === 0) return { state: "close", left };
  if (e.running) return { state: "keep", left };
  const resumable = pc.failed === 0 && pc.unsent > 0; // the rail's Resume (not settled / running / cancelled: above)
  return e.hydrated && resumable ? { state: "paused", left } : null;
}

/** a click / key that landed on one of the row's own controls (a picture, Reuse source, Retry, a
 *  link) — those keep their job and never select the row */
const onControl = (ev: MouseEvent | KeyboardEvent): boolean => {
  const hit = (ev.target as Element).closest("button, a, input, [role=button], [data-row-stop]");
  return hit != null && hit !== ev.currentTarget;
};

/** The photo's result in its row: the ticks card while it runs, the joined group once done, the red
 *  card when it failed, the empty tile before it is sent. */
function Result({
  st,
  job,
  big,
  live,
  isNew,
  failedAt,
  reason,
  canRetry,
  onRetry,
  onOpen,
  onSeen,
  now,
}: {
  st: PhotoState;
  job: StudioJob | null;
  big: boolean;
  live: boolean;
  isNew: boolean;
  failedAt: string | null;
  reason: string | null;
  canRetry: boolean;
  onRetry: () => void;
  onOpen: (k: number) => void;
  onSeen: () => void;
  now: number;
}) {
  const images = st === "done" ? (job?.images ?? []) : [];
  if (images.length) {
    const n = images.length;
    return (
      <div className="st-smres">
        <div className="st-vgroup" style={{ "--k": n, "--pwb": `${BIG_W[Math.min(n, BIG_W.length - 1)]}px` } as CSSProperties}>
          {images.map((url, k) => (
            <BatchPic
              key={k}
              url={url}
              index={k}
              count={n}
              col={k + 1}
              edgeL={k === 0}
              edgeR={k === n - 1}
              live={live}
              isNew={isNew && k === 0}
              phone={false}
              who={null}
              download={big}
              onOpen={() => onOpen(k)}
              onSeen={onSeen}
            />
          ))}
          <i className="sz" aria-hidden />
        </div>
      </div>
    );
  }
  if (st === "failed") {
    return (
      <div className="st-smres">
        <div className="out st-vtile st-stile bad">
          <GenTint palette={NEUTRAL_PALETTE} stage={3} failed leaving={false} seed={job?.id ?? "failed"} onGone={noop} />
          <TileFail
            word={big && failedAt ? `failed at ${failedAt}` : "failed"}
            reason={big ? (reason ?? undefined) : undefined}
            min={!big}
            onRetry={big && canRetry ? onRetry : undefined}
          />
        </div>
      </div>
    );
  }
  if (job && (st === "writing" || st === "queued" || st === "running")) {
    const t = tickState(swapProgressOf(job), big ? TICKS_BIG : TICKS_SMALL);
    return (
      <div className="st-smres">
        <div className="out st-vtile st-stile live" title={swapTooltip(job, now) || undefined}>
          <GenTint palette={NEUTRAL_PALETTE} stage={swapTintStage(job)} failed={false} leaving={false} seed={job.id} onGone={noop} />
          <TicksRow mode={t.mode} lit={t.lit} n={big ? TICKS_BIG : TICKS_SMALL} />
        </div>
      </div>
    );
  }
  return (
    <div className="st-smres">
      <div className="out" />
    </div>
  );
}

/** A photo's own clothing beside its source (bulk-l): the picture with an "own" badge, or a dashed
 *  box when the photo runs with none; nothing when it uses the batch's. */
function OwnClothing({ clothing, own }: { clothing: string | null; own: boolean }) {
  if (!own) return <span className="st-smlook" />;
  return (
    <span className="st-smlook" title={clothing ? "This photo’s own clothing (@Image5)" : "No clothing for this photo — its own clothes stay"}>
      {clothing ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={thumbUrl(clothing, 64)} onError={thumbFallback} alt="" loading="lazy" />
      ) : (
        <i className="none" aria-hidden />
      )}
      <b>own</b>
    </span>
  );
}

function Row({
  g,
  e,
  v,
  big,
  lookCol,
  onOpen,
  selected,
  onSelect,
}: {
  g: SourceGroup;
  e: BatchEngine;
  v: SwapBatchView;
  big: boolean;
  /** some photo of the batch has its own clothing: every row keeps the column */
  lookCol: boolean;
  /** open the lightbox on this photo's output k (0-based) */
  onOpen: (itemId: string, k: number) => void;
  selected: boolean;
  onSelect: (itemId: string) => void;
}) {
  const router = useRouter();
  const slot = g.slots[0];
  const it = slot.item;
  const gen = photoGen(slot, e.gens);
  const st = photoState(slot, gen);
  const cancelled = e.batch?.status === "cancelled";
  const job = photoJob(slot, gen, v, e.now, lastPhaseOf(gen?.id));
  const status = photoStatus(st, cancelled);
  const name = photoName(it);
  const size = photoSize(it);
  const failed = st === "failed";
  const active = st === "writing" || st === "queued" || st === "running";
  // `live`: this row saw the photo working in this session — its pictures come into focus when done,
  // and picture 1 carries the "new" dot until the row's pictures are hovered (SwapTile's rule)
  const [live, setLive] = useState(active);
  if (active && !live) setLive(true);
  const [seen, setSeen] = useState(false);
  const failedAt = failed ? photoFailedAt(job, gen) : null;
  const reason = failed ? (g.error ?? gen?.error ?? it.error ?? "failed") : null;
  const sent = hhmm(gen?.created_at);
  const end = gen?.completed_at && (st === "done" || st === "failed") ? new Date(gen.completed_at).getTime() : null;
  const elapsed = gen ? ((end ?? (active ? e.now : null)) ?? NaN) - new Date(gen.created_at).getTime() : NaN;
  const time = sent ? `${sent}${Number.isFinite(elapsed) ? ` · ${clock(elapsed / 1000)}` : ""}` : "—";
  const line = failed
    ? `${failedAt ? `failed at ${failedAt} · ` : ""}${reason}`
    : st === "done"
      ? (job?.prompt.trim().split("\n")[0] ?? "") || `${job?.images?.length ?? 0} images`
      : active && job
        ? swapTooltip(job, e.now) || status.word
        : cancelled
          ? "never sent — the batch was cancelled"
          : "waiting to be sent";
  // its own notes / clothing (bulk-l): line 2 leads with the notes it runs when it overrides either
  const look = photoLook(it, v);
  const notesLead = (look.taskOwn || look.clothingOwn) && look.task.trim() ? look.task.trim().replace(/\s+/g, " ") : "";
  const canRetry = failed && !cancelled;
  const retry = () => void e.retryLoop();
  const reuse = () => {
    sendStudioCanvas({ url: it.source_url, name, width: it.width ?? undefined, height: it.height ?? undefined });
    router.push("/");
  };
  return (
    <div
      className={`st-mrow st-smrow${failed ? " bad" : ""}${selected ? " on" : ""}`}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={`${photoId(g.firstIdx)} · ${name} · ${status.word} — ${selected ? "back to the batch" : "show this photo’s details"}`}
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
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={thumbUrl(it.source_url, 200)} onError={thumbFallback} alt="" loading="lazy" />
      </div>
      {lookCol && <OwnClothing clothing={look.clothing} own={look.clothingOwn} />}
      <svg className="arr" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
        <path d="M4 12h15M14 7l5 5-5 5" />
      </svg>
      <Result
        st={st}
        job={job}
        big={big}
        live={live}
        isNew={live && !seen}
        failedAt={failedAt}
        reason={reason}
        canRetry={canRetry && !e.running}
        onRetry={retry}
        onOpen={(k) => {
          setSeen(true);
          onOpen(it.id, k);
        }}
        onSeen={() => setSeen(true)}
        now={e.now}
      />
      <div className="meta">
        <div className="l1">
          <span className="id num">{photoId(g.firstIdx)}</span>
          <span className="fn">
            {name}
            {size ? <> · {size}</> : null}
          </span>
          <span className="tm num">{time}</span>
        </div>
        <span
          className={`l2${failed ? " bad" : ""}`}
          title={notesLead ? `${look.taskOwn ? "This photo’s own notes" : "The batch’s notes"}: ${look.task.trim()}\n${line}` : line}
        >
          {notesLead && (
            <span className={`st-smnotes${look.taskOwn ? " own" : ""}`}>
              {notesLead}
              {" · "}
            </span>
          )}
          {line}
        </span>
      </div>
      <span className={`st ${status.tone}`}>● {status.word}</span>
      <span className="act">
        <button type="button" className="st-link" title="Open Studio › Image with this photo as the canvas" onClick={reuse}>
          Reuse source
        </button>
        {canRetry && (
          <button
            type="button"
            className="st-link"
            disabled={e.running}
            title="Sends every failed photo again — a new prompt and RunPod job each (app spend)"
            onClick={retry}
          >
            Retry
          </button>
        )}
      </span>
    </div>
  );
}

function Rail({
  e,
  v,
  pc,
  avatar,
  avatarLoaded,
}: {
  e: BatchEngine;
  v: SwapBatchView;
  pc: PhotoCounts;
  /** the character's thumbnail (else default face, else the snapshot's head) — useBatchCharacter */
  avatar: string | null;
  avatarLoaded: boolean;
}) {
  const router = useRouter();
  const { batch } = e;
  const cancelled = batch?.status === "cancelled";
  const n = e.items.length || v.photos;
  const ci = e.costInfo;
  const gpu = ci.swapGpuUsd ?? 0;
  const prompt = ci.swapPromptUsd ?? 0;
  const estimated = ci.swapEstimated ?? 0;
  // the failed photos' GPU time (batchCost leaves them out: nothing to price but what RunPod reports)
  let failedGpu = 0;
  let images = 0;
  let written = 0;
  for (const it of e.items) {
    const gen = it.generation_id ? e.gens[it.generation_id] : undefined;
    if (gen?.status === "failed") failedGpu += gpuUsd(rowGpuSeconds(gen.params) ?? 0);
  }
  for (const g of e.groups) {
    const slot = g.slots[0];
    if (slot?.state === "done") images += photoJob(slot, slot.gen, v, e.now)?.images?.length ?? 0;
  }
  for (const gen of Object.values(e.gens)) if (gen.prompt) written++;
  // the photos with their own notes / clothing (bulk-l)
  let ownNotes = 0;
  let ownClothing = 0;
  for (const it of e.items) {
    const l = photoLook(it, v);
    if (l.taskOwn) ownNotes++;
    if (l.clothingOwn) ownClothing++;
  }
  const total = gpu + prompt + failedGpu;
  const cancellable = batch != null && (batch.status === "preparing" || batch.status === "running") && !e.settled;
  const resumable = !e.settled && !e.running && !cancelled && pc.failed === 0 && pc.unsent > 0;
  // the pictures every photo uses, as the snapshot has them (the canvas is each photo: @Image1)
  const refs = swapInputs({
    id: "refs",
    seed: 0,
    prompt: "",
    width: 0,
    height: 0,
    status: "queued",
    startedAt: 0,
    params: { swap: { canvasUrl: "", refs: v.refs } },
  }).map((x, i) => ({ ...x, token: `@Image${i + 2}` }));

  function reuse() {
    sendBulkSeed(swapSeedOf(v, e.items));
    router.push("/bulk");
  }

  return (
    <SidePanel bare className="st-mrail st-smrail">
      <div className="st-smrail-body">
        <div className="who">
          {avatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumbUrl(avatar, 64)} onError={thumbFallback} alt="" />
          ) : (
            <span className="av">{avatarLoaded ? (v.characterName || "?").charAt(0).toUpperCase() : ""}</span>
          )}
          <div>
            <b>
              {v.characterName || "Character"} · {n} {n === 1 ? "photo" : "photos"}
            </b>
            <span>
              {v.steps} steps · ×{v.batch} per photo · {v.seed === null ? "random seed" : `seed ${v.seed}`}
            </span>
          </div>
        </div>
        {refs.length > 0 && (
          <div className="refs">
            <span className="st-label">In every photo</span>
            <div className="st-lbins">
              {refs.map((r) => (
                <InputLink key={r.token} url={r.url} token={r.token} what={r.what} className="in">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={thumbUrl(r.url, 200)} alt="" onError={thumbFallback} loading="lazy" />
                  <TokenChip token={r.token} media />
                </InputLink>
              ))}
            </div>
          </div>
        )}
        <div className="notes">
          <span className="st-label">Notes · every photo</span>
          <p title={v.task.trim() || undefined}>{v.task.trim() || "None — Prompt enhance writes each prompt from the pictures."}</p>
          {(ownNotes > 0 || ownClothing > 0) && (
            <span className="own">
              {[
                ownNotes > 0 ? `${ownNotes} ${ownNotes === 1 ? "photo has its" : "photos have their"} own notes` : "",
                ownClothing > 0 ? `${ownClothing} ${ownClothing === 1 ? "photo has its" : "photos have their"} own clothing` : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          )}
        </div>
        <div className="cards">
          {[
            { n: pc.done, k: "done" },
            { n: pc.running, k: "running" },
            { n: pc.queued, k: cancelled ? "never sent" : "queued" },
            { n: pc.failed, k: "failed" },
          ].map((c) => (
            <div key={c.k} className="card">
              <span className="num">{c.n}</span>
              <span>{c.k}</span>
            </div>
          ))}
        </div>
        <div className="cost">
          <span className="st-h">Cost · app spend</span>
          <div className="r">
            <span>
              RunPod GPU · <span className="num">{pc.done}</span> done
              {estimated > 0 && (
                <>
                  {" "}· <span className="num">{estimated}</span> {estimated === 1 ? "photo" : "photos"} still estimated
                </>
              )}
            </span>
            <span className="num">
              {estimated > 0 ? "≈ " : ""}
              {fmtUsd(gpu)}
            </span>
          </div>
          <div className="r">
            <span>
              Prompt enhance · <span className="num">{written}</span> {written === 1 ? "prompt" : "prompts"}
            </span>
            <span className="num">{fmtUsd(prompt)}</span>
          </div>
          {pc.failed > 0 && (
            <div className="r">
              <span>
                <span className="num">{pc.failed}</span> failed · GPU time used
              </span>
              <span className="num">{fmtUsd(failedGpu)}</span>
            </div>
          )}
          <div className="r tot">
            <span>{estimated > 0 ? (cancelled ? "So far, with what still runs" : "Projected") : "Total"}</span>
            <span className="num">
              {estimated > 0 ? "≈ " : ""}
              {fmtUsd(total)}
            </span>
          </div>
        </div>
      </div>
      <div className="btns">
        <button type="button" className="st-mbtn" disabled={e.zipping || images === 0} onClick={() => void e.downloadZip()}>
          {e.zipping ? (e.zipProgress?.label ?? "zipping…") : `Download ${images} · zip`}
        </button>
        {/* Resume / Retry are off while e.running — THIS tab's loop only; generate-swap's per-photo
            claim is what stops a second tab (or a reload mid-run) from sending a photo twice */}
        {resumable ? (
          <button type="button" className="st-mbtn" onClick={() => void e.runLoop()}>
            Resume
          </button>
        ) : (
          <button
            type="button"
            className="st-mbtn"
            disabled={pc.failed === 0 || e.running || cancelled}
            title={pc.failed > 0 ? "Sends every failed photo again — a new prompt and RunPod job each (app spend)" : undefined}
            onClick={() => void e.retryLoop()}
          >
            Retry {pc.failed} failed
          </button>
        )}
        <span className="st-mboard">
          <SendToBoardChip e={e} />
        </span>
        <button
          type="button"
          className="st-mbtn bad"
          disabled={!cancellable}
          onClick={async () => {
            const ok = await confirm({
              title: "Cancel this batch?",
              body: "Nothing more is sent. Photos already on RunPod still finish — their GPU time is paid either way.",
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

export default function SwapMonitor({ e, v }: { e: BatchEngine; v: SwapBatchView }) {
  // the lightbox: "<itemId>" or "<itemId>#k" (output k, SwapCompare's ids)
  const [lbId, setLbId] = useState<string | null>(null);
  // the photo whose detail fills the rail — by item id, so re-fetches and realtime keep it
  const [selId, setSelId] = useState<string | null>(null);
  const bc = useBatchCharacter(v.characterId);
  const avatar = batchAvatarUrl(bc, v.refs.head || null);
  const sel = selId ? (e.groups.find((g) => g.slots[0]?.item.id === selId) ?? null) : null;
  const { batch, counts } = e;
  const cancelled = batch?.status === "cancelled";
  const settled = e.settled || batch?.status === "done";
  const big = settled || cancelled;
  const cb = cancelled ? cancelledBreakdown(e.items, e.gens) : null;
  const pc = photoCounts(e.groups, e.gens);
  const n = e.items.length || v.photos;
  const started = batch ? new Date(batch.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }) : "—";
  const state = cancelled ? "cancelled" : settled ? "done" : batch?.status === "preparing" ? "preparing" : "running";
  const eta = swapEtaSec(e.items, e.gens, counts, { steps: v.steps, batch: v.batch }, SWAP_SUBMIT_PARALLEL);
  const total = Math.max(1, pc.total);
  const tab = tabNoteOf(e, pc, settled, cancelled);
  // the header's tab note owns "may I leave?" — the counts line drops its "· you can leave" whenever
  // the note shows (the Wan monitor's rule)
  const leave = tab ? null : " · you can leave";
  const pct = (k: number) => `${(k / total) * 100}%`;
  // some photo runs its own clothing: the rows keep a column for it (bulk-l)
  const lookCol = e.items.some((it) => photoLook(it, v).clothingOwn);

  // the last phase each running row showed ("failed at <stage>" once it fails — swapRowView)
  useEffect(() => notePhases(e.gens), [e.gens]);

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

  const open = (itemId: string, k: number) => setLbId(swapLightboxId(itemId, k));

  return (
    <>
      <div className="st-head">
        <span className="st-title">
          {v.characterName || "Batch"} · {n} {n === 1 ? "photo" : "photos"}
        </span>
        <span className="st-sub">
          batch <span className="num">{shortId(e.batchId)}</span> · {state} · started <span className="num">{started}</span>
        </span>
        <BatchesPopover currentId={e.batchId} />
        <span className="st-spacer" />
        {tab && <TabNote state={tab.state} left={tab.left} total={counts.total} kind="photos" />}
        <SpendChip />
      </div>
      <div className="st-magg">
        <div className="bar" role="img" aria-label={`${pc.done} of ${pc.total} done`}>
          {pc.done > 0 && <i className="ok" style={{ width: pct(pc.done) }} />}
          {pc.running > 0 && <i className="run" style={{ width: pct(pc.running) }} />}
          {pc.failed > 0 && <i className="bad" style={{ width: pct(pc.failed) }} />}
        </div>
        <div className="cnt">
          <span className="on">
            <span className="num">{pc.done}</span> of <span className="num">{pc.total}</span> done
          </span>
          <span>
            <span className="num">{pc.running}</span> running
          </span>
          <span>
            <span className="num">{pc.queued}</span> {cancelled ? "never sent" : "queued"}
          </span>
          {pc.failed > 0 && (
            <span className="bad">
              <span className="num">{pc.failed}</span> failed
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
        {e.notice && <div className="note">{e.notice}</div>}
      </div>
      <div className={`st-mrows${big ? " big" : ""}`}>
        {e.groups.map((g) => (
          <Row
            key={g.slots[0].item.id}
            g={g}
            e={e}
            v={v}
            big={big}
            lookCol={lookCol}
            onOpen={open}
            selected={g.slots[0].item.id === selId}
            onSelect={(id) => setSelId((cur) => (cur === id ? null : id))}
          />
        ))}
        {e.groups.length === 0 && <div className="st-mempty">Loading the photos…</div>}
      </div>
      {sel ? (
        <SwapItemDetail
          key={sel.slots[0].item.id}
          g={sel}
          e={e}
          v={v}
          avatar={avatar}
          avatarLoaded={bc.loaded}
          onBack={() => setSelId(null)}
          onOpen={open}
        />
      ) : (
        <Rail e={e} v={v} pc={pc} avatar={avatar} avatarLoaded={bc.loaded} />
      )}
      <SwapBulkLightbox e={e} v={v} openId={lbId} onOpen={setLbId} avatar={avatar} />
      <ToastHost />
    </>
  );
}
