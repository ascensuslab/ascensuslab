"use client";

// Batch monitor (Addendum 04): source vs result, one row per source. The
// engine (module core) keeps orchestrating across screen switches; this
// screen is just a live view + the batch-level actions.
// A Wan 3.0 clips batch gets the Stone monitor (WanMonitor, redesign 2026-09 §5 R2); old image
// batches and old SKY pairs batches keep the old pieces, READ-ONLY since the image pipeline was
// removed (2026-09-26): rows, results, the lightbox, the zip, Send to Board — no run, retry,
// reuse or cancel. History's image-batch rows open here.
// A Bulk › Photos batch (kind "swap", docs/BULK_SWAP.md) gets its own monitor (SwapMonitor, bulk-k
// 2026-09-29) — desktop only: at phone width PhoneGate's "Open this on a desktop", like Bulk staging.
// A Bulk › Upscale batch (kind "upscale", docs/BULK_UPSCALE.md) gets UpscaleMonitor (2026-09-30), the same way.
// A Bulk › Carousels batch (kind "carousel", docs/BULK_CAROUSELS.md) gets CarouselMonitor (2026-10-04), the same way.

import { useState } from "react";
import Link from "next/link";
import StatusPill from "@/components/ui/StatusPill";
import { Banner, ToastHost } from "@/components/ui/feedback";
import SpendChip from "@/components/costs/SpendChip";
import { useBatchEngine } from "@/components/bulk/useBatchEngine";
import { shortId } from "@/components/bulk/bulkDerive";
import MonitorHeader from "@/components/bulk/MonitorHeader";
import MonitorRows from "@/components/bulk/MonitorRows";
import MonitorRail from "@/components/bulk/MonitorRail";
import BatchesPopover from "@/components/bulk/BatchesPopover";
import BulkLightbox from "@/components/bulk/BulkLightbox";
import { carouselBatchView, swapBatchView, upscaleBatchView, wanBatchView } from "@/components/bulk/batchData";
import WanMonitor from "@/components/bulk/WanMonitor";
import SwapMonitor from "@/components/bulk/SwapMonitor";
import UpscaleMonitor from "@/components/bulk/UpscaleMonitor";
import CarouselMonitor from "@/components/bulk/CarouselMonitor";
import { PhoneGate } from "@/components/ui/DesktopOnly";
import { isVideoBatch } from "@/lib/bulkKind";

function BatchPill({ status }: { status: string }) {
  switch (status) {
    case "done":
      return <StatusPill state="done" />;
    case "running":
      return <StatusPill state="running">running</StatusPill>;
    case "cancelled":
      return <StatusPill state="queued">cancelled</StatusPill>;
    case "preparing":
      return <StatusPill state="queued">preparing</StatusPill>;
    default:
      return null;
  }
}

export default function BatchMonitor({ batchId }: { batchId: string }) {
  const e = useBatchEngine(batchId);
  const [lbId, setLbId] = useState<string | null>(null);
  const wan = wanBatchView(e.batch?.params);
  const swap = swapBatchView(e.batch?.params);
  const upscale = upscaleBatchView(e.batch?.params);
  const carousel = carouselBatchView(e.batch?.params);

  if (e.notFound) {
    return (
      <div className="rs-main">
        <div className="rs-empty page">
          <div className="t">No batch with that id — it may have been cleared.</div>
          <div className="d"><Link href="/bulk">Back to Bulk</Link></div>
        </div>
      </div>
    );
  }

  if (wan) return <WanMonitor e={e} wan={wan} />;
  if (swap)
    return (
      <PhoneGate title="Batch monitor">
        <SwapMonitor e={e} v={swap} />
      </PhoneGate>
    );
  if (upscale)
    return (
      <PhoneGate title="Batch monitor">
        <UpscaleMonitor e={e} v={upscale} />
      </PhoneGate>
    );
  if (carousel)
    return (
      <PhoneGate title="Batch monitor">
        <CarouselMonitor e={e} v={carousel} />
      </PhoneGate>
    );

  // still reading the batch: the header only (no flash of the old monitor)
  if (!e.batch) {
    return (
      <div className="st-head">
        <span className="st-title">Batch monitor</span>
        <span className="st-sub">
          batch <span className="num">{shortId(batchId)}</span> · loading…
        </span>
        <span className="st-spacer" />
        <SpendChip />
      </div>
    );
  }

  return (
    <>
      <div className="rs-main">
        <div className="rs-topbar">
          <span className="rs-crumb">
            Batch <b>/ {shortId(batchId)}</b>
          </span>
          {e.batch && <BatchPill status={e.batch.status} />}
          {e.batch?.params?.templateName && (
            <span className="rs-credits">
              template · <b>{e.batch.params.templateName}</b>
              {e.batch.params.trigger && (
                <span className="rs-mono" style={{ marginLeft: 6, color: "var(--rs-text-dim)" }}>
                  {e.batch.params.trigger}
                </span>
              )}
            </span>
          )}
          <BatchesPopover currentId={batchId} />
          <span className="rs-spacer" />
          <SpendChip />
        </div>
        <MonitorHeader e={e} />
        {e.notice && (
          <div style={{ padding: "8px 16px 0" }}>
            <Banner>{e.notice}</Banner>
          </div>
        )}
        <MonitorRows e={e} onOpenPreview={setLbId} />
      </div>
      <MonitorRail e={e} />
      <BulkLightbox
        groups={e.groups}
        openId={lbId}
        onOpen={setLbId}
        video={isVideoBatch(e.batch?.params)}
        batchLabel={`batch ${e.batch?.name || e.batch?.params?.templateName || shortId(batchId)}`}
      />
      <ToastHost />
    </>
  );
}
