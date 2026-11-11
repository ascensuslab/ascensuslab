"use client";

// UI3 (2026-11-11 — the handoff CHANGES.md §7): a reference's switch `No background` · `Original` — the References head's
// segmented control (role radiogroup, aria-label "Show"; the design's `.seg`: 2 px on --m-sel, radius 6, 24 high, 12.5 / 500
// --m-mute, the one on --m-glass-3 in ink 600 with the small shadow; 32 high and 13.5 on the phone — lightbox.css .lb-seg).
// Drawn only for a reference with a no-background copy (refStageOf's canSwitch): in the desktop top bar after the spacer,
// on the phone centred in its own row under the top bar. Lightbox.tsx owns the state.

import { SLOT_COPY } from "@/components/characters/slotsModel";

export default function RefSwitch({ original, onOriginal }: { original: boolean; onOriginal: (original: boolean) => void }) {
  return (
    <div className="lb-seg" role="radiogroup" aria-label={SLOT_COPY.show} data-ref-show="">
      <button type="button" role="radio" aria-checked={!original} data-show="cut" onClick={() => onOriginal(false)}>
        {SLOT_COPY.noBackground}
      </button>
      <button type="button" role="radio" aria-checked={original} data-show="original" onClick={() => onOriginal(true)}>
        {SLOT_COPY.original}
      </button>
    </div>
  );
}
