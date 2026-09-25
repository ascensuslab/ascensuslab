"use client";

// "SOURCES · 127 of 500 · ×2 repeats → 254 images" + state filter chips.
// Clear all only exists while staging (once live, sources are the batch).
// Clips mode: "n clips of 50 → n Wan 3.0 videos"; a live video batch (an old
// SKY pairs batch or a Wan clips batch) counts per item.

import { useBulk, MAX_ITEMS, MAX_VIDEOS, MAX_WAN_CLIPS, type BulkFilter } from "@/components/bulk/useBulkStaging";
import { Chip } from "@/components/ui/chips";
import { isVideoBatch, isWanBatch } from "@/lib/bulkKind";
import type { BatchEngine } from "@/components/bulk/useBatchEngine";

const FILTERS: { id: BulkFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "ready", label: "Ready" },
  { id: "running", label: "Running" },
  { id: "done", label: "Done" },
  { id: "failed", label: "Failed" },
];

export default function SourcesHeader({ engine }: { engine: BatchEngine | null }) {
  const s = useBulk();
  const live = engine != null && s.activeBatchId != null;
  const liveVideo = live && isVideoBatch(engine.batch?.params);
  const liveWan = live && isWanBatch(engine.batch?.params);
  const frames = !live && s.srcMode === "frames";
  const clips = !live && s.srcMode === "clips";
  const count = live
    ? liveVideo
      ? engine.items.length // pairs / clips are per-item — duplicate urls stay distinct
      : new Set(engine.items.map((it) => it.source_url)).size
    : s.sourceCount;
  const max = clips ? MAX_WAN_CLIPS : frames ? MAX_VIDEOS : MAX_ITEMS;

  return (
    <div className="rs-secthead">
      <h2 className="rs-sectionhead">
        {frames ? "Sources · video frames" : clips || liveWan ? "Sources · clips" : "Sources"}
      </h2>
      <span className="n">
        {live
          ? liveWan
            ? `${count} clip${count === 1 ? "" : "s"} → ${engine.counts.total} Wan 3.0 videos`
            : liveVideo
              ? `${count} pair${count === 1 ? "" : "s"} → ${engine.counts.total} videos`
              : `${count} · ×${engine.batch?.params?.repeats ?? 1} → ${engine.counts.total} images`
          : clips
            ? `${count} clip${count === 1 ? "" : "s"} of ${max} → ${count} Wan 3.0 video${count === 1 ? "" : "s"}`
            : frames
              ? `${count} video${count === 1 ? "" : "s"} · 1 frame each${
                  s.repeats > 1 ? ` · ×${s.repeats} repeats` : ""
                } → ${count * s.repeats} images`
              : `${count} of ${max}${
                    s.repeats > 1 ? ` · ×${s.repeats} repeats → ${count * s.repeats} images` : ""
                  }`}
      </span>
      <span className="f">
        {clips ? (
          count > 0 && (
            <Chip outline onClick={s.clearAll}>
              Clear all
            </Chip>
          )
        ) : frames ? (
          count > 0 && (
            <>
              <Chip outline onClick={() => s.scrubAll("zero")}>
                Scrub all to 00:00
              </Chip>
              <Chip outline onClick={() => s.scrubAll("middle")}>
                Use middle frame
              </Chip>
              <span style={{ width: 1, height: 16, background: "var(--rs-line)", margin: "0 5px" }} />
              <Chip outline onClick={s.clearAll}>
                Clear all
              </Chip>
            </>
          )
        ) : (
          <>
            {FILTERS.map((f) => (
              <Chip key={f.id} on={s.filter === f.id} onClick={() => s.setFilter(f.id)}>
                {f.label}
              </Chip>
            ))}
            {!live && count > 0 && (
              <>
                <span
                  style={{ width: 1, height: 16, background: "var(--rs-line)", margin: "0 5px" }}
                />
                <Chip outline onClick={s.clearAll}>
                  Clear all
                </Chip>
              </>
            )}
          </>
        )}
      </span>
    </div>
  );
}
