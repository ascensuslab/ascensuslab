"use client";

// Select mode's parts (slice H3, 2026-10-14 — design/handoff-trending-2026-10-14/CHANGES.md §2 "the set bar", §4 "Queued"
// + the toast, §7 "Select", §8 the phone; Trending.dc.html / P-Trending.dc.html verbatim values). The page owns the mode
// and the selection (TrendingPage); these draw it.
//   SetBar          the right end of header row 1 (no floating bar), gap 12: `{n} selected` (12.5/600, tabular — `3 selected
//                   · 1 hidden` when a filter hides some, plan call 1) or `Click reels to select them`; `Select all {n}` and
//                   `Clear` (12.5 --m-mute, underlined, offset 2; Clear at .4 with nothing selected); the black
//                   `Copy {n} reels… ≈ $x` (30 high, padding 0 10px 0 11px, radius 6, 12.5/600, the dashed-frame glyph 14,
//                   the estimate 11.5/500 at .65) — `Copy…` at .4, disabled, with nothing selected. It opens the Copy sheet
//                   and spends nothing. While the sheet is open the bar shows only `{n} selected`.
//   PhoneSelSummary the phone's summary line in the mode: `3 selected` / `Tap reels to select them` + `Select all 20` (600 ink)
//   PhoneSelBar     the phone's bottom action bar (80): `Clear` (outline 48) + the black `Copy 3 reels…  ≈ $2.29` (flex 1, 48,
//                   the glyph 16, the price 13/500 at .65); both at .35 with nothing selected. The tab bar hides (the page).
//   QueuedToast     after Queue: bottom-centre, 38 high, radius 8, the popup glass — `3 copies queued · follow them in
//                   History` + `Open History`; the phone above the tab bar (left / right 12, bottom 76, 48 high) —
//                   `3 copies queued` + `History`.
//   useSetPrice     the estimate: the copy-run route's dry run (H2's price path — usePrice + priceOf, the sheet's own
//                   maths: the last used workflow, the sheet's default character) folded over the set's seconds; until it
//                   answers, CHANGES §4's `seconds × $0.0612 + $0.01` per reel (14 s cap). Never `$0` (no amount → no words).
//   SV1 (2026-10-19): `extra` — the page's own set verbs beside Copy ids (Trending: `Save to…`; the Saved tab: `Move to…`
//                   and `Remove`), the same underlined text buttons (desktop) / outline 48 buttons (phone).

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { CopyGlyph } from "@/components/trending/copy/CopySheet";
import { CS_COPY, approx, priceOf } from "@/components/trending/copy/copyModel";
import { DEFAULT_CHOICE, lastUsed, usePrice, useWorkflowChoices } from "@/components/trending/copy/useCopyData";
import { TR_COPY, setCharacterOf, setEstimateFallback, setIdsText, type ReelRow, type SetBar as SetBarModel } from "@/components/trending/trendingModel";

/** Copy ids (R1 addendum, 2026-10-15): the set's ids to the clipboard, one a line; the label reads "Copied" for 1.4 s
 *  (the lightbox's Copy id pattern) */
function useCopyIds(text: string): [boolean, () => void] {
  const [copied, setCopied] = useState(false);
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (t.current) clearTimeout(t.current);
  }, []);
  const copy = () => {
    if (!text) return;
    try {
      void navigator.clipboard?.writeText(text).catch(() => undefined);
    } catch {
      // an insecure origin has no clipboard
    }
    setCopied(true);
    if (t.current) clearTimeout(t.current);
    t.current = setTimeout(() => setCopied(false), 1400);
  };
  return [copied, copy];
}

const TICK = "M5 12.5l4.5 4.5L19 7.5";

/** the set's `≈ $x` (null = nothing to price). `hint` = the page's Character filter; `charIds` = our characters in order. */
export function useSetPrice(rows: readonly ReelRow[], hint: string | null, charIds: readonly string[]): string | null {
  const choices = useWorkflowChoices();
  const last = lastUsed.workflow();
  const choice = choices.find((c) => c.key === (last ?? DEFAULT_CHOICE.key)) ?? choices[0] ?? DEFAULT_CHOICE;
  const charId = rows.length ? setCharacterOf(rows, hint, lastUsed.character(), charIds) : null;
  const { dry } = usePrice(choice.ref, choice.presetId, charId);
  if (!rows.length) return null;
  const seconds = rows.map((r) => r.item.media[0]?.duration_seconds ?? 0);
  return dry ? priceOf(dry, seconds).totalText || null : approx(setEstimateFallback(seconds));
}

export function SetBar({ bar, sheetOpen, price, onSelectAll, onClear, onCopy, extra }: {
  bar: SetBarModel;
  sheetOpen: boolean;
  price: string | null;
  onSelectAll: () => void;
  onClear: () => void;
  onCopy: () => void;
  /** SV1: the page's own set verbs (Save to… · Move to… · Remove), before Copy ids */
  extra?: ReactNode;
}) {
  const n = bar.rows.length;
  const ids = setIdsText(bar.rows);
  const [copied, copyIds] = useCopyIds(ids);
  return (
    <div className="tr-setbar" data-setbar>
      <span className="n" data-sel-line>
        {n ? TR_COPY.selected(n, bar.hidden) : TR_COPY.selectNone}
      </span>
      {!sheetOpen && (
        <>
          <button type="button" className="ln" aria-disabled={bar.allN === 0} onClick={bar.allN ? onSelectAll : undefined} data-select-all>
            {TR_COPY.selectAll(bar.allN)}
          </button>
          <button type="button" className="ln" aria-disabled={n === 0} onClick={n ? onClear : undefined} data-clear>
            {TR_COPY.clear}
          </button>
          {extra}
          <button type="button" className="ln" aria-disabled={n === 0} title={TR_COPY.copyIdsTip} onClick={n ? copyIds : undefined} data-copy-ids={ids || undefined}>
            {copied ? TR_COPY.copied : TR_COPY.copyIds}
          </button>
          <button type="button" className="tr-copyset" aria-disabled={n === 0} onClick={n ? onCopy : undefined} data-copy-set>
            <CopyGlyph size={14} />
            {TR_COPY.copySet(n)}
            {n > 0 && price && <span className="p">{price}</span>}
          </button>
        </>
      )}
    </div>
  );
}

export function PhoneSelSummary({ bar, onSelectAll }: { bar: SetBarModel; onSelectAll: () => void }) {
  const n = bar.rows.length;
  return (
    <div className="tr-count sel" data-sel-summary>
      <span className="l" data-sel-line>
        {n ? TR_COPY.selected(n, bar.hidden) : TR_COPY.selectNonePhone}
      </span>
      <button type="button" className="all" aria-disabled={bar.allN === 0} onClick={bar.allN ? onSelectAll : undefined} data-select-all>
        {TR_COPY.selectAll(bar.allN)}
      </button>
    </div>
  );
}

export function PhoneSelBar({ n, ids = "", price, onClear, onCopy, extra, noIds = false }: {
  n: number;
  ids?: string;
  price: string | null;
  onClear: () => void;
  onCopy: () => void;
  /** SV1: the page's own set verbs (48 × 48 icon buttons), before Copy ids */
  extra?: ReactNode;
  /** SV1: the Saved tab's bar leaves Copy ids out (Move and Remove take its room at 390) */
  noIds?: boolean;
}) {
  const [copied, copyIds] = useCopyIds(ids);
  return (
    <div className="hl-abar tr-abar" role="toolbar" aria-label={TR_COPY.select} data-sel-bar>
      <span className="hl-glass up" aria-hidden="true" />
      <button type="button" className="clr" aria-disabled={n === 0} onClick={n ? onClear : undefined} data-clear>
        {TR_COPY.clear}
      </button>
      {extra}
      {!noIds && (
        <button type="button" className="clr" aria-disabled={n === 0} aria-label={TR_COPY.copyIdsTip} onClick={n ? copyIds : undefined} data-copy-ids={ids || undefined}>
          {copied ? TR_COPY.copied : TR_COPY.copyIds}
        </button>
      )}
      <button type="button" className="pri" aria-disabled={n === 0} onClick={n ? onCopy : undefined} data-copy-set>
        <CopyGlyph size={16} />
        <span className="t">{TR_COPY.copySet(n)}</span>
        {n > 0 && price && <span className="p">{price}</span>}
      </button>
    </div>
  );
}

/** `run` = the batch (the History row the copies sit under) */
export function QueuedToast({ n, run, phone }: { n: number; run: string | null; phone: boolean }) {
  const head = CS_COPY.toastPhone(n);
  const href = run ? `/history?run=${encodeURIComponent(run)}` : "/history";
  return (
    <div className={`tr-toast${phone ? " ph" : ""}`} role="status" data-toast>
      <svg width={phone ? 13 : 12} height={phone ? 13 : 12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={TICK} />
      </svg>
      {phone ? (
        <span className="t">{head}</span>
      ) : (
        <span className="t">
          <b>{head}</b>
          {CS_COPY.toast(n).slice(head.length)}
        </span>
      )}
      <Link className="go" href={href}>
        {phone ? CS_COPY.toastPhoneOpen : CS_COPY.toastOpen}
      </Link>
    </div>
  );
}
