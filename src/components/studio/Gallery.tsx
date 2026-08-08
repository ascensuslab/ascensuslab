"use client";

// The gallery: uniform 3/4 tiles (states render inside the box — the grid
// never reflows), hover overlay with mono meta + Open/Pin/Reuse chips,
// click-select synced with the ledger. Newest first.

import { useEffect, useState } from "react";
import { useStudio } from "@/components/studio/useStudioState";
import Tile from "@/components/ui/Tile";
import { Empty } from "@/components/ui/feedback";
import { matchesFilter, type Job } from "@/lib/jobs";

function fmtElapsed(ms: number): string {
  const t = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

function tileMeta(j: Job): string {
  const id = j.dbId ? j.dbId.slice(0, 4) : "····";
  const secs =
    j.completedAt && j.startedAt ? ` · ${((j.completedAt - j.startedAt) / 1000).toFixed(1)}s` : "";
  return `${id} · ${j.width}×${j.height}${secs}`;
}

export default function Gallery() {
  const s = useStudio();
  const shown = s.jobs.filter((j) => matchesFilter(j, s.filter));

  // 1s tick for elapsed timers while anything is active.
  const anyActive = s.jobs.some(
    (j) => j.status === "submitting" || j.status === "queued" || j.status === "generating",
  );
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!anyActive) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [anyActive]);

  const cols = { gridTemplateColumns: `repeat(${s.galleryCols},1fr)` };

  if (shown.length === 0) {
    return (
      <div className="rs-gallery" style={cols}>
        <div className="rs-gallery-empty">
          <Empty
            title={s.filter === "all" ? "No results yet" : `No ${s.filter} in this session`}
            detail={s.filter === "all" ? "pick a template and generate" : "switch the filter to see the rest"}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="rs-gallery" style={cols}>
      {shown.map((j) => {
        const url = j.images?.[0];
        const status =
          j.status === "error"
            ? ("failed" as const)
            : j.status === "done"
              ? ("done" as const)
              : j.status === "generating"
                ? ("generating" as const)
                : ("queued" as const);
        return (
          <Tile
            key={j.id}
            status={status}
            url={url}
            selected={s.selecting ? s.selected.has(j.id) : s.selectedId === j.id}
            meta={tileMeta(j)}
            elapsed={
              j.status === "generating" || j.status === "queued" || j.status === "submitting"
                ? fmtElapsed(now - j.startedAt)
                : undefined
            }
            error={j.error}
            // "refunded" only when something was charged — a job that never
            // reached the provider (no dbId: validation rejected) deducted
            // nothing, so claiming a refund on it was simply false.
            subLabel={j.status === "error" && j.dbId ? "refunded" : undefined}
            generationId={j.dbId}
            onClick={(e) => {
              // shift/meta-click starts selecting without the Select chip
              if (s.selecting || e.shiftKey || e.metaKey || e.ctrlKey) {
                if (j.status === "done" && url) {
                  if (!s.selecting) s.setSelecting(true);
                  s.toggleSelected(j.id);
                }
              } else {
                s.setSelectedId(s.selectedId === j.id ? null : j.id);
              }
            }}
            onOpen={url ? () => s.setLightboxId(j.id) : undefined}
            actions={
              j.status === "done" && url
                ? [{ label: "Open", onClick: () => s.setLightboxId(j.id), title: "preview (double-click works too)" }]
                : undefined
            }
          />
        );
      })}
    </div>
  );
}
