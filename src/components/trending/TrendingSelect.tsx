"use client";

// Select mode's parts. The page owns the mode and the selection (TrendingPage); these draw it.
//   the frames      SetBarFrame (`{n} selected` · Select all · Clear + the page's verbs), PhoneSelSummaryFrame,
//                   PhoneSelBarFrame (Clear + the page's verbs) — for a page whose set is not reels: the Feed
//                   (`Move {n} to Trash`) and Saved › Trash (`Restore {n}`). `onDone` = Done at the bar's / the summary
//                   line's right end (there is no Select button: the hover box and the hold enter the mode).
//   ActionSetBar    the set bar on Trending, a profile's library and Saved: the selection pill (select all ·
//                   `7 selected` · ×), the tools pill (30 × 26 icon buttons, a tooltip in full words with the count:
//                   ToolsTrending — Save to a collection · Download 7 originals · Copy 7 ids (+ a library's Recreate,
//                   Qwen 2.1 for its posts); ToolsSaved — Move to a collection · Download 7 originals · Copy 7 ids ·
//                   the words Remove from Saved / Remove from folder, RS1), `Do in the Studio` (the only black button, no price — it opens the
//                   panel: trending/panel/StudioPanel) and `Done` (quiet). Nothing is paid until the Studio.
//   PhoneActionBar  the phone: the tools as 44 × 48 icon buttons + the black Do in the Studio (the summary line's Done
//                   is the way out).

import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { TR_COPY, type SetBar as SetBarModel } from "@/components/trending/trendingModel";
import { PANEL_COPY, selLineOf } from "@/components/trending/panel/panelModel";
import { downloadUrl } from "@/lib/download";
import { dlTitleOf } from "@/lib/downloads/model";
import { startDownload } from "@/lib/downloads/store";
import type { TrendingCopiedItemFile } from "@/lib/trending/types";
import { CMP_COPY, I_COMPARE } from "@/components/lightbox/compareModel";
import { tipAttrs } from "@/components/ui/HoverTips";
import { TOOL_HINTS } from "@/lib/toolHints";
import { NOTE_COPY } from "@/lib/saved/note";

/** the tools pill's Compare (CP1): the set side by side in the Lightbox (CompareLightbox.tsx); `n` = what it shows, off below 2 */
export type CompareTool = { n: number; onClick: () => void };
function CompareToolButton({ c, phone }: { c: CompareTool; phone: boolean }) {
  return <ToolButton icon="compare" label={c.n < 2 ? CMP_COPY.buttonTipFew : `${CMP_COPY.button} ${c.n}`} say={c.n < 2 ? TOOL_HINTS.compareFew : TOOL_HINTS.compare} disabled={c.n < 2} phone={phone} onClick={c.onClick} data="data-set-compare" />;
}

/** Copy ids: the set's ids to the clipboard, one a line; the label reads "Copied" for 1.4 s (the lightbox's Copy id
*  pattern) */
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

/** the set bar's frame — `{n} selected` (`· {h} hidden`) or the hint, then `Select all {n}`, `Clear` and the page's
*  own verbs (`children`); while a sheet is open, the line alone. */
export function SetBarFrame({ n, hidden, allN, none = TR_COPY.selectNone, sheetOpen = false, onSelectAll, onClear, clearAs, onDone, children }: {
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
  /** SR2: the Clear button's own words and hover line (the Studio: "Unselect"); absent = Clear as everywhere */
  clearAs?: { label: string; say: string };
  /** Done (leave the mode) at the bar's right end; absent = none (the Feed draws its own at the row's end) */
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
          <button type="button" className="ln" aria-disabled={allN === 0} onClick={allN ? onSelectAll : undefined} data-select-all {...tipAttrs({ name: TR_COPY.selectAll(allN), say: TOOL_HINTS.selectAll })}>
            <RuleGlyph name="selectAll" size={14} />
            {TR_COPY.selectAll(allN)}
          </button>
          <button type="button" className="ln" aria-disabled={n === 0} onClick={n ? onClear : undefined} data-clear {...tipAttrs(clearAs ? { name: clearAs.label, say: clearAs.say } : { name: PANEL_COPY.clear, say: TOOL_HINTS.clear })}>
            <RuleGlyph name="clear" size={12} sw={2} />
            {clearAs?.label ?? TR_COPY.clear}
          </button>
          {children}
          {onDone && (
            <button type="button" className="tr-select tr-done" title={TR_COPY.leaveSelectTip} onClick={onDone} data-select-done {...tipAttrs({ name: TR_COPY.selectDone, say: TOOL_HINTS.done })}>
              {TR_COPY.selectDone}
            </button>
          )}
        </>
      )}
    </div>
  );
}

/** a set's other part (the Saved tab's outputs beside its reels) — counted in `{n} selected` / `Select all {n}` */
export type SetMore = { n: number; hidden: number; allN: number };

/** the phone's summary line in the mode, for any set (`n` selected, `hidden` of them hidden) */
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

/** the phone's bottom action bar for any set: `Clear` (outline 48) + the page's verbs (`children` — its black primary) */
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

// ── the set bar ──
/** one icon set: 24-unit paths, stroke 1.8, round caps and joins */
const RULE_ICONS = {
  /** select all: two frames and a tick */
  selectAll: "M8 8h12v12H8z M4 16V4h12 M11 14l2 2 4-4",
  clear: "M6 6l12 12 M18 6L6 18",
  /** folder-plus (Save to a collection) */
  save: "M3.5 7.5a2 2 0 0 1 2-2h3.8l2 2h7.2a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z M12 10.5v5 M9.5 13h5",
  /** the same folder with an arrow in (Move to a collection — not drawn) */
  move: "M3.5 7.5a2 2 0 0 1 2-2h3.8l2 2h7.2a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z M8.5 13h6.5 M12.5 10.5L15 13l-2.5 2.5",
  download: "M12 4v11 M7 10l5 5 5-5 M5 20h14",
  copy: "M9 9h11v11H9z M5 15H4V4h11v1",
  /** SN1: a sheet with lines (Saved's note, its outfit) */
  note: "M5 5h14v10.5L14.5 20H5z M14.5 20v-4.5H19 M8.5 9.5h7 M8.5 13h4",
  /** RS1: the bookmark with a minus (Saved's Remove — only the save goes; never the trash, which deletes) */
  unsave: "M6.5 3.5h11v17l-5.5-4-5.5 4z M9.5 10h5",
  tick: "M5 12.5l4.5 4.5L19 7.5",
  /** the Recreate glyph (a frame, a horizon) — Qwen 2.1 for a library's posts */
  recreate: "M4 5h16v14H4z M4 16l4.5-4.5 4 4 2.5-2.5L20 18",
  /** four tiles (Compare — the set side by side in the Lightbox) */
  compare: I_COMPARE,
} as const;
export type RuleIcon = keyof typeof RULE_ICONS;

export function RuleGlyph({ name, size = 16, sw = 1.8 }: { name: RuleIcon; size?: number; sw?: number }) {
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
 *  the aria-label are the same full words; CT4: `say` = the hover explanation's sentence (ui/HoverTips, under the words); RS1: `text` = the words
 *  beside the icon (.tx — under 1320 px the desktop pill sheds them; the phone's bar gives it half of its second line) */
export function ToolButton({ icon, label, say = null, onClick, disabled = false, busy = false, phone = false, text = false, data }: {
  icon: RuleIcon;
  label: string;
  say?: string | null;
  onClick: (e: MouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
  /** a download running: off, aria-busy */
  busy?: boolean;
  phone?: boolean;
  text?: boolean;
  /** the verb's data attribute (data-set-save …) */
  data: string;
}) {
  const off = disabled || busy;
  return (
    <button type="button" className={`${phone ? "sec" : "ib"}${text ? " tx" : ""}`} aria-label={label} title={label} aria-disabled={off} aria-busy={busy || undefined} onClick={off ? undefined : onClick} {...{ [data]: true }} {...tipAttrs({ name: label, say })}>
      <RuleGlyph name={icon} size={phone ? 18 : 16} />
      {text && <span className="t">{label}</span>}
    </button>
  );
}

/** Copy n ids as an icon button: the set's ids to the clipboard (the tick and "Copied" for 1.4 s) */
export function CopyIdsTool({ ids, n, phone = false }: { ids: string; n: number; phone?: boolean }) {
  const [copied, copyIds] = useCopyIds(ids);
  return <ToolButton icon={copied ? "tick" : "copy"} label={copied ? TR_COPY.copied : PANEL_COPY.copyIds(n)} say={copied ? null : TOOL_HINTS.copyIds} disabled={n === 0} phone={phone} onClick={copyIds} data="data-copy-ids" />;
}

/** Trending's tools: Save to a collection · Download n originals · Copy n ids (+ a profile's library: Recreate n posts
*  with Qwen — RecreateSheet; on the phone it takes Copy ids' room) */
export function ToolsTrending({ n, ids, onSave, onNote, onDownload, busy, recreate, compare, phone = false }: {
  n: number;
  ids: string;
  /** desktop: the picker under the button (its rect); the phone: the picker as a sheet (null) */
  onSave: (anchor: DOMRect | null) => void;
  /** SN1, desktop: the same picker, opened on its note (its words beside the icon: it must be found). The phone's bar has
   *  no room left: its Save sheet shows the note */
  onNote?: (anchor: DOMRect) => void;
  onDownload: () => void;
  busy: boolean;
  /** a library's posts (`posts` = how many the set holds) */
  recreate?: { posts: number; onClick: () => void };
  compare?: CompareTool;
  phone?: boolean;
}) {
  return (
    <>
      <ToolButton icon="save" label={PANEL_COPY.saveTo} say={TOOL_HINTS.saveTo} disabled={n === 0} phone={phone} onClick={(e) => onSave(phone ? null : e.currentTarget.getBoundingClientRect())} data="data-set-save" />
      {onNote && !phone && <ToolButton icon="note" text label={NOTE_COPY.tool} say={NOTE_COPY.toolSaveTip} disabled={n === 0} onClick={(e) => onNote(e.currentTarget.getBoundingClientRect())} data="data-set-note" />}
      <ToolButton icon="download" label={PANEL_COPY.download(n)} say={TOOL_HINTS.download} disabled={n === 0} busy={busy} phone={phone} onClick={onDownload} data="data-set-download" />
      {compare && <CompareToolButton c={compare} phone={phone} />}
      {!(phone && recreate) && <CopyIdsTool ids={ids} n={n} phone={phone} />}
      {recreate && <ToolButton icon="recreate" label={PANEL_COPY.recreate(recreate.posts)} say={TOOL_HINTS.recreate} disabled={recreate.posts === 0} phone={phone} onClick={recreate.onClick} data="data-recreate-set" />}
    </>
  );
}

/** Saved's tools (CT5's order): Move to a collection · [Send to Content Tracker] · Compare · Download n originals · Copy n
*  ids · Remove from folder (All saved: Remove from Saved — the removal, last, in words: RS1). `n` = the whole set (the reels and the
*  outputs); `idsN` = what Copy ids takes (the entries' ids). The phone leaves Copy ids out (Move and Remove take its room
*  at 390); its Remove sits beside the black button, under the icons. `ct` = the page's Content Tracker tool (ctExport/CtMark's CtSendButton), placed after Move. */
export function ToolsSaved({ n, files = n, downloadSay = TOOL_HINTS.download, ids, idsN, onMove, onNote, onDownload, busy, onRemove, removeLabel, removeSay, compare, ct = null, phone = false }: {
  n: number;
  /** SV4: what Download takes, in files (an output with several pictures gives each one; default `n`) */
  files?: number;
  /** SV4: Download's hover sentence (Saved's says it counts files) */
  downloadSay?: string;
  ids: string;
  idsN: number;
  onMove: (anchor: DOMRect | null) => void;
  /** SN1: a note and an outfit for the selected items (its words beside the icon: it must be found) */
  onNote?: (anchor: DOMRect) => void;
  onDownload: () => void;
  busy: boolean;
  onRemove: () => void;
  removeLabel: string;
  /** RS1: the Remove's hover sentence — where the items stay (toolHints removeSayOf) */
  removeSay: string;
  compare?: CompareTool;
  /** CT5: the Content Tracker tool, after Move */
  ct?: ReactNode;
  phone?: boolean;
}) {
  return (
    <>
      <ToolButton icon="move" label={PANEL_COPY.moveTo} say={TOOL_HINTS.moveTo} disabled={n === 0} phone={phone} onClick={(e) => onMove(phone ? null : e.currentTarget.getBoundingClientRect())} data="data-set-move" />
      {onNote && <ToolButton icon="note" text={!phone} label={NOTE_COPY.tool} say={NOTE_COPY.toolSay} disabled={n === 0} phone={phone} onClick={(e) => onNote(e.currentTarget.getBoundingClientRect())} data="data-set-note" />}
      {ct}
      {compare && <CompareToolButton c={compare} phone={phone} />}
      <ToolButton icon="download" label={PANEL_COPY.download(files)} say={downloadSay} disabled={n === 0} busy={busy} phone={phone} onClick={onDownload} data="data-set-download" />
      {!phone && <CopyIdsTool ids={ids} n={idsN} />}
      <ToolButton icon="unsave" text label={removeLabel} say={removeSay} disabled={n === 0} phone={phone} onClick={onRemove} data="data-set-remove" />
    </>
  );
}

/** the set bar (desktop): the selection pill · the tools pill · `Do in the Studio` · `Done` (gap 8, the right end of
 *  header row 1). `title` = the count in words ("7 reels" / "5 reels and 2 posts"); `canDo` = the set holds something the
 *  Studio takes (else Do in the Studio is off, at .4). */
export function ActionSetBar({ n, hidden, allN, title, onSelectAll, onClear, tools, canDo, onDo, onDone, doLabel = PANEL_COPY.doInStudio, doTip = PANEL_COPY.doTip }: {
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
  /** the black button's words and tip (Trending: Open in Blueprints; else Do in the Studio) */
  doLabel?: string;
  doTip?: string;
}) {
  const all = TR_COPY.selectAll(allN);
  return (
    <div className="tr-acts" data-setbar>
      <div className="tr-pill" role="group" aria-label={PANEL_COPY.selection} data-sel-pill>
        <button type="button" className="ib sq" aria-label={all} title={all} aria-disabled={allN === 0} onClick={allN ? onSelectAll : undefined} data-select-all {...tipAttrs({ name: all, say: TOOL_HINTS.selectAll })}>
          <RuleGlyph name="selectAll" size={15} />
        </button>
        <span className="n" title={title || undefined} data-sel-line>
          {selLineOf(n, hidden)}
        </span>
        <button type="button" className="ib sq x" aria-label={PANEL_COPY.clear} title={PANEL_COPY.clear} onClick={onClear} data-clear {...tipAttrs({ name: PANEL_COPY.clear, say: TOOL_HINTS.clear })}>
          <RuleGlyph name="clear" size={13} sw={2} />
        </button>
      </div>
      <div className="tr-pill" role="group" aria-label={PANEL_COPY.tools} data-tools>
        {tools}
      </div>
      <button type="button" className="tr-do" aria-disabled={!canDo} title={doTip} onClick={canDo ? onDo : undefined} data-do-studio {...tipAttrs({ name: doLabel, say: doTip })}>
        <StudioGlyph size={14} />
        {doLabel}
      </button>
      <button type="button" className="tr-quiet" title={PANEL_COPY.doneTip} onClick={onDone} data-select-done {...tipAttrs({ name: TR_COPY.selectDone, say: TOOL_HINTS.done })}>
        {TR_COPY.selectDone}
      </button>
    </div>
  );
}

/** the phone's action bar per the rule: the tools (44 × 48 icon buttons) + the black `Do in the Studio` (flex 1, 48) */
export function PhoneActionBar({ tools, canDo, onDo, doLabel = PANEL_COPY.doInStudio, doTip = PANEL_COPY.doTip }: { tools: ReactNode; canDo: boolean; onDo: () => void; doLabel?: string; doTip?: string }) {
  return (
    <div className="hl-abar tr-abar" role="toolbar" aria-label={TR_COPY.select} data-sel-bar>
      <span className="hl-glass up" aria-hidden="true" />
      {tools}
      <button type="button" className="pri do" aria-disabled={!canDo} title={doTip} onClick={canDo ? onDo : undefined} data-do-studio>
        <StudioGlyph size={16} />
        <span className="t">{doLabel}</span>
      </button>
    </div>
  );
}

// ── Trending's `Download n originals` ──
/** the copy route's file → a name for the zip ("lena.moves.mp4"; a post's "lena.moves-2.jpg") */
const fileNameOf = (f: TrendingCopiedItemFile): string => {
  const ext = /\.([a-z0-9]{2,4})$/i.exec(f.url.split("?")[0] ?? "")?.[1] ?? (f.kind === "video" ? "mp4" : "jpg");
  return `${f.name || "trending"}.${ext.toLowerCase()}`;
};
/** a set's item for the download: a reel (its video) or a post (every file — `files` = how many) */
/** `slide`: one picture of a post (0-based) — only that file */
export type DownloadItem = { id: string; post: boolean; files: number; slide?: number };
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
*  Download original) or a zip made in the browser (zip.ts zipFiles; in memory, ~1.2 GB at most). Saved's set
*  downloads through the server zip (useDownloadSet("saved")); a Trending reel is not saved, so that route refuses it.
*  DP1: the whole download is a row of the running-jobs tray — the copy ("Copying 8 of 20 to our storage"), then the
*  zip's steps, the end, or what failed (the row says it: no toast). Select mode stays on. */
export function useTrendingDownload(): { download: (items: readonly DownloadItem[]) => Promise<void>; busy: boolean } {
  const [busy, setBusy] = useState(false);
  const live = useRef(false);
  const download = useCallback(async (items: readonly DownloadItem[]) => {
    if (!items.length || live.current) return;
    live.current = true;
    setBusy(true);
    const copying = (n: number) => `Copying ${n} of ${items.length} to our storage`;
    const job = startDownload({ title: `Trending · ${items.length} ${items.length === 1 ? "post" : "posts"}`, total: items.length, where: "browser", prepare: copying(0) });
    try {
      const files: TrendingCopiedItemFile[] = [];
      let copied = 0;
      for (const part of downloadChunksOf(items)) {
        const res = await fetch("/api/trending/copy", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: part.map((it) => ({ id: it.id, media: it.slide !== undefined ? [it.slide] : it.post ? "all" : [0] })) }) });
        const d = (await res.json().catch(() => null)) as { files?: TrendingCopiedItemFile[]; error?: unknown } | null;
        if (!res.ok || !Array.isArray(d?.files)) throw new Error(typeof d?.error === "string" ? d.error : `the copy failed (HTTP ${res.status})`);
        files.push(...d.files);
        copied += part.length;
        job.set({ prepare: copying(copied) });
      }
      if (files.length === 1) {
        job.drop();
        await downloadUrl(files[0]!.url);
      } else if (files.length > 1) {
        const { zipFiles } = await import("@/lib/zip");
        const list = files.map((f) => ({ url: f.url, name: fileNameOf(f) }));
        job.set({ title: dlTitleOf("Trending", list.map((f) => f.name)) });
        await zipFiles(list, "trending-originals", { job });
      } else job.fail("none of the files could be copied");
    } catch (e) {
      job.fail(e instanceof Error ? e.message : String(e));
    } finally {
      live.current = false;
      setBusy(false);
    }
  }, []);
  return { download, busy };
}
