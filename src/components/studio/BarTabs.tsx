"use client";

// The mode tab above the generation bar (docs/REDESIGN_2026-09.md §5 R1): "Video · Wan 3.0".
// Dev mode's "Image" pill went with the image pipeline on 2026-09-26, so this is the one tab —
// kept as the bar's label.

export default function BarTabs() {
  return (
    <div className="st-bar-tabs" role="tablist" aria-label="Generate">
      <button type="button" role="tab" aria-selected>
        Video <span className="k">Wan 3.0</span>
      </button>
    </div>
  );
}
