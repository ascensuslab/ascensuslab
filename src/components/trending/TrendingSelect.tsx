"use client";

// Select mode's parts (slice H3, 2026-10-14 — design/handoff-trending-2026-10-14/CHANGES.md §2 "the set bar", §4 "Queued"
// + the toast, §7 "Select", §8 the phone; Trending.dc.html / P-Trending.dc.html verbatim values). The page owns the mode
// and the selection (TrendingPage); these draw it.
// SR3 (2026-10-31): SetBar, PhoneSelBar, QueuedToast, useSetPrice and AR3's Recreate buttons below are GONE — every set bar
// (the Trending tab, a profile's library, Saved) is ActionSetBar / PhoneActionBar and a set goes through the Studio panel;
// the notes on them are kept for the record.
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
//   SR3 (Studio round 11, 2026-10-31 — CHANGES §4.1, RULE-actions.md; BRIEF decision 7): Trending's tab and Saved draw
//                   ActionSetBar — the selection pill (select all · `7 selected` · ×), the tools pill (30 × 26 icon
//                   buttons, 16 px, stroke 1.8, a tooltip in full words with the count: Trending's ToolsTrending — Save to a
//                   collection · Download 7 originals · Copy 7 ids; Saved's ToolsSaved — Move to a collection · Download 7
//                   originals · Copy 7 ids · Remove 7 from this collection), `Do in the Studio` (the only black button, the
//                   Studio glyph, no price — it opens the panel: trending/panel/StudioPanel) and `Done` (quiet). The phone:
//                   PhoneActionBar — the tools as 44 × 48 icon buttons + the black Do in the Studio (Clear = Done since
//                   SP1, so the summary line's Done is the way out). The price is gone from these bars: nothing is paid
//                   until the Studio. SR3 follow-up (Fable, 2026-10-31): a profile's library takes the same bar (+ the
//                   Recreate icon — Qwen 2.1 for its posts, RecreateSheet as before) and the Trending tab picks posts too.

import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { TR_COPY, type SetBar as SetBarModel } from "@/components/trending/trendingModel";
import { PANEL_COPY, selLineOf } from "@/components/trending/panel/panelModel";
import { toast } from "@/components/ui/feedback";
import { downloadUrl } from "@/lib/download";
import { TRASH_COPY } from "@/lib/saved/trashModel";
import type { TrendingCopiedItemFile } from "@/lib/trending/types";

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

/** SO1: a set's other part (the Saved tab's outputs beside its reels) — counted in `{n} selected` / `Select all {n}` */
export type SetMore = { n: number; hidden: number; allN: number };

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

// ── SR3: the set bar per the rule (CHANGES §4.1, RULE-actions.md) ──────────────────────────────────────────────────────
/** one icon set (Trending-Studio.dc.html / Rule-Actions.dc.html): 24-unit paths, stroke 1.8, round caps and joins */
const RULE_ICONS = {
  /** select all: two frames and a tick */
  selectAll: "M8 8h12v12H8z M4 16V4h12 M11 14l2 2 4-4",
  clear: "M6 6l12 12 M18 6L6 18",
  /** folder-plus (Save to a collection) */
  save: "M3.5 7.5a2 2 0 0 1 2-2h3.8l2 2h7.2a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z M12 10.5v5 M9.5 13h5",
  /** (SR3) the same folder with an arrow in (Move to a collection — not drawn) */
  move: "M3.5 7.5a2 2 0 0 1 2-2h3.8l2 2h7.2a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z M8.5 13h6.5 M12.5 10.5L15 13l-2.5 2.5",
  download: "M12 4v11 M7 10l5 5 5-5 M5 20h14",
  copy: "M9 9h11v11H9z M5 15H4V4h11v1",
  /** the trash (Rule-Actions.dc.html's third icon button — Saved's Remove) */
  remove: "M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13",
  tick: "M5 12.5l4.5 4.5L19 7.5",
  /** AR3's Recreate glyph (a frame, a horizon) — Qwen 2.1 for a library's posts */
  recreate: "M4 5h16v14H4z M4 16l4.5-4.5 4 4 2.5-2.5L20 18",
} as const;
export type RuleIcon = keyof typeof RULE_ICONS;

function RuleGlyph({ name, size = 16, sw = 1.8 }: { name: RuleIcon; size?: number; sw?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={RULE_ICONS[name]} />
    </svg>
  );
}

/** the Studio glyph (a frame with a play mark — `Do in the Studio`) */
export function StudioGlyph({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.5 5h17v14h-17z" />
      <path d="M10 9.5v5l4.2-2.5z" fill="currentColor" />
    </svg>
  );
}

/** an icon button of the tools pill (30 × 26, 16 px — `phone`: the action bar's 44 × 48 outline, 18 px): the tooltip and
 *  the aria-label are the same full words */
export function ToolButton({ icon, label, onClick, disabled = false, busy = false, phone = false, data }: {
  icon: RuleIcon;
  label: string;
  onClick: (e: MouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
  /** a download running: off, aria-busy */
  busy?: boolean;
  phone?: boolean;
  /** the verb's data attribute (data-set-save …) */
  data: string;
}) {
  const off = disabled || busy;
  return (
    <button type="button" className={phone ? "sec" : "ib"} aria-label={label} title={label} aria-disabled={off} aria-busy={busy || undefined} onClick={off ? undefined : onClick} {...{ [data]: true }}>
      <RuleGlyph name={icon} size={phone ? 18 : 16} />
    </button>
  );
}

/** Copy n ids as an icon button: the set's ids to the clipboard (the tick and "Copied" for 1.4 s) */
export function CopyIdsTool({ ids, n, phone = false }: { ids: string; n: number; phone?: boolean }) {
  const [copied, copyIds] = useCopyIds(ids);
  return <ToolButton icon={copied ? "tick" : "copy"} label={copied ? TR_COPY.copied : PANEL_COPY.copyIds(n)} disabled={n === 0} phone={phone} onClick={copyIds} data="data-copy-ids" />;
}

/** Trending's tools: Save to a collection · Download n originals · Copy n ids (+ a profile's library: Recreate n posts with
 *  Qwen — AR3's RecreateSheet; on the phone it takes Copy ids' room) */
export function ToolsTrending({ n, ids, onSave, onDownload, busy, recreate, phone = false }: {
  n: number;
  ids: string;
  /** desktop: the picker under the button (its rect); the phone: the picker as a sheet (null) */
  onSave: (anchor: DOMRect | null) => void;
  onDownload: () => void;
  busy: boolean;
  /** a library's posts (`posts` = how many the set holds) */
  recreate?: { posts: number; onClick: () => void };
  phone?: boolean;
}) {
  return (
    <>
      <ToolButton icon="save" label={PANEL_COPY.saveTo} disabled={n === 0} phone={phone} onClick={(e) => onSave(phone ? null : e.currentTarget.getBoundingClientRect())} data="data-set-save" />
      <ToolButton icon="download" label={PANEL_COPY.download(n)} disabled={n === 0} busy={busy} phone={phone} onClick={onDownload} data="data-set-download" />
      {!(phone && recreate) && <CopyIdsTool ids={ids} n={n} phone={phone} />}
      {recreate && <ToolButton icon="recreate" label={PANEL_COPY.recreate(recreate.posts)} disabled={recreate.posts === 0} phone={phone} onClick={recreate.onClick} data="data-recreate-set" />}
    </>
  );
}

/** Saved's tools: Move to a collection · Download n originals · Copy n ids · Remove n from this collection (All saved:
 *  from Saved). `n` = the whole set (the reels and the outputs); `idsN` = what Copy ids takes (the entries' ids). The
 *  phone leaves Copy ids out (SV1: Move and Remove take its room at 390). */
export function ToolsSaved({ n, ids, idsN, onMove, onDownload, busy, onRemove, removeLabel, phone = false }: {
  n: number;
  ids: string;
  idsN: number;
  onMove: (anchor: DOMRect | null) => void;
  onDownload: () => void;
  busy: boolean;
  onRemove: () => void;
  removeLabel: string;
  phone?: boolean;
}) {
  return (
    <>
      <ToolButton icon="move" label={PANEL_COPY.moveTo} disabled={n === 0} phone={phone} onClick={(e) => onMove(phone ? null : e.currentTarget.getBoundingClientRect())} data="data-set-move" />
      <ToolButton icon="download" label={PANEL_COPY.download(n)} disabled={n === 0} busy={busy} phone={phone} onClick={onDownload} data="data-set-download" />
      {!phone && <CopyIdsTool ids={ids} n={idsN} />}
      <ToolButton icon="remove" label={removeLabel} disabled={n === 0} phone={phone} onClick={onRemove} data="data-set-remove" />
    </>
  );
}

/** the set bar (desktop): the selection pill · the tools pill · `Do in the Studio` · `Done` (gap 8, the right end of
 *  header row 1). `title` = the count in words ("7 reels" / "5 reels and 2 posts"); `canDo` = the set holds something the
 *  Studio takes (else Do in the Studio is off, at .4). */
export function ActionSetBar({ n, hidden, allN, title, onSelectAll, onClear, tools, canDo, onDo, onDone }: {
  n: number;
  hidden: number;
  /** `Select all {n}` */
  allN: number;
  title: string;
  onSelectAll: () => void;
  onClear: () => void;
  tools: ReactNode;
  canDo: boolean;
  onDo: () => void;
  onDone: () => void;
}) {
  const all = TR_COPY.selectAll(allN);
  return (
    <div className="tr-acts" data-setbar>
      <div className="tr-pill" role="group" aria-label={PANEL_COPY.selection} data-sel-pill>
        <button type="button" className="ib sq" aria-label={all} title={all} aria-disabled={allN === 0} onClick={allN ? onSelectAll : undefined} data-select-all>
          <RuleGlyph name="selectAll" size={15} />
        </button>
        <span className="n" title={title || undefined} data-sel-line>
          {selLineOf(n, hidden)}
        </span>
        <button type="button" className="ib sq x" aria-label={PANEL_COPY.clear} title={PANEL_COPY.clear} onClick={onClear} data-clear>
          <RuleGlyph name="clear" size={13} sw={2} />
        </button>
      </div>
      <div className="tr-pill" role="group" aria-label={PANEL_COPY.tools} data-tools>
        {tools}
      </div>
      <button type="button" className="tr-do" aria-disabled={!canDo} title={PANEL_COPY.doTip} onClick={canDo ? onDo : undefined} data-do-studio>
        <StudioGlyph size={14} />
        {PANEL_COPY.doInStudio}
      </button>
      <button type="button" className="tr-quiet" title={PANEL_COPY.doneTip} onClick={onDone} data-select-done>
        {TR_COPY.selectDone}
      </button>
    </div>
  );
}

/** the phone's action bar per the rule: the tools (44 × 48 icon buttons) + the black `Do in the Studio` (flex 1, 48) */
export function PhoneActionBar({ tools, canDo, onDo }: { tools: ReactNode; canDo: boolean; onDo: () => void }) {
  return (
    <div className="hl-abar tr-abar" role="toolbar" aria-label={TR_COPY.select} data-sel-bar>
      <span className="hl-glass up" aria-hidden="true" />
      {tools}
      <button type="button" className="pri do" aria-disabled={!canDo} title={PANEL_COPY.doTip} onClick={canDo ? onDo : undefined} data-do-studio>
        <StudioGlyph size={16} />
        <span className="t">{PANEL_COPY.doInStudio}</span>
      </button>
    </div>
  );
}

// ── SR3: Trending's `Download n originals` ──────────────────────────────────────────────────────────────────────────
/** the copy route's file → a name for the zip ("lena.moves.mp4"; a post's "lena.moves-2.jpg") */
const fileNameOf = (f: TrendingCopiedItemFile): string => {
  const ext = /\.([a-z0-9]{2,4})$/i.exec(f.url.split("?")[0] ?? "")?.[1] ?? (f.kind === "video" ? "mp4" : "jpg");
  return `${f.name || "trending"}.${ext.toLowerCase()}`;
};
/** a set's item for the download: a reel (its video) or a post (every file — `files` = how many) */
export type DownloadItem = { id: string; post: boolean; files: number };
/** the copy route's calls: ≤ 8 items and ≤ 60 files each (the route's caps are 50 / 60) */
export function downloadChunksOf(items: readonly DownloadItem[]): DownloadItem[][] {
  const out: DownloadItem[][] = [];
  let cur: DownloadItem[] = [];
  let files = 0;
  for (const it of items) {
    const f = it.post ? Math.max(1, it.files) : 1;
    if (cur.length && (cur.length >= 8 || files + f > 60)) {
      out.push(cur);
      cur = [];
      files = 0;
    }
    cur.push(it);
    files += f;
  }
  if (cur.length) out.push(cur);
  return out;
}
/** The set's originals: our copy of each (POST /api/trending/copy { items } — a reel's video, a post's every file; ≤ 8
 *  items / 60 files a call; free, reused when already there, byte for byte), then ONE file directly (the lightbox's
 *  Download original) or a zip made in the browser (zip.ts zipFiles — the highlights' "Download all"; in memory, ~1.2 GB
 *  at most). Saved's set downloads through DL1's server zip (useDownloadSet("saved")); a Trending reel is not saved, so
 *  that route refuses it. Select mode stays on. */
export function useTrendingDownload(): { download: (items: readonly DownloadItem[]) => Promise<void>; busy: boolean } {
  const [busy, setBusy] = useState(false);
  const live = useRef(false);
  const download = useCallback(async (items: readonly DownloadItem[]) => {
    if (!items.length || live.current) return;
    live.current = true;
    setBusy(true);
    try {
      const files: TrendingCopiedItemFile[] = [];
      for (const part of downloadChunksOf(items)) {
        const res = await fetch("/api/trending/copy", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: part.map((it) => ({ id: it.id, media: it.post ? "all" : [0] })) }) });
        const d = (await res.json().catch(() => null)) as { files?: TrendingCopiedItemFile[]; error?: unknown } | null;
        if (!res.ok || !Array.isArray(d?.files)) throw new Error(typeof d?.error === "string" ? d.error : `the copy failed (HTTP ${res.status})`);
        files.push(...d.files);
      }
      if (files.length === 1) await downloadUrl(files[0]!.url);
      else if (files.length > 1) {
        const { zipFiles } = await import("@/lib/zip");
        const { skipped } = await zipFiles(files.map((f) => ({ url: f.url, name: fileNameOf(f) })), "trending-originals");
        if (skipped) toast({ title: `${skipped} of ${files.length} files couldn't be fetched`, detail: "skipped — the rest are in the zip" });
      }
    } catch (e) {
      toast({ kind: "err", title: TRASH_COPY.notDownloaded, detail: e instanceof Error ? e.message : String(e) });
    } finally {
      live.current = false;
      setBusy(false);
    }
  }, []);
  return { download, busy };
}
