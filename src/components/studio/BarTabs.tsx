"use client";

// The mode tabs above the generation bar (docs/REDESIGN_2026-09.md §5 R1): "Video · Wan 3.0",
// and — with dev mode only — a live "Image" pill that opens the Image tabs (Compose / Engine /
// Faceswap in the side panel). Without dev mode there is no Image pill (R7, Daniel: "remove the
// 'Image · paused' thing until we actually add back images").

import { useStudio } from "@/components/studio/useStudioState";
import { useDevMode } from "@/lib/useDevMode";

export default function BarTabs() {
  const s = useStudio();
  const { images } = useDevMode();
  const onVideo = s.tab === "video";
  return (
    <div className="st-bar-tabs" role="tablist" aria-label="Generate">
      <button type="button" role="tab" aria-selected={onVideo} className={onVideo ? undefined : "off"} onClick={() => s.setTab("video")}>
        Video <span className="k">Wan 3.0</span>
      </button>
      {/* Image generation is dev-mode only; without it there is no Image pill at all (Daniel, R7) */}
      {images && (
        <button type="button" role="tab" aria-selected={!onVideo} className={onVideo ? "off" : undefined} onClick={() => s.setTab(s.lastImageTab)}>
          Image <span className="k">dev mode</span>
        </button>
      )}
    </div>
  );
}
