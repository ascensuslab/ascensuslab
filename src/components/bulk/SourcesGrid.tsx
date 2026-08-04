"use client";

// The uniform sources grid (staging + running are the SAME grid): before Run
// it shows staged sources; once a batch is live it shows the engine's
// per-source states mutating in place. The whole grid is a drop target while
// staging; live tiles click open the result preview.

import { useState } from "react";
import { useBulk } from "@/components/bulk/useBulkStaging";
import BulkTile from "@/components/bulk/BulkTile";
import { Empty } from "@/components/ui/feedback";
import { fmtClock, groupActivityLabel, type SourceGroup } from "@/components/bulk/bulkDerive";
import type { BatchEngine } from "@/components/bulk/useBatchEngine";

function groupMatchesFilter(g: SourceGroup, filter: string): boolean {
  if (filter === "all") return true;
  return g.state === filter;
}

export default function SourcesGrid({
  engine,
  onOpenPreview,
}: {
  engine: BatchEngine | null;
  /** opens the result preview at the group's first slot (item id) */
  onOpenPreview?: (itemId: string) => void;
}) {
  const s = useBulk();
  const [over, setOver] = useState(false);

  // live mode: one tile per source group
  if (engine && s.activeBatchId) {
    const groups = engine.groups.filter((g) => groupMatchesFilter(g, s.filter));
    return (
      <div className="rs-bulkgrid">
        {groups.map((g) => (
          <BulkTile
            key={g.sourceUrl}
            img={s.previewByUrl[g.sourceUrl] ?? g.sourceUrl}
            state={g.state === "ready" ? "ready" : g.state}
            label={g.state === "running" ? groupActivityLabel(g) : undefined}
            elapsed={
              g.state === "running" && g.activeSince != null
                ? fmtClock((engine.now - g.activeSince) / 1000)
                : undefined
            }
            badge={g.doneCount}
            title={g.error ?? `source ${g.firstIdx + 1} — click to preview`}
            onClick={onOpenPreview ? () => onOpenPreview(g.slots[0].item.id) : undefined}
          />
        ))}
        {groups.length === 0 && (
          <div className="rs-bulkgrid-empty">
            <Empty title="nothing here" detail={`no sources match “${s.filter}”`} />
          </div>
        )}
      </div>
    );
  }

  // staging mode: ready tiles with hover-remove; the grid itself accepts drops
  const visible = s.filter === "all" || s.filter === "ready" ? s.staged : [];
  return (
    <div
      className={`rs-bulkgrid ${over ? "over" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (e.dataTransfer.files?.length) s.addFiles(e.dataTransfer.files);
      }}
    >
      {visible.map((src) => (
        <BulkTile
          key={src.id}
          img={src.kind === "file" ? src.preview : src.url}
          state="ready"
          title={src.kind === "file" ? src.file.name : "imported / reused source"}
          onRemove={s.phase === "idle" ? () => s.removeStaged(src.id) : undefined}
        />
      ))}
      {visible.length === 0 && (
        <div className="rs-bulkgrid-empty">
          <Empty
            title="no sources yet"
            detail="drop images anywhere here, or send a selection over from Imports — each source is captioned by Grok, then regenerated with the template's character"
          />
        </div>
      )}
    </div>
  );
}
