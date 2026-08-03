"use client";

// "SOURCES · 127 of 500 · ×2 repeats → 254 images" + state filter chips.
// Clear all only exists while staging (once live, sources are the batch).

import { useBulk, MAX_ITEMS, MAX_VIDEOS, type BulkFilter } from "@/components/bulk/useBulkStaging";
import { Chip } from "@/components/ui/chips";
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
  const videos = !live && s.srcMode === "videos";
  const count = live
    ? new Set(engine.items.map((it) => it.source_url)).size
    : s.sourceCount;
  const max = videos ? MAX_VIDEOS : MAX_ITEMS;

  return (
    <div className="rs-secthead">
      <h2 className="rs-sectionhead">{videos ? "Sources · video frames" : "Sources"}</h2>
      <span className="n">
        {live
          ? `${count} · ×${engine.batch?.params?.repeats ?? 1} → ${engine.counts.total} images`
          : videos
            ? `${count} video${count === 1 ? "" : "s"} · 1 frame each${
                s.repeats > 1 ? ` · ×${s.repeats} repeats` : ""
              } → ${count * s.repeats} images`
            : `${count} of ${max}${
                s.repeats > 1 ? ` · ×${s.repeats} repeats → ${count * s.repeats} images` : ""
              }`}
      </span>
      <span className="f">
        {videos ? (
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
