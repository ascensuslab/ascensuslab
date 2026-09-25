"use client";

// One row per SOURCE — repeats mean one source maps to n results, and a flat
// grid loses that relationship (designer's call, Addendum 04). Result slots:
// filled media · indeterminate sweep · failed tint · empty (queued).
// Wan 3.0 clips batches (one row per clip): the settings line comes from the
// generation row's params once it exists (`480p · 10 s · wan3 · ≈ $0.61 on
// your Atlas key`), before that from the batch + the clip's override; the
// clip's composed prompt (Gemini's, or the one sent) shows, click expands.

import { useState } from "react";
import { useRouter } from "next/navigation";
import CardMedia from "@/components/CardMedia";
import StatusPill from "@/components/ui/StatusPill";
import { Chip } from "@/components/ui/chips";
import { toast } from "@/components/ui/feedback";
import { fmtClock, fmtDur, type SourceGroup, type SlotView } from "@/components/bulk/bulkDerive";
import { wanBatchView, wanItemView, type WanBatchView } from "@/components/bulk/BatchDrawer";
import { BILLING_MODE, estWanUsd, fmtUsdFlat } from "@/lib/pricing";
import { isVideoBatch } from "@/lib/bulkKind";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { wanAutoDuration } from "@/lib/wan/settings";
import type { BatchEngine } from "@/components/bulk/useBatchEngine";

// the per-slot activity states (bulkDerive's "analyzing" is Slice I's)
const ACTIVE_STATES = new Set(["captioning", "analyzing", "submitting", "generating"]);

/** A wan clip's settings line + its composed prompt, from the generation row's params when it
 *  was sent, else from the batch's settings and the clip's own override. */
function wanRowInfo(v: WanBatchView, slot: SlotView | undefined): { line: string; prompt: string | null } {
  const gp = (slot?.gen?.params ?? null) as { settings?: { resolution?: string; duration?: number }; atlasUsd?: number; prompt?: string } | null;
  const it = slot?.item as (SlotView["item"] & { params?: unknown }) | undefined;
  const ip = wanItemView(it?.params);
  const composed = it?.prompt?.trim() ? it.prompt : typeof gp?.prompt === "string" && gp.prompt.trim() ? gp.prompt : null;
  if (gp?.settings && typeof gp.settings.duration === "number" && gp.settings.resolution) {
    const usd = Number(gp.atlasUsd);
    return {
      line: `${gp.settings.resolution} · ${gp.settings.duration} s · wan3 · ≈ ${fmtUsdFlat(Number.isFinite(usd) ? usd : 0)} on your Atlas key`,
      prompt: composed,
    };
  }
  const d = ip.duration ?? v.duration;
  const seconds = d === "auto" ? (ip.seconds ? wanAutoDuration(ip.seconds) : null) : d;
  return {
    line:
      `${v.resolution} · ${seconds != null ? `${seconds} s` : "auto"} · wan3` +
      (seconds != null ? ` · ≈ ${fmtUsdFlat(estWanUsd(seconds, v.resolution))} on your Atlas key` : ""),
    prompt: composed,
  };
}

function RowStatus({ g }: { g: SourceGroup }) {
  switch (g.state) {
    case "done":
      return <StatusPill state="done" />;
    case "running":
      return <StatusPill state="running">running</StatusPill>;
    case "failed":
      return <StatusPill state="failed" />;
    default:
      return <StatusPill state="queued" />;
  }
}

export default function MonitorRows({
  e,
  onOpenPreview,
}: {
  e: BatchEngine;
  /** opens the result preview at a specific slot (item id) */
  onOpenPreview?: (itemId: string) => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null); // the row whose prompt is expanded
  const { batch, groups, now } = e;
  const isVideo = isVideoBatch(batch?.params);
  const wan = wanBatchView(batch?.params);
  // Settled batches are for REVIEWING results — media grows (Daniel, drop 13).
  const big = e.settled || batch?.status === "done" || batch?.status === "cancelled";
  const trigger = batch?.params?.trigger;
  const denoise = batch?.params?.denoise;
  const size =
    batch?.params?.aspect === "source"
      ? `source ~${batch?.params?.mp ?? 2.2}MP`
      : batch?.params?.width && batch?.params?.height
        ? `${batch.params.width}×${batch.params.height}`
        : "1288×1712";

  return (
    <div className={`rs-mrows${big ? " big" : ""}${isVideo ? " vid" : ""}`}>
      <div className="rs-mcolh">
        <span>source</span>
        <span>{wan ? "prompt · settings" : isVideo ? "settings" : "prompt · params"}</span>
        <span>{isVideo ? "result" : `results ×${batch?.params?.repeats ?? 1}`}</span>
        <span style={{ textAlign: "right" }}>time</span>
        <span>status</span>
        <span style={{ textAlign: "right" }}>actions</span>
      </div>
      {groups.map((g) => {
        const prompt = g.firstPrompt
          ? trigger
            ? `${trigger}, ${g.firstPrompt}`
            : g.firstPrompt
          : null;
        // video rows describe their per-pair output instead of a caption
        const it0 = g.slots[0]?.item;
        const videoLine =
          isVideo && !wan && it0
            ? `${it0.width ?? "?"}×${it0.height ?? "?"} · ${it0.fps ?? 30}→${(it0.fps ?? 30) * 2}fps · ≤${it0.max_seconds ?? 20}s`
            : null;
        const wanInfo = wan ? wanRowInfo(wan, g.slots[0]) : null;
        const clipName = wan ? wanItemView((it0 as { params?: unknown } | undefined)?.params).name : undefined;
        const rowKey = g.slots[0].item.id;
        const firstDone = g.slots.find((s) => s.state === "done" && s.gen?.image_urls?.[0]);
        const time =
          g.state === "running" && g.activeSince != null
            ? fmtClock((now - g.activeSince) / 1000)
            : g.avgSec != null
              ? fmtDur(g.avgSec)
              : "—";
        return (
          <div key={g.slots[0].item.id} className={`rs-mrow ${g.state === "failed" ? "bad" : ""}`}>
            <span
              className="rs-srcth"
              style={onOpenPreview ? { cursor: "pointer" } : undefined}
              title="click to preview"
              onClick={() => onOpenPreview?.(g.slots[0].item.id)}
            >
              {isVideo ? (
                <video src={g.sourceUrl} muted playsInline preload="metadata" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={thumbUrl(g.sourceUrl, 200)}
                  onError={thumbFallback}
                  alt={`source ${g.firstIdx + 1}`}
                  loading="lazy"
                />
              )}
            </span>
            {wan && wanInfo ? (
              <span className="rs-mmeta">
                <span className="id">
                  s-{String(g.firstIdx + 1).padStart(3, "0")}
                  {clipName ? ` · ${clipName}` : ""}
                </span>
                {wanInfo.prompt ? (
                  <span
                    className={`p rs-bwp${open === rowKey ? " open" : ""}`}
                    title={open === rowKey ? "click to fold" : `${wanInfo.prompt}\n\n(click to unfold)`}
                    onClick={() => setOpen((o) => (o === rowKey ? null : rowKey))}
                  >
                    {wanInfo.prompt}
                  </span>
                ) : (
                  <span className="p" style={{ color: "var(--rs-text-faint)" }}>
                    {g.slots[0].state === "analyzing"
                      ? "Gemini is watching the clip…"
                      : wan.analyze && g.state !== "failed"
                        ? "waiting for Gemini…"
                        : g.state === "failed"
                          ? "—"
                          : "the prompt is composed when the clip is sent"}
                  </span>
                )}
                <span className="chips">
                  <span className="rs-bwline">{wanInfo.line}</span>
                  {wanInfo.prompt && (
                    <button
                      type="button"
                      className="cp"
                      title="copy the clip's composed prompt"
                      onClick={() => {
                        void navigator.clipboard.writeText(wanInfo.prompt ?? "");
                        toast({ kind: "ok", title: "Prompt copied" });
                      }}
                    >
                      copy
                    </button>
                  )}
                </span>
              </span>
            ) : (
            <span className="rs-mmeta">
              <span className="id">s-{String(g.firstIdx + 1).padStart(3, "0")}</span>
              <span className="p" title={prompt ?? videoLine ?? undefined}>
                {isVideo ? (videoLine ?? "—") : (prompt ?? (g.state === "ready" ? "waiting for caption…" : "—"))}
              </span>
              <span className="chips">
                {isVideo ? <span>sky</span> : <span>{size}</span>}
                {!isVideo && denoise != null && <span>{denoise}</span>}
                <span>×{g.slots.length}</span>
                {prompt && (
                  <button
                    type="button"
                    className="cp"
                    title="copy the exact prompt used (incl. trigger)"
                    onClick={() => {
                      void navigator.clipboard.writeText(prompt);
                      toast({ kind: "ok", title: "Prompt copied" });
                    }}
                  >
                    copy
                  </button>
                )}
              </span>
            </span>
            )}
            <span className="rs-res">
              {g.slots.map((s) => {
                const url = s.gen?.image_urls?.[0];
                if (s.state === "done" && url) {
                  return (
                    <CardMedia
                      key={s.item.id}
                      url={url}
                      thumbWidth={200}
                      alt={`result ${s.item.idx + 1}`}
                      draggable
                      generationId={s.gen!.id}
                      title="click to preview · drag to any dropzone"
                      onClick={() => onOpenPreview?.(s.item.id)}
                    />
                  );
                }
                if (s.state === "failed") {
                  return (
                    <span key={s.item.id} className="slot bad">
                      failed
                    </span>
                  );
                }
                const active = ACTIVE_STATES.has(s.state);
                return (
                  <span key={s.item.id} className="slot">
                    {active ? (
                      <span className="rs-wire" style={{ position: "absolute", left: 0, right: 0, bottom: 0 }} />
                    ) : null}
                  </span>
                );
              })}
            </span>
            <span className="rs-mtime">{time}</span>
            <span className="rs-mst">
              <RowStatus g={g} />
              {g.error && (
                <span className="why" title={g.error}>
                  {g.error.length > 42 ? `${g.error.slice(0, 42)}…` : g.error}
                  {g.failedCount > 0 && e.costInfo.unit > 0
                    ? BILLING_MODE === "usd"
                      ? " · not billed"
                      : ` · ${g.failedCount * e.costInfo.unit} cr refunded`
                    : ""}
                </span>
              )}
            </span>
            <span className="rs-macts">
              {/* old SKY rows have no generator to reuse; a Wan row reloads its job in Studio › Video */}
              {firstDone && (!isVideo || wan) && (
                <>
                  <Chip
                    outline
                    title="load this generation's exact inputs into the studio"
                    onClick={() => router.push(`/?reuse=${firstDone.gen!.id}`)}
                  >
                    reuse source
                  </Chip>
                </>
              )}
              {/* not on Wan rows (isWanBatch): re-sending a failed Wan clip is paid — the header's
                  "Retry n failed" is its only path */}
              {g.state === "failed" && batch?.status !== "cancelled" && !wan && (
                <Chip outline disabled={e.running} title="re-runs the batch loop — settled items are skipped" onClick={e.runLoop}>
                  retry
                </Chip>
              )}
              {(g.state === "running" || g.state === "ready") &&
                batch?.status !== "cancelled" &&
                batch?.status !== "done" && (
                  <Chip outline disabled title="per-item cancel needs a server API — not available yet">
                    cancel
                  </Chip>
                )}
            </span>
          </div>
        );
      })}
      {groups.length === 0 && (
        <div style={{ padding: 24, color: "var(--rs-text-faint)", fontSize: "var(--rs-t-chip)" }}>
          Loading batch…
        </div>
      )}
    </div>
  );
}
