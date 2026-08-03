"use client";

// Batch monitor (Addendum 04): source vs result, one row per source. The
// engine (module core) keeps orchestrating across screen switches; this
// screen is just a live view + the batch-level actions.

import { useState } from "react";
import Link from "next/link";
import StatusPill from "@/components/ui/StatusPill";
import { Banner, ToastHost } from "@/components/ui/feedback";
import { useCredits } from "@/lib/useCredits";
import { useBatchEngine } from "@/components/bulk/useBatchEngine";
import { shortId } from "@/components/bulk/bulkDerive";
import MonitorHeader from "@/components/bulk/MonitorHeader";
import MonitorRows from "@/components/bulk/MonitorRows";
import MonitorRail from "@/components/bulk/MonitorRail";
import BatchesPopover from "@/components/bulk/BatchesPopover";
import BulkLightbox from "@/components/bulk/BulkLightbox";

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
  const { credits } = useCredits();
  const [lbId, setLbId] = useState<string | null>(null);

  if (e.notFound) {
    return (
      <main className="rs-main">
        <div style={{ padding: 24, color: "var(--rs-text-dim)", fontSize: "var(--rs-t-chip)" }}>
          Batch not found (or it isn&apos;t yours). <Link href="/next/bulk">Back to Bulk</Link>
        </div>
      </main>
    );
  }

  return (
    <>
      <main className="rs-main">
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
          <span className="rs-credits rs-mono">
            <b>{credits ?? "—"}</b> credits
          </span>
          <Link href="/credits" style={{ fontSize: "var(--rs-t-small)" }}>
            Buy more
          </Link>
        </div>
        <MonitorHeader e={e} />
        {e.notice && (
          <div style={{ padding: "8px 16px 0" }}>
            <Banner>{e.notice}</Banner>
          </div>
        )}
        <MonitorRows e={e} onOpenPreview={setLbId} />
      </main>
      <MonitorRail e={e} />
      <BulkLightbox
        groups={e.groups}
        openId={lbId}
        onOpen={setLbId}
        batchLabel={`batch ${e.batch?.name || e.batch?.params?.templateName || shortId(batchId)}`}
      />
      <ToastHost />
    </>
  );
}
