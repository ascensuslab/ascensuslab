"use client";

// Session header: SESSION · counts · filter + density segs · quiet Clear.
// Drop 12 §6: the Select/All/None/Add/Download/Done chip cluster is gone —
// selection lives on the grid (hover check, shift-range, ⌘A) and acts from
// THE bar at the bottom of the gallery. Clear stays, confirm-free, and states
// the fact in a toast (§8: History keeps every row).

import { useStudio } from "@/components/studio/useStudioState";
import { Seg } from "@/components/ui/fields";
import { Chip } from "@/components/ui/chips";
import { toast } from "@/components/ui/feedback";
import type { GalleryFilter } from "@/lib/jobs";

const FILTERS: { value: GalleryFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "images", label: "Images" },
  { value: "video", label: "Video" },
  { value: "failed", label: "Failed" },
];

export default function SessionHeader() {
  const s = useStudio();
  const running = s.jobs.filter((j) => j.status === "generating" || j.status === "submitting").length;
  const queued = s.jobs.filter((j) => j.status === "queued").length;
  const done = s.jobs.filter((j) => j.status === "done").length;

  const clearSession = () => {
    s.setJobs((prev) => prev.filter((j) => j.status !== "done" && j.status !== "error"));
    toast({ kind: "ok", title: "Session cleared", detail: "History keeps every row" });
  };

  return (
    <div className="rs-secthead">
      <h2 className="rs-cap">Session</h2>
      <span className="n">
        {done} results · {running} running · {queued} queued
      </span>
      <span className="f">
        {s.zipLabel && <span className="n rs-mono">{s.zipLabel}</span>}
        <Seg options={FILTERS} value={s.filter} onChange={(f) => s.setFilter(f)} />
        <Chip
          onClick={clearSession}
          disabled={done === 0 && s.jobs.every((j) => j.status !== "error")}
          title="clear finished results from the session (history keeps them)"
        >
          Clear
        </Chip>
        <span className="n rs-mono" style={{ marginLeft: 6 }}>
          /row
        </span>
        <Seg
          options={[3, 4, 5, 6].map((n) => ({ value: String(n), label: String(n) }))}
          value={String(s.galleryCols)}
          onChange={(v) => s.setGalleryCols(Number(v))}
        />
      </span>
    </div>
  );
}
