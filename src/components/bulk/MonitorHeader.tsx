"use client";

// Batch monitor header (Addendum 04): title + the DETERMINATE aggregate —
// counts are countable, so this is where progress certainty lives (per-item
// bars stay indeterminate). Segmented track: done=green · running=select ·
// failed=red, over the neutral remainder.

import { Chip } from "@/components/ui/chips";
import Button from "@/components/ui/Button";
import SendToBoardChip from "@/components/board/SendToBoardChip";
import { cancelledBreakdown, fmtEta } from "@/components/bulk/bulkDerive";
import type { BatchEngine } from "@/components/bulk/useBatchEngine";

export default function MonitorHeader({ e }: { e: BatchEngine }) {
  const { batch, counts, timing, settled } = e;
  const total = Math.max(1, counts.total);
  const cancelled = batch?.status === "cancelled";
  const cb = cancelled ? cancelledBreakdown(e.items, e.gens) : null;
  const startedAt = timing.startedAt
    ? new Date(timing.startedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : "—";
  const sources = new Set(e.items.map((it) => it.source_url)).size;
  const repeats = batch?.params?.repeats ?? 1;
  const cancellable =
    batch != null && (batch.status === "preparing" || batch.status === "running") && !settled;

  return (
    <div className="rs-bar">
      <span>
        <span className="ttl">Bulk · {batch?.params?.templateName || batch?.name || "batch"}</span>
        <br />
        <span className="sub">
          {sources} source{sources === 1 ? "" : "s"} · ×{repeats} · started {startedAt}
        </span>
      </span>
      <span className="rs-agg">
        <span className="lb">
          <span>
            <b>{counts.done}</b> of {counts.total} done
          </span>
          <span>{timing.etaSec != null ? fmtEta(timing.etaSec) : ""}</span>
        </span>
        <span className="rs-aggtrack">
          <i style={{ width: `${(counts.done / total) * 100}%`, background: "var(--rs-ok)" }} />
          <i style={{ width: `${(counts.running / total) * 100}%`, background: "var(--rs-select)" }} />
          <i style={{ width: `${(counts.failed / total) * 100}%`, background: "var(--rs-err)" }} />
          {/* cancelled: the remainder is work that will never happen — hatched,
              absent, not pending (Addendum 05) */}
          {cancelled && <i className="rs-hatch" style={{ flex: 1 }} />}
        </span>
        <span className="lb">
          {cb ? (
            <span>
              {counts.done} done
              {cb.inFlight > 0 ? ` · ${cb.inFlight} in flight will still land` : ""} ·{" "}
              {cb.neverSubmitted} never submitted
            </span>
          ) : (
            <span>
              {counts.done} done · {counts.running} running · {counts.queued} queued
            </span>
          )}
          {counts.failed > 0 && <span className="bad">{counts.failed} failed</span>}
        </span>
      </span>
      <span className="rs-spacer" style={{ minWidth: 12 }} />
      <Chip outline disabled={e.zipping || counts.done === 0} onClick={e.downloadZip}>
        {e.zipping ? (e.zipProgress?.label ?? "zipping…") : "Download done · zip"}
      </Chip>
      <SendToBoardChip e={e} />
      {settled && counts.failed > 0 && batch?.status !== "cancelled" && (
        <Chip outline disabled={e.running} onClick={e.runLoop}>
          Retry {counts.failed} failed
        </Chip>
      )}
      {!settled && !e.running && batch?.status !== "cancelled" && counts.total > 0 && (
        <Chip outline onClick={e.runLoop}>
          Resume
        </Chip>
      )}
      {cancellable && (
        <Button variant="danger" size="sm" onClick={e.cancel}>
          Cancel batch
        </Button>
      )}
    </div>
  );
}
