"use client";

// The set bars' Saved verbs (slice SV1, 2026-10-19; BRIEF §2 §3): Trending's `Save to…`, the Saved tab's `Move to…` and
// `Remove` — the set bar's underlined text buttons on desktop (TrendingSelect SetBar's `extra`), 48 × 48 outline icon
// buttons in the phone's action bar (PhoneSelBar's `extra`). They spend nothing.

import { SAVED_COPY } from "@/lib/saved/model";
import { Glyph } from "@/components/saved/SavePicker";

/** desktop: `Save to…` (opens the picker under it) */
export function SetSaveButton({ n, onClick }: { n: number; onClick: (r: DOMRect) => void }) {
  return (
    <button type="button" className="ln" aria-disabled={n === 0} title={SAVED_COPY.saveToTip} onClick={n ? (e) => onClick(e.currentTarget.getBoundingClientRect()) : undefined} data-set-save>
      {SAVED_COPY.saveTo}
    </button>
  );
}
/** phone: the bookmark (opens the picker as a sheet) */
export function PhoneSetSaveButton({ n, onClick }: { n: number; onClick: () => void }) {
  return (
    <button type="button" className="clr svd-ib" aria-disabled={n === 0} aria-label={SAVED_COPY.saveTo} onClick={n ? onClick : undefined} data-set-save>
      {Glyph.bookmark(18)}
    </button>
  );
}

/** desktop: the Saved tab's `Move to…` and `Remove` */
export function SetMoveButtons({ n, onMove, onRemove, removeLabel = SAVED_COPY.remove }: { n: number; onMove: (r: DOMRect) => void; onRemove: () => void; removeLabel?: string }) {
  return (
    <>
      <button type="button" className="ln" aria-disabled={n === 0} onClick={n ? (e) => onMove(e.currentTarget.getBoundingClientRect()) : undefined} data-set-move>
        {SAVED_COPY.moveTo}
      </button>
      <button type="button" className="ln" aria-disabled={n === 0} onClick={n ? onRemove : undefined} data-set-remove>
        {removeLabel}
      </button>
    </>
  );
}
/** phone: the folder (Move to…) and Remove */
export function PhoneSetMoveButtons({ n, onMove, onRemove, removeLabel = SAVED_COPY.remove }: { n: number; onMove: () => void; onRemove: () => void; removeLabel?: string }) {
  return (
    <>
      <button type="button" className="clr svd-ib" aria-disabled={n === 0} aria-label={SAVED_COPY.moveTo} onClick={n ? onMove : undefined} data-set-move>
        {Glyph.folder(18)}
      </button>
      <button type="button" className="clr" aria-disabled={n === 0} aria-label={removeLabel} onClick={n ? onRemove : undefined} data-set-remove>
        {SAVED_COPY.remove}
      </button>
    </>
  );
}
