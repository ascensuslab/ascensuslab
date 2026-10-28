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
//   AR5 (2026-10-24): the frames — SetBarFrame (`{n} selected` · Select all · Clear + the page's verbs),
//                   PhoneSelSummaryFrame, PhoneSelBarFrame (Clear + the page's verbs) — the same markup Trending's bars draw,
//                   for a page whose set is not reels: the Feed (`Move {n} to Trash`) and Saved › Trash (`Restore {n}`).
//   VT2 (2026-10-25 — Daniel's change A: no Select button anywhere; the hover box and the hold enter the mode): the frames
//                   gain Done — SetBarFrame's `onDone` (the set bar's right end, Trending's Select look with the word;
//                   hidden with the rest while a sheet is open) and PhoneSelSummaryFrame's `onDone` (the summary line's
//                   right end, 13/600 ink — the Select all look).
//   AR3 (2026-10-24): a profile's library takes reels AND posts — `Recreate {n} with Qwen…` (recreateModel.recreateVerbOf):
//                   SetBar's `recreate` (the Posts tab: the black primary, Copy … reels drops to an underlined text verb;
//                   the Reels tab: an underlined text verb before the black Copy) and `copyN` (Copy counts the reels
//                   only); PhoneSelBar's `all` (Clear counts the whole set) and `primary` (the Posts tab's black Recreate
//                   in place of Copy). Without them every bar draws as before.

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { CopyGlyph } from "@/components/trending/copy/CopySheet";
import { CS_COPY, approx, priceOf } from "@/components/trending/copy/copyModel";
import { DEFAULT_CHOICE, lastUsed, usePrice, useWorkflowChoices } from "@/components/trending/copy/useCopyData";
import { TR_COPY, setCharacterOf, setEstimateFallback, setIdsText, type ReelRow, type SetBar as SetBarModel } from "@/components/trending/trendingModel";
import type { RecreateVerb } from "@/components/trending/recreateModel";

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

/** AR5: the set bar's frame — `{n} selected` (`· {h} hidden`) or the hint, then `Select all {n}`, `Clear` and the page's
 *  own verbs (`children`); while a sheet is open, the line alone. Trending's SetBar draws through it. */
export function SetBarFrame({ n, hidden, allN, none = TR_COPY.selectNone, sheetOpen = false, onSelectAll, onClear, onDone, children }: {
  /** how many are selected */
  n: number;
  hidden: number;
  /** `Select all {n}` */
  allN: number;
  /** the line with nothing selected */
  none?: string;
  sheetOpen?: boolean;
  onSelectAll: () => void;
  onClear: () => void;
  /** VT2: Done (leave the mode) at the bar's right end; absent = none (the Feed draws its own at the row's end) */
  onDone?: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="tr-setbar" data-setbar>
      <span className="n" data-sel-line>
        {n ? TR_COPY.selected(n, hidden) : none}
      </span>
      {!sheetOpen && (
        <>
          <button type="button" className="ln" aria-disabled={allN === 0} onClick={allN ? onSelectAll : undefined} data-select-all>
            {TR_COPY.selectAll(allN)}
          </button>
          <button type="button" className="ln" aria-disabled={n === 0} onClick={n ? onClear : undefined} data-clear>
            {TR_COPY.clear}
          </button>
          {children}
          {onDone && (
            <button type="button" className="tr-select tr-done" title={TR_COPY.leaveSelectTip} onClick={onDone} data-select-done>
              {TR_COPY.selectDone}
            </button>
          )}
        </>
      )}
    </div>
  );
}

/** AR3: the picture glyph of Recreate (a frame, a horizon) */
export function RecreateGlyph({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      <path d="M4 5h16v14H4z" />
      <path d="M4 16l4.5-4.5 4 4 2.5-2.5L20 18" />
    </svg>
  );
}

/** AR3: `Recreate {n} with Qwen…` — black (`primary`: a library's Posts tab) or the underlined text verb */
export function RecreateVerbButton({ v, primary, onClick }: { v: RecreateVerb; primary: boolean; onClick: () => void }) {
  if (!primary) {
    return (
      <button type="button" className="ln" aria-disabled={v.disabled} title={v.tip} onClick={v.disabled ? undefined : onClick} data-recreate-set>
        {v.sub ? `${v.label} · ${v.sub}` : v.label}
      </button>
    );
  }
  return (
    <button type="button" className="tr-copyset" aria-disabled={v.disabled} title={v.tip} onClick={v.disabled ? undefined : onClick} data-recreate-set>
      <RecreateGlyph size={14} />
      {v.label}
      {v.sub && <span className="p">{v.sub}</span>}
    </button>
  );
}

/** SO1: a set's other part (the Saved tab's outputs beside its reels) — counted in `{n} selected` / `Select all {n}` /
 *  Clear, never in Copy */
export type SetMore = { n: number; hidden: number; allN: number };

export function SetBar({ bar, sheetOpen, price, onSelectAll, onClear, onCopy, extra, copyN, recreate, onDone, more }: {
  bar: SetBarModel;
  sheetOpen: boolean;
  price: string | null;
  onSelectAll: () => void;
  onClear: () => void;
  onCopy: () => void;
  /** SV1: the page's own set verbs (Save to… · Move to… · Remove), before Copy ids */
  extra?: ReactNode;
  /** AR3: how many of the set Copy takes (its reels — a library's set holds posts too); default: the whole set */
  copyN?: number;
  /** AR3: a library's Recreate verb; `primary` = it is the black one (the Posts tab) and Copy drops to a text verb */
  recreate?: { v: RecreateVerb; primary: boolean; onClick: () => void };
  /** VT2: Done at the bar's right end */
  onDone?: () => void;
  /** SO1: the set's outputs (the Saved tab) — in the line and Select all, not in Copy */
  more?: SetMore;
}) {
  const n = bar.rows.length;
  const cn = copyN ?? n;
  const ids = setIdsText(bar.rows);
  const [copied, copyIds] = useCopyIds(ids);
  return (
    <SetBarFrame n={n + (more?.n ?? 0)} hidden={bar.hidden + (more?.hidden ?? 0)} allN={bar.allN + (more?.allN ?? 0)} sheetOpen={sheetOpen} onSelectAll={onSelectAll} onClear={onClear} onDone={onDone}>
      {extra}
      <button type="button" className="ln" aria-disabled={n === 0} title={TR_COPY.copyIdsTip} onClick={n ? copyIds : undefined} data-copy-ids={ids || undefined}>
        {copied ? TR_COPY.copied : TR_COPY.copyIds}
      </button>
      {recreate && !recreate.primary && <RecreateVerbButton v={recreate.v} primary={false} onClick={recreate.onClick} />}
      {recreate?.primary ? (
        <>
          <button type="button" className="ln" aria-disabled={cn === 0} onClick={cn ? onCopy : undefined} data-copy-set>
            {TR_COPY.copySet(cn)}
          </button>
          <RecreateVerbButton v={recreate.v} primary onClick={recreate.onClick} />
        </>
      ) : (
        <button type="button" className="tr-copyset" aria-disabled={cn === 0} onClick={cn ? onCopy : undefined} data-copy-set>
          <CopyGlyph size={14} />
          {TR_COPY.copySet(cn)}
          {cn > 0 && price && <span className="p">{price}</span>}
        </button>
      )}
    </SetBarFrame>
  );
}

/** AR5: the phone's summary line in the mode, for any set (`n` selected, `hidden` of them hidden) */
export function PhoneSelSummaryFrame({ n, hidden, allN, none = TR_COPY.selectNonePhone, onSelectAll, onDone }: { n: number; hidden: number; allN: number; none?: string; onSelectAll: () => void; onDone?: () => void }) {
  return (
    <div className="tr-count sel" data-sel-summary>
      <span className="l" data-sel-line>
        {n ? TR_COPY.selected(n, hidden) : none}
      </span>
      <button type="button" className="all" aria-disabled={allN === 0} onClick={allN ? onSelectAll : undefined} data-select-all>
        {TR_COPY.selectAll(allN)}
      </button>
      {onDone && (
        <button type="button" className="all done" onClick={onDone} data-select-done>
          {TR_COPY.selectDone}
        </button>
      )}
    </div>
  );
}

export function PhoneSelSummary({ bar, onSelectAll, onDone, more }: { bar: SetBarModel; onSelectAll: () => void; onDone?: () => void; more?: SetMore }) {
  return <PhoneSelSummaryFrame n={bar.rows.length + (more?.n ?? 0)} hidden={bar.hidden + (more?.hidden ?? 0)} allN={bar.allN + (more?.allN ?? 0)} onSelectAll={onSelectAll} onDone={onDone} />;
}

/** AR5: the phone's bottom action bar for any set: `Clear` (outline 48) + the page's verbs (`children` — its black primary) */
export function PhoneSelBarFrame({ n, onClear, children }: { n: number; onClear: () => void; children?: ReactNode }) {
  return (
    <div className="hl-abar tr-abar" role="toolbar" aria-label={TR_COPY.select} data-sel-bar>
      <span className="hl-glass up" aria-hidden="true" />
      <button type="button" className="clr" aria-disabled={n === 0} onClick={n ? onClear : undefined} data-clear>
        {TR_COPY.clear}
      </button>
      {children}
    </div>
  );
}

export function PhoneSelBar({ n, ids = "", price, onClear, onCopy, extra, noIds = false, all, primary }: {
  n: number;
  ids?: string;
  price: string | null;
  onClear: () => void;
  onCopy: () => void;
  /** SV1: the page's own set verbs (48 × 48 icon buttons), before Copy ids */
  extra?: ReactNode;
  /** SV1: the Saved tab's bar leaves Copy ids out (Move and Remove take its room at 390) */
  noIds?: boolean;
  /** AR3: the whole set's size (Clear, Copy ids) when `n` counts only what Copy takes; default `n` */
  all?: number;
  /** AR3: the black button in place of Copy (a library's Posts tab: PhoneRecreateButton) */
  primary?: ReactNode;
}) {
  const [copied, copyIds] = useCopyIds(ids);
  const a = all ?? n;
  return (
    <PhoneSelBarFrame n={a} onClear={onClear}>
      {extra}
      {!noIds && (
        <button type="button" className="clr" aria-disabled={a === 0} aria-label={TR_COPY.copyIdsTip} onClick={a ? copyIds : undefined} data-copy-ids={ids || undefined}>
          {copied ? TR_COPY.copied : TR_COPY.copyIds}
        </button>
      )}
      {primary ?? (
        <button type="button" className="pri" aria-disabled={n === 0} onClick={n ? onCopy : undefined} data-copy-set>
          <CopyGlyph size={16} />
          <span className="t">{TR_COPY.copySet(n)}</span>
          {n > 0 && price && <span className="p">{price}</span>}
        </button>
      )}
    </PhoneSelBarFrame>
  );
}

/** AR3: the phone's black `Recreate {n} with Qwen…` (+ the skipped reels / the price) */
export function PhoneRecreateButton({ v, onClick }: { v: RecreateVerb; onClick: () => void }) {
  return (
    <button type="button" className={`pri${v.sub ? " two" : ""}`} aria-disabled={v.disabled} title={v.tip} onClick={v.disabled ? undefined : onClick} data-recreate-set>
      <RecreateGlyph size={16} />
      <span className="t">{v.label}</span>
      {v.sub && <span className="p">{v.sub}</span>}
    </button>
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
