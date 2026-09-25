"use client";

// The uniform sources grid (staging + running are the SAME grid): before Run
// it shows staged sources; once a batch is live it shows the engine's
// per-source states mutating in place. The whole grid is a drop target while
// staging; live tiles click open the result preview.

import { useEffect, useState } from "react";
import { useBulk } from "@/components/bulk/useBulkStaging";
import BulkTile from "@/components/bulk/BulkTile";
import { Empty, toast } from "@/components/ui/feedback";
import { Selbar } from "@/components/ui/unified";
import Button from "@/components/ui/Button";
import { useRangeSelect } from "@/lib/useRangeSelect";
import { fmtClock, groupActivityLabel, type SourceGroup } from "@/components/bulk/bulkDerive";
import { isVideoBatch } from "@/lib/bulkKind";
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
  // drop 12 §6: staging multi-select (hover-× stays as the single-remove)
  const stagedIds = s.staged.map((x) => x.id);
  const { picked, pick, none } = useRangeSelect(stagedIds);
  const pickMode = picked.size > 0;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if (e.key === "Escape" && picked.size) none();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [picked.size, none]);

  // live mode: one tile per source group
  if (engine && s.activeBatchId) {
    const isVideo = isVideoBatch(engine.batch?.params); // SKY pairs or Wan clips: the source is a video
    const groups = engine.groups.filter((g) => groupMatchesFilter(g, s.filter));
    return (
      <div className="rs-bulkgrid">
        {groups.map((g) => (
          <BulkTile
            key={g.slots[0].item.id}
            video={isVideo}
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
            <Empty title={`No sources match “${s.filter}”.`} detail="switch the filter to see the rest" />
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
          title={src.kind === "file" ? src.file.name : "reused source"}
          onRemove={s.phase === "idle" ? () => s.removeStaged(src.id) : undefined}
          picked={picked.has(src.id)}
          onPick={s.phase === "idle" ? (shift) => pick(src.id, shift) : undefined}
          pickVisible={pickMode}
        />
      ))}
      {pickMode && (
        <div style={{ gridColumn: "1 / -1", position: "sticky", bottom: 0, zIndex: 4 }}>
          <Selbar
            count={picked.size}
            breakdown="sources"
            why="staged only — nothing is uploaded until Run"
            onDone={none}
          >
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                const n = picked.size;
                for (const id of picked) s.removeStaged(id);
                none();
                toast({ kind: "ok", title: `Removed ${n} source${n === 1 ? "" : "s"}`, detail: "staging only — nothing was uploaded" });
              }}
            >
              Remove from staging
            </Button>
          </Selbar>
        </div>
      )}
      {visible.length === 0 && (
        <div className="rs-bulkgrid-empty">
          <Empty
            title="No sources yet — drop images anywhere here."
            detail="each source is captioned, then regenerated with the template's character"
          />
        </div>
      )}
    </div>
  );
}
