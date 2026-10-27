"use client";

// The set bars' Saved verbs (slice SV1, 2026-10-19; BRIEF §2 §3): Trending's `Save to…`, the Saved tab's `Move to…` and
// `Remove` — the set bar's underlined text buttons on desktop (TrendingSelect SetBar's `extra`), 48 × 48 outline icon
// buttons in the phone's action bar (PhoneSelBar's `extra`). They spend nothing.
// DL1 (2026-10-27 — docs/HAIRLINE_2026-10.md §12): Download — the Feed's and the Trash's `Download {n}` (the black
// .tr-copyset look before their verb; the phone: a 48 × 48 icon beside it, "Download {n}"), Saved's third underlined
// `Download` (the phone: the icon). "Zipping…" and off while a download runs (src/components/feed/useDownloadSet.ts).

import { SAVED_COPY } from "@/lib/saved/model";
import { TRASH_COPY } from "@/lib/saved/trashModel";
import { Glyph } from "@/components/saved/SavePicker";

/** DL1: the download glyph — an arrow into a tray (drawn once, here) */
export const DownloadGlyph = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3v12" />
    <path d="M7 10l5 5 5-5" />
    <path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
  </svg>
);

/** DL1 desktop (the Feed, the Trash): `Download {n}` — the black set-bar verb's look */
export function SetDownloadButton({ n, busy, onClick }: { n: number; busy: boolean; onClick: () => void }) {
  const off = n === 0 || busy;
  return (
    <button type="button" className="tr-copyset" aria-disabled={off} title={TRASH_COPY.downloadTip} onClick={off ? undefined : onClick} data-set-download>
      <DownloadGlyph size={14} />
      {busy ? TRASH_COPY.zipping : TRASH_COPY.download(n)}
    </button>
  );
}
/** DL1 phone (the Feed, the Trash, Saved): the 48 × 48 icon beside the bar's primary; `label` = its words */
export function PhoneSetDownloadButton({ n, busy, label, onClick }: { n: number; busy: boolean; label: string; onClick: () => void }) {
  const off = n === 0 || busy;
  return (
    <button type="button" className="clr dl-ib" aria-disabled={off} aria-label={busy ? TRASH_COPY.zipping : label} onClick={off ? undefined : onClick} data-set-download>
      <DownloadGlyph size={18} />
    </button>
  );
}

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

/** desktop: the Saved tab's `Move to…` and `Remove` (+ DL1's `Download` when `onDownload` is given) */
export function SetMoveButtons({ n, onMove, onRemove, removeLabel = SAVED_COPY.remove, onDownload, busy = false }: {
  n: number;
  onMove: (r: DOMRect) => void;
  onRemove: () => void;
  removeLabel?: string;
  onDownload?: () => void;
  busy?: boolean;
}) {
  const dlOff = n === 0 || busy;
  return (
    <>
      <button type="button" className="ln" aria-disabled={n === 0} onClick={n ? (e) => onMove(e.currentTarget.getBoundingClientRect()) : undefined} data-set-move>
        {SAVED_COPY.moveTo}
      </button>
      <button type="button" className="ln" aria-disabled={n === 0} onClick={n ? onRemove : undefined} data-set-remove>
        {removeLabel}
      </button>
      {onDownload && (
        <button type="button" className="ln" aria-disabled={dlOff} title={TRASH_COPY.downloadTip} onClick={dlOff ? undefined : onDownload} data-set-download>
          {busy ? TRASH_COPY.zipping : SAVED_COPY.download}
        </button>
      )}
    </>
  );
}
/** phone: the folder (Move to…) and Remove (+ DL1's download icon when `onDownload` is given) */
export function PhoneSetMoveButtons({ n, onMove, onRemove, removeLabel = SAVED_COPY.remove, onDownload, busy = false }: {
  n: number;
  onMove: () => void;
  onRemove: () => void;
  removeLabel?: string;
  onDownload?: () => void;
  busy?: boolean;
}) {
  return (
    <>
      {onDownload && <PhoneSetDownloadButton n={n} busy={busy} label={SAVED_COPY.download} onClick={onDownload} />}
      <button type="button" className="clr svd-ib" aria-disabled={n === 0} aria-label={SAVED_COPY.moveTo} onClick={n ? onMove : undefined} data-set-move>
        {Glyph.folder(18)}
      </button>
      <button type="button" className="clr" aria-disabled={n === 0} aria-label={removeLabel} onClick={n ? onRemove : undefined} data-set-remove>
        {SAVED_COPY.remove}
      </button>
    </>
  );
}
