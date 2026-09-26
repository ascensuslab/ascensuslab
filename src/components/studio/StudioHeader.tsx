"use client";

// Studio's header (.st-head, docs/REDESIGN_2026-09.md §5 R1 · Studio Photo Stack): "Studio",
// "N videos · M running" (numbers mono), the filter pills — All · one per character name seen
// in the feed (Subject 1's name, params.job.characters[0].name) · Failed — and the spend chip.
// With dev mode on the Image tab, the pills are the old gallery's All · Images · Video · Failed.

import SpendChip from "@/components/costs/SpendChip";
import { useStudio, type GalleryFilterState } from "@/components/studio/useStudioState";
import { characterNames, isActive, videosOf } from "@/components/studio/studioJobs";

/** The header stays one line: at most this many character pills (the most recent). */
const MAX_NAME_PILLS = 6;

const IMAGE_FILTERS: { v: GalleryFilterState; label: string }[] = [
  { v: "all", label: "All" },
  { v: "images", label: "Images" },
  { v: "video", label: "Video" },
  { v: "failed", label: "Failed" },
];

export default function StudioHeader() {
  const s = useStudio();
  const videos = videosOf(s.jobs);
  const running = videos.filter(isActive).length;
  const names = characterNames(videos, s.video.characters).slice(0, MAX_NAME_PILLS);
  const f = s.videoFilter;
  const imageTab = s.tab !== "video";
  return (
    <div className="st-head">
      <span className="st-title">Studio</span>
      <span className="st-sub">
        <span className="num">{videos.length}</span> {videos.length === 1 ? "video" : "videos"} · <span className="num">{running}</span> running
      </span>
      <span className="st-spacer" />
      <div className="st-filters" role="group" aria-label="Filter the gallery">
        {imageTab
          ? IMAGE_FILTERS.map((x) => (
              <button key={x.v} type="button" className={`st-pill${s.filter === x.v ? " on" : ""}`} aria-pressed={s.filter === x.v} onClick={() => s.setFilter(x.v)}>
                {x.label}
              </button>
            ))
          : (
            <>
              <button type="button" className={`st-pill${f.kind === "all" ? " on" : ""}`} aria-pressed={f.kind === "all"} onClick={() => s.setVideoFilter({ kind: "all" })}>
                All
              </button>
              {names.map((n) => {
                const on = f.kind === "character" && f.name.toLowerCase() === n.toLowerCase();
                return (
                  <button key={n} type="button" className={`st-pill${on ? " on" : ""}`} aria-pressed={on} onClick={() => s.setVideoFilter(on ? { kind: "all" } : { kind: "character", name: n })}>
                    {n}
                  </button>
                );
              })}
              <button type="button" className={`st-pill${f.kind === "failed" ? " on" : ""}`} aria-pressed={f.kind === "failed"} onClick={() => s.setVideoFilter(f.kind === "failed" ? { kind: "all" } : { kind: "failed" })}>
                Failed
              </button>
            </>
          )}
      </div>
      <SpendChip />
    </div>
  );
}
