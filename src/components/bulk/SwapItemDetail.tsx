"use client";

// One photo of a Bulk › Photos batch, in the monitor's side panel (bulk-k, 2026-09-29 — WanItemDetail's
// pattern: a click on a row swaps the batch rail for this; the same row, Escape or "← Batch" bring it
// back). Read-only over the engine snapshot (items + gens), so realtime and the 3 s poll flow in:
//   1. Status — photo id + name + size, the state, sent / finished / elapsed, the failure verbatim
//      ("failed at <stage>" — the last phase seen), this photo's RunPod cost (its row's gpuSeconds ×
//      $0.00044; ≈ the estimate while it runs) and the prompt writer's (params.promptMeta.usd), the seed;
//   2. Inputs used — the character, the photo, notes / settings, and every picture with its @ImageN
//      token (the canvas = the photo, head / body / expressions, clothing, extras — what the row ran,
//      else the batch's snapshot), each opening the ORIGINAL in a new tab; hovering a thumb lights its
//      <imageN> in the prompt below (the Studio rail's mechanism — RailBits ShippedPrompt `lit`);
//      the notes and the clothing are the ones that ran (the row's params.swap, else the photo's own
//      — bulk-l per-photo overrides — else the batch's), marked "this photo’s own" when they were;
//   3. The Written prompt — what Gemini wrote and went to RunPod (generations.prompt);
//   4. This photo's actions — open its images (the lightbox), Retry (the engine's retryLoop, the row's
//      Retry: it re-sends every failed photo, and says so).

import { useState, type ReactNode } from "react";
import StatusPill, { type PillState } from "@/components/ui/StatusPill";
import SidePanel from "@/components/ui/SidePanel";
import { photoId } from "@/components/bulk/PhotoGrid";
import type { SwapBatchView } from "@/components/bulk/batchData";
import type { SourceGroup } from "@/components/bulk/bulkDerive";
import type { BatchEngine } from "@/components/bulk/useBatchEngine";
import {
  clock,
  lastPhaseOf,
  photoFailedAt,
  photoGen,
  photoJobOrSnapshot,
  photoLook,
  photoName,
  photoSeed,
  photoSize,
  photoState,
  photoStatus,
  type PhotoState,
} from "@/components/bulk/swapRowView";
import { InputLink, ShippedPrompt } from "@/components/studio/RailBits";
import { swapInputs, swapTag } from "@/components/studio/SwapRailParts";
import { TicksRow } from "@/components/studio/SwapTile";
import { swapOf, swapProgressOf, swapTooltip, tickState } from "@/components/studio/studioJobs";
import { estSwapUsd, fmtUsd, gpuUsd, rowGpuSeconds } from "@/lib/pricing";
import { thumbFallback, thumbUrl } from "@/lib/thumb";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const hhmm = (iso: string | null | undefined): string | null =>
  iso ? new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }) : null;

const PILL: Record<PhotoState, PillState> = {
  done: "done",
  failed: "failed",
  writing: "running",
  running: "running",
  queued: "queued",
  unsent: "queued",
};

export default function SwapItemDetail({
  g,
  e,
  v,
  avatar,
  avatarLoaded,
  onBack,
  onOpen,
}: {
  g: SourceGroup;
  e: BatchEngine;
  v: SwapBatchView;
  /** the batch character's picture (useBatchCharacter → batchAvatarUrl) */
  avatar: string | null;
  avatarLoaded: boolean;
  onBack: () => void;
  /** open the lightbox on this photo's output k (0-based) */
  onOpen: (itemId: string, k: number) => void;
}) {
  // the hovered input's tag in the Written prompt ("<image2>")
  const [lit, setLit] = useState<string | null>(null);
  const slot = g.slots[0];
  const it = slot.item;
  const gen = photoGen(slot, e.gens);
  const st = photoState(slot, gen);
  const cancelled = e.batch?.status === "cancelled";
  const job = photoJobOrSnapshot(slot, gen, v, e.now, lastPhaseOf(gen?.id));
  const status = photoStatus(st, cancelled);
  const id = photoId(g.firstIdx);
  const name = photoName(it);
  const size = photoSize(it);
  const failed = st === "failed";
  const active = st === "writing" || st === "queued" || st === "running";
  const failedAt = failed ? photoFailedAt(job, gen) : null;
  const error = failed ? (g.error ?? gen?.error ?? it.error ?? "failed") : null;
  const images = st === "done" ? (job.images ?? []) : [];
  const sent = hhmm(gen?.created_at);
  const finished = gen && (gen.status === "completed" || gen.status === "failed") ? hhmm(gen.completed_at) : null;
  const t0 = gen ? new Date(gen.created_at).getTime() : NaN;
  const t1 = gen?.completed_at && !active ? new Date(gen.completed_at).getTime() : active ? e.now : NaN;
  const elapsed = Number.isFinite(t1 - t0) ? Math.max(0, (t1 - t0) / 1000) : null;
  const seconds = rowGpuSeconds(gen?.params);
  const promptUsd = Number(obj(obj(gen?.params).promptMeta).usd);
  const seed = photoSeed(it, gen);
  const nFailed = e.counts.failed;
  const ins = swapInputs(job);
  const prompt = (gen?.prompt ?? "").trim();
  const ticks = active ? tickState(swapProgressOf(job), 12) : null;
  // the notes and the clothing that ran (the row's), else what the photo will run with (bulk-l)
  const look = photoLook(it, v);
  const ran = swapOf(job);
  const notesRan = (ran?.task ?? look.task).trim();
  const clothingRan = ran ? (ran.refs.clothing ?? null) : look.clothing;
  const ownTag = (own: boolean) => (own ? <span className="own"> · this photo’s own</span> : null);

  const cost: ReactNode =
    seconds != null ? (
      <span>
        <span className="num">{fmtUsd(gpuUsd(seconds))}</span> <span className="dim">· RunPod GPU · {Math.round(seconds)} s</span>
      </span>
    ) : failed ? (
      <span className="dim">RunPod: no GPU time recorded</span>
    ) : st === "done" || active || st === "unsent" ? (
      <span>
        <span className="num">≈ {fmtUsd(estSwapUsd(v.steps, v.batch))}</span> <span className="dim">· RunPod GPU, estimated</span>
      </span>
    ) : null;

  return (
    <SidePanel bare className="st-mdet st-smdet" phone={{ open: true, onClose: onBack }}>
      <div className="st-mdet-head">
        <button type="button" className="st-link back" onClick={onBack} title="back to the batch · esc">
          ← Batch
        </button>
        <span className="st-spacer" />
        <span className="num dim">{id}</span>
      </div>
      <div className="st-mdet-body" data-item-id={it.id}>
        <section className="st-mdet-sec" data-sec="status" aria-label="Status">
          <div className="st-hsel">
            <button
              type="button"
              className={`res${active ? " run" : ""}`}
              disabled={!images.length}
              onClick={() => images.length && onOpen(it.id, 0)}
              title={images.length ? "open · ↑ ↓ · 0–n · esc" : active ? swapTooltip(job, e.now) || undefined : undefined}
            >
              {images.length ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumbUrl(images[0], 400)} onError={thumbFallback} alt="" />
              ) : failed ? (
                <span className="wash" />
              ) : ticks ? (
                <TicksRow mode={ticks.mode} lit={ticks.lit} n={12} />
              ) : null}
              {images.length > 1 && <span className="cnt num">×{images.length}</span>}
            </button>
            <div className="facts">
              <b className="id">{id}</b>
              <span className="nm" title={name}>
                {name}
                {size ? ` · ${size}` : ""}
              </span>
              <StatusPill state={PILL[st]}>{failed && failedAt ? `failed at ${failedAt}` : status.word}</StatusPill>
              {sent && (
                <span className="dim">
                  sent <span className="num">{sent}</span>
                  {finished ? (
                    <>
                      {" "}· {failed ? "failed" : "finished"} <span className="num">{finished}</span>
                    </>
                  ) : null}
                </span>
              )}
              {elapsed != null && (
                <span className="dim">
                  {active ? "running " : "took "}
                  <span className="num">{clock(elapsed)}</span>
                </span>
              )}
              {active && swapTooltip(job, e.now) && <span className="dim">{swapTooltip(job, e.now)}</span>}
              {cost}
              {Number.isFinite(promptUsd) && promptUsd > 0 && (
                <span>
                  <span className="num">{fmtUsd(promptUsd)}</span> <span className="dim">· Prompt enhance</span>
                </span>
              )}
              <span className="dim">
                {seed != null ? (
                  <>
                    seed <span className="num">{seed}</span>
                  </>
                ) : v.seed === null ? (
                  "random seed, rolled when sent"
                ) : (
                  <>
                    seed <span className="num">{v.seed}</span>
                  </>
                )}
              </span>
            </div>
          </div>
          {error && <div className="st-hsel-err">{error}</div>}
        </section>

        <section className="st-mdet-sec" data-sec="inputs" aria-label="Inputs used">
          <span className="st-h">Inputs used</span>
          <div className="st-lbr-who">
            {avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbUrl(avatar, 64)} onError={thumbFallback} alt="" />
            ) : (
              <span className="av">{avatarLoaded ? (v.characterName || "?").charAt(0).toUpperCase() : ""}</span>
            )}
            <div>
              <b>{v.characterName || "Character"}</b>
              <span>
                {v.steps} steps · ×{v.batch} per photo
              </span>
            </div>
          </div>
          <div className="st-lbr-meta">
            <div>
              <span>photo</span>
              <b>
                {name}
                {size ? ` · ${size}` : ""}
              </b>
            </div>
            <div>
              <span>notes</span>
              <b title={notesRan || undefined}>
                {notesRan || "—"}
                {ownTag(look.taskOwn)}
              </b>
            </div>
            <div>
              <span>clothing</span>
              <b>
                {clothingRan ? "a wardrobe outfit (@Image5)" : "none — the photo’s clothes stay"}
                {ownTag(look.clothingOwn)}
              </b>
            </div>
          </div>
          {ins.length > 0 ? (
            <div className="st-hin">
              {ins.map((p) => (
                <InputLink
                  key={p.token}
                  url={p.url}
                  token={p.token}
                  what={p.what}
                  className="i"
                  onHover={(on) => setLit(on ? swapTag(p.token) : null)}
                >
                  <span className="pic">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={thumbUrl(p.url, 200)} onError={thumbFallback} alt="" loading="lazy" />
                  </span>
                  <span className="tok">{p.token}</span>
                </InputLink>
              ))}
            </div>
          ) : (
            <span className="st-hsel-dim">No pictures recorded for this photo.</span>
          )}
        </section>

        <section className="st-mdet-sec" data-sec="prompt" aria-label="Written prompt">
          {prompt ? (
            <ShippedPrompt params={{ prompt }} tags="swap" lit={lit} label="Written prompt" />
          ) : (
            <>
              <span className="st-h">Written prompt</span>
              <span className="st-hsel-dim">
                {st === "writing"
                  ? "Prompt enhance is writing this photo’s prompt — it shows here once written."
                  : failed
                    ? "No prompt was written — the photo failed before that."
                    : cancelled
                      ? "Never written — the batch was cancelled before this photo was sent."
                      : "Prompt enhance writes this photo’s prompt when it is sent."}
              </span>
            </>
          )}
        </section>
      </div>
      {(images.length > 0 || (failed && !cancelled)) && (
        <div className="st-mdet-acts">
          {images.length > 0 ? (
            <button type="button" className="st-mbtn primary" onClick={() => onOpen(it.id, 0)}>
              {images.length > 1 ? `Open the ${images.length} images` : "Open the image"}
            </button>
          ) : (
            // the engine's retryLoop — the row's Retry, the only resend path; generate-swap's claim
            // stops a double submit. It re-sends EVERY failed photo, so the label says so.
            <button
              type="button"
              className="st-mbtn primary"
              disabled={e.running}
              title="Sends every failed photo again — a new prompt and RunPod job each (app spend)"
              onClick={() => void e.retryLoop()}
            >
              {nFailed > 1 ? `Retry all ${nFailed} failed` : "Retry this photo"}
            </button>
          )}
        </div>
      )}
    </SidePanel>
  );
}
