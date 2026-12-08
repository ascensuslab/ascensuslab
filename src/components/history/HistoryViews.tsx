"use client";

// History's three layouts, drawn (the values in src/components/history/history.css). The markup only — no data, no
// state: HistoryPage wires it; scripts/history-ui-golden.mts renders it to a string. The words come from historyModel.ts.
//   List    the head row, then per section (Running, then each day) the 56 px rows: ≤ 3 thumbs · run id + workflow ·
//           character · result (+ the 2 px bar while running) · spent · started · Copy run id / Download / Open
//           workflow · the chevron of a multi-output run; a row opens to its outputs as flush 130 px rows; a failed tile
//           says "Failed" — a link to its run view ("See what went wrong"); a single failed run's error inline, linked.
//   Board   one column per day, four to a row: cards (id, workflow, time · 48 px minis + "+N" · result, spent · the bar
//           while running); an opened card adds Copy id / Download / Workflow.
//   Strips  per run a 280 px column of facts + actions, then every output in a 150 px strip.
// Every link on a row is `prefetch={false}` (OP11, 2026-12-08): a row's Open in Studio / run view is a server page
// nobody asked for until it is pressed; prefetched, one Show older sent ≈ 30 of them.

import Link from "next/link";
import { memo, useEffect, useRef, type ReactNode } from "react";
import VideoStill from "@/components/ui/VideoStill";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import {
  PHONE_HISTORY_COPY as PC,
  arCss,
  boardMinis,
  phoneCells,
  phoneRowHref,
  phoneTileFlex,
  rowCells,
  tileFlex,
  type BoardDay,
  type HistRun,
  type HistTile,
  type Section,
  HIST_AHEAD_PX,
  sameRow,
} from "@/components/history/historyModel";

// ── the marks (24 px viewBox stroke icons) ───────────────────────────────────────────────────────────────────────
export const ICON = {
  copy: "M9 9h10v11H9z M5 15V4h10",
  check: "M5 12.5l4.5 4.5L19 7.5",
  download: "M12 4v11 M7 10l5 5 5-5 M5 20h14",
  chevron: "M9 6l6 6-6 6",
  down: "M7 10l5 5 5-5",
  /** Open in the Studio (the sliders glyph — Do manually's) */
  studio: "M4 7h9 M17 7h3 M4 17h3 M11 17h9 M15 4.5v5 M9 14.5v5",
} as const;

/** a run's name: the reel it was made from ("@handle"), else its id in mono */
function RunName({ c }: { c: { id: string; reel: string | null } }) {
  return c.reel ? (
    <span className="reel" title={`Run ${c.id}`}>
      {c.reel}
    </span>
  ) : (
    <span className="id">{c.id}</span>
  );
}

export function Icon({ d, size = 14, stroke = 1.9 }: { d: string; size?: number; stroke?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

/** the words of the Copy / Download / Workflow actions */
export const ACT_COPY = {
  copyRun: (id: string) => `Copy run id ${id}`,
  copied: "Copied",
  copyId: "Copy id",
  studio: "Open in the Studio",
  studioShort: "Studio",
  failed: "Failed",
  failedTitle: "See what went wrong",
  showOlder: "Show older",
  loadingOlder: "Reading…",
} as const;

export type ViewActions = {
  expanded: ReadonlySet<string>;
  /** the id that was just copied (the tick, 1.4 s) */
  copied: string | null;
  onToggle: (r: HistRun) => void;
  onCopy: (r: HistRun) => void;
  onDownload: (r: HistRun) => void;
  onOpenTile: (r: HistRun, t: HistTile) => void;
};

// ── a still at its real shape ───────────────────────────────────────────────────────────────────────────────────
/** a thumbnail (height-driven, its aspect from the run's data); a running one blurred and zoomed, a failed one grey */
export function Still({ t, width = 200 }: { t: HistTile; width?: 64 | 200 | 400 }) {
  const cls = `hh-still ${t.state}`;
  if (!t.url) return <span className={cls} aria-hidden />;
  return t.video ? (
    <VideoStill src={t.url} thumbWidth={width} hoverPlay={false} className={cls} />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img className={cls} src={thumbUrl(t.url, width)} onError={thumbFallback} alt="" loading="lazy" />
  );
}

function FailedLink({ t }: { t: HistTile }) {
  if (t.state !== "fail") return null;
  // only the word is the link; an old row has no run view: the word alone
  return t.runHref ? (
    <Link prefetch={false} href={t.runHref} className="hh-failed" title={ACT_COPY.failedTitle} onClick={(e) => e.stopPropagation()}>
      {ACT_COPY.failed}
    </Link>
  ) : (
    <span className="hh-failed plain" title={t.error ?? undefined}>
      {ACT_COPY.failed}
    </span>
  );
}

/** an output tile: done → click opens the lightbox; running / failed → not clickable */
function OutTile({ r, t, a, style, className }: { r: HistRun; t: HistTile; a: ViewActions; style: React.CSSProperties; className: string }) {
  const done = t.state === "done" && !!t.url;
  return (
    <div
      className={`${className} ${t.state}`}
      style={style}
      data-tile={t.displayId}
      role={done ? "button" : undefined}
      tabIndex={done ? 0 : undefined}
      onClick={done ? () => a.onOpenTile(r, t) : undefined}
      onKeyDown={done ? (e) => e.key === "Enter" && a.onOpenTile(r, t) : undefined}
    >
      <Still t={t} />
      <FailedLink t={t} />
    </div>
  );
}

/** the 28 × 28 actions: Copy run id (→ a tick), Download / Download all, Open workflow */
function Actions({ r, a }: { r: HistRun; a: ViewActions }) {
  const c = rowCells(r);
  const copied = a.copied === r.short;
  return (
    <div className="hh-acts" onClick={(e) => e.stopPropagation()}>
      <button type="button" className="hh-ib" title={copied ? ACT_COPY.copied : ACT_COPY.copyRun(r.short)} aria-label={copied ? ACT_COPY.copied : ACT_COPY.copyRun(r.short)} onClick={() => a.onCopy(r)} data-act="copy">
        <Icon d={copied ? ICON.check : ICON.copy} />
      </button>
      <button type="button" className="hh-ib" title={c.dlTitle} aria-label={c.dlTitle} disabled={!c.canDownload} onClick={() => a.onDownload(r)} data-act="download">
        <Icon d={ICON.download} />
      </button>
      <span className="hh-ib off" aria-hidden />
      {r.studio ? (
        <Link prefetch={false} href={r.studio.href} className="hh-ib" title={`${r.studio.label ?? ACT_COPY.studio} — ${r.studio.hint}`} aria-label={r.studio.label ?? ACT_COPY.studio} data-act="studio">
          <Icon d={ICON.studio} />
        </Link>
      ) : (
        <span className="hh-ib nost" aria-hidden />
      )}
    </div>
  );
}

function Avatar({ url, size }: { url: string | null; size: number }) {
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="hh-av" src={thumbUrl(url, 64)} onError={thumbFallback} alt="" style={{ width: size, height: size }} />
  ) : (
    <span className="hh-av" style={{ width: size, height: size }} aria-hidden />
  );
}

/** "in Trash" — a row the owner moved out of the Feed (History keeps it) */
function TrashChip({ text }: { text: string | null }) {
  return text ? (
    <span className="hh-trash" title={TRASH_TIP} data-trash-chip>
      {text}
    </span>
  ) : null;
}
const TRASH_TIP = "Moved out of the Feed — Saved › Trash has Restore";

function Result({ r }: { r: HistRun }) {
  const c = rowCells(r);
  return (
    <div className="hh-res">
      <div className="ln">
        <span className="ok">{c.ok}</span>
        {c.bad &&
          (c.badHref ? (
            <Link prefetch={false} href={c.badHref} className="bad" title={ACT_COPY.failedTitle} onClick={(e) => e.stopPropagation()}>
              {c.bad}
            </Link>
          ) : (
            <span className="bad">{c.bad}</span>
          ))}
        <TrashChip text={c.trash} />
      </div>
      {c.running && (
        <div className="hh-bar">
          <i style={{ width: c.pct }} />
        </div>
      )}
    </div>
  );
}

/** the expanded outputs: flush rows, 130 px, 2 px gaps, a trailing filler */
function Outputs({ r, a, h = 130 }: { r: HistRun; a: ViewActions; h?: number }) {
  return (
    <div className="hh-outs" data-outs={r.short}>
      {r.tiles.map((t) => (
        <OutTile key={t.key} r={r} t={t} a={a} className="hh-out" style={{ flex: tileFlex(t.ar, h), aspectRatio: arCss(t.ar) }} />
      ))}
      <div className="hh-fill" />
    </div>
  );
}

function SectionHead({ s }: { s: Pick<Section, "label" | "meta"> }) {
  return (
    <div className="hh-sec">
      <span className="l">{s.label}</span>
      <span className="m">{s.meta}</span>
    </div>
  );
}

// ── List ───────────────────────────────────────────────────────────────────────────────────────────────────────
export const LIST_HEAD = ["", "Run", "Character", "Result", "Spent", "Started", "", ""] as const;

const ListRow = memo(function ListRow({ r, a }: { r: HistRun; a: ViewActions }) {
  const c = rowCells(r);
  const open = c.multi && a.expanded.has(r.id);
  // a one-output run has nothing to expand: its row opens the output in the lightbox
  const single = !c.multi ? (r.tiles.find((t) => t.state === "done" && !!t.url) ?? null) : null;
  const act = c.multi ? () => a.onToggle(r) : single ? () => a.onOpenTile(r, single) : undefined;
  return (
    <div className="hh-item" data-run={r.short} data-source={r.source}>
      <div
        className={`hh-row${c.multi ? " multi" : single ? " single" : ""}`}
        role={act ? "button" : undefined}
        tabIndex={act ? 0 : undefined}
        aria-expanded={c.multi ? open : undefined}
        onClick={act}
        onKeyDown={act ? (e) => e.key === "Enter" && act() : undefined}
      >
        <div className="hh-thumbs">
          {c.thumbs.map((t) => (
            <span key={t.key} className={`hh-th ${t.state}`} style={{ aspectRatio: arCss(t.ar) }}>
              <Still t={t} width={64} />
            </span>
          ))}
        </div>
        <div className="hh-run">
          <RunName c={c} />
          <span className="wf">{c.workflow}</span>
        </div>
        <div className="hh-ch">
          {c.character && (
            <>
              <Avatar url={c.avatar} size={20} />
              <span>{c.character}</span>
            </>
          )}
        </div>
        <Result r={r} />
        <span className="hh-spent num">{c.spent ?? ""}</span>
        <span className="hh-at num">{c.started}</span>
        <Actions r={r} a={a} />
        {c.multi ? (
          <span className={`hh-chev${open ? " open" : ""}`} aria-hidden>
            <Icon d={ICON.chevron} size={12} stroke={2.2} />
          </span>
        ) : (
          <span />
        )}
      </div>
      {open && (
        <div className="hh-open">
          <Outputs r={r} a={a} />
        </div>
      )}
    </div>
  );
}, sameRow);

export function HistoryList({ sections, a, foot }: { sections: Section[]; a: ViewActions; foot?: ReactNode }) {
  return (
    <div className="hh-list" data-layout="list">
      <div className="hh-head">
        {LIST_HEAD.map((h, i) => (
          <span key={i} className={i === 4 || i === 5 ? "r" : undefined}>
            {h}
          </span>
        ))}
      </div>
      {sections.map((s) => (
        <section key={s.key} data-section={s.key}>
          <SectionHead s={s} />
          {s.runs.map((r) => (
            <ListRow key={`${r.source}:${r.id}`} r={r} a={a} />
          ))}
        </section>
      ))}
      {foot}
    </div>
  );
}

// ── Board ──────────────────────────────────────────────────────────────────────────────────────────────────────
const Card = memo(function Card({ r, a }: { r: HistRun; a: ViewActions }) {
  const c = rowCells(r);
  const { minis, more } = boardMinis(r);
  const open = a.expanded.has(r.id);
  const copied = a.copied === r.short;
  return (
    <div className={`hh-card${open ? " open" : ""}`} data-run={r.short} role="button" tabIndex={0} aria-expanded={open} onClick={() => a.onToggle(r)} onKeyDown={(e) => e.key === "Enter" && a.onToggle(r)}>
      <div className="t">
        <RunName c={c} />
        <span className="wf">{c.workflow}</span>
        <span className="at num">{c.started}</span>
      </div>
      <div className="minis">
        {minis.map((t) => (
          <span key={t.key} className={`hh-th ${t.state}`} style={{ aspectRatio: arCss(t.ar) }}>
            <Still t={t} width={64} />
          </span>
        ))}
        {more && <span className="more">{more}</span>}
      </div>
      <div className="r">
        <span className="ok">{c.ok}</span>
        {c.bad && <span className="bad">{c.bad}</span>}
        <TrashChip text={c.trash} />
        <span className="sp" />
        <span className="spent num">{c.spent ?? ""}</span>
      </div>
      {c.running && (
        <div className="hh-bar full">
          <i style={{ width: c.pct }} />
        </div>
      )}
      {open && (
        <div className="btns" onClick={(e) => e.stopPropagation()}>
          <button type="button" className="hh-ob" onClick={() => a.onCopy(r)} data-act="copy">
            <Icon d={copied ? ICON.check : ICON.copy} size={12} />
            {copied ? ACT_COPY.copied : ACT_COPY.copyId}
          </button>
          <button type="button" className="hh-ob" disabled={!c.canDownload} onClick={() => a.onDownload(r)} data-act="download">
            <Icon d={ICON.download} size={12} />
            {c.dlTitle}
          </button>
          {r.studio && (
            <Link prefetch={false} href={r.studio.href} className="hh-ob" title={r.studio.hint} data-act="studio">
              {r.studio.label?.replace(/^Open in (the )?/, "") ?? ACT_COPY.studioShort}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}, sameRow);

export function HistoryBoard({ days, a, foot }: { days: BoardDay[]; a: ViewActions; foot?: ReactNode }) {
  return (
    <div className="hh-board" data-layout="board">
      {days.map((d) => (
        <div key={d.key} className="hh-col" data-day={d.key}>
          <div className="hh-colh">
            <span className="l">{d.label}</span>
            <span className="m">{d.meta}</span>
          </div>
          {d.runs.map((r) => (
            <Card key={`${r.source}:${r.id}`} r={r} a={a} />
          ))}
        </div>
      ))}
      {foot && <div className="hh-boardfoot">{foot}</div>}
    </div>
  );
}

// ── Strips ─────────────────────────────────────────────────────────────────────────────────────────────────────
const StripRow = memo(function StripRow({ r, a }: { r: HistRun; a: ViewActions }) {
  const c = rowCells(r);
  return (
    <div className="hh-srow" data-run={r.short} data-source={r.source}>
      <div className="facts">
        <div className="t">
          <RunName c={c} />
          <span className="at num">{c.started}</span>
        </div>
        <span className="wf">{c.workflow}</span>
        {c.character && (
          <div className="ch">
            <Avatar url={c.avatar} size={18} />
            {c.character}
          </div>
        )}
        <Result r={r} />
        <div className="foot">
          <span className="spent num">{c.spent ?? ""}</span>
          <Actions r={r} a={a} />
        </div>
      </div>
      <div className="hh-strip" data-flush>
        {r.tiles.map((t) => (
          <OutTile key={t.key} r={r} t={t} a={a} className="hh-stile" style={{ aspectRatio: arCss(t.ar) }} />
        ))}
      </div>
    </div>
  );
}, sameRow);

export function HistoryStrips({ sections, a, foot }: { sections: Section[]; a: ViewActions; foot?: ReactNode }) {
  return (
    <div className="hh-strips" data-layout="strips">
      {sections.map((s) => (
        <section key={s.key} data-section={s.key}>
          <SectionHead s={s} />
          {s.runs.map((r) => (
            <StripRow key={`${r.source}:${r.id}`} r={r} a={a} />
          ))}
        </section>
      ))}
      {foot}
    </div>
  );
}

// ── the phone ───────────────────────────────────────────────────────────────────────────────────────────────────
//   List    section heads 15 / 600; a row = a button (a link for a single failed run → its run view): a 92 × 52 thumb box
//           (≤ 3 at 52 px, real shapes) · three lines (id · workflow · start / avatar · character · spent / the result) ·
//           the chevron; open → the flush tiles (a 116 px basis) + three 44 px actions (Copy id · Download / Download all ·
//           Open workflow); a failed tile is a link over the whole tile, "Failed" bottom-left.
//   Board   the day columns side by side, 300 px each, snapping sideways; a card = a button (a link for a single failed run);
//           an opened card adds Copy id · Download · Workflow.
//   Strips  the facts above the strip (only Copy id, 44 × 44); every output 150 px tall; the failed ones linked.

function PhoneFailLink({ t, pad }: { t: HistTile; pad: string }) {
  if (t.state !== "fail") return null;
  if (!t.runHref) return <span className="hp-fail plain" style={{ padding: pad }} title={t.error ?? undefined}><span>{PC.failed}</span></span>;
  return (
    <Link prefetch={false} href={t.runHref} className="hp-fail" style={{ padding: pad }} title={PC.seeWhat} aria-label={PC.failLabel(t.displayId)} onClick={(e) => e.stopPropagation()}>
      <span>{PC.failed}</span>
    </Link>
  );
}

function PhoneLines({ r }: { r: HistRun }) {
  const c = phoneCells(r);
  return (
    <span className="hp-lines">
      <span className="l1">
        <RunName c={c} />
        <span className="wf">{c.workflow}</span>
        <span className="at num">{c.started}</span>
      </span>
      <span className="l2">
        {c.character &&
          (c.avatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="av" src={thumbUrl(c.avatar, 64)} onError={thumbFallback} alt="" />
          ) : (
            <span className="av" aria-hidden />
          ))}
        <span className="ch">{c.character ?? ""}</span>
        <span className="sp num">{c.spent ?? ""}</span>
      </span>
      <span className="l3 num">
        <span className="ok">{c.ok}</span>
        {c.bad && <span className="bad">{c.bad}</span>}
        <TrashChip text={c.trash} />
      </span>
    </span>
  );
}

function PhoneThumbs({ r }: { r: HistRun }) {
  return (
    <span className="hp-thumbs">
      {phoneCells(r).thumbs.map((t) => (
        <span key={t.key} className={`hh-th ${t.state}`} style={{ aspectRatio: arCss(t.ar), height: 52 }}>
          <Still t={t} width={64} />
        </span>
      ))}
    </span>
  );
}

function Chev({ open }: { open?: boolean }) {
  return (
    <span className={`hp-chev${open ? " open" : ""}`} aria-hidden>
      <Icon d={ICON.chevron} size={12} stroke={2.2} />
    </span>
  );
}

/** the three 44 px actions of an opened row / card */
function PhoneActs({ r, a, board = false }: { r: HistRun; a: ViewActions; board?: boolean }) {
  const c = rowCells(r);
  const copied = a.copied === r.short;
  return (
    <div className={`hp-acts${board ? " board" : ""}`} onClick={(e) => e.stopPropagation()}>
      <button type="button" className="hp-ab" onClick={() => a.onCopy(r)} data-act="copy">
        <Icon d={copied ? ICON.check : ICON.copy} size={board ? 14 : 15} />
        {copied ? PC.copied : PC.copyId}
      </button>
      <button type="button" className="hp-ab" disabled={!c.canDownload} onClick={() => a.onDownload(r)} data-act="download">
        {c.multi ? PC.downloadAll : PC.download}
      </button>
      <span className="hp-ab off" aria-hidden />
    </div>
  );
}

/** the opened row's Open in the Studio — a 44 px outline row under the three actions (the run's references, settings
 *  and prompt exactly as sent; nothing spent) */
function PhoneStudio({ r }: { r: HistRun }) {
  if (!r.studio) return null;
  return (
    <div className="hp-studio" onClick={(e) => e.stopPropagation()}>
      <Link prefetch={false} href={r.studio.href} className="hp-ab" title={r.studio.hint} data-act="studio">
        <Icon d={ICON.studio} size={15} />
        {r.studio.label ?? ACT_COPY.studio}
      </Link>
    </div>
  );
}

const PhoneRow = memo(function PhoneRow({ r, a }: { r: HistRun; a: ViewActions }) {
  const href = phoneRowHref(r);
  const open = !href && a.expanded.has(r.id);
  return (
    <div className={`hp-item${open ? " open" : ""}`} data-run={r.short} data-source={r.source}>
      {href ? (
        <Link prefetch={false} href={href} className="hp-row" title={PC.seeWhat}>
          <PhoneThumbs r={r} />
          <PhoneLines r={r} />
          <Chev />
        </Link>
      ) : (
        <button type="button" className="hp-row" aria-expanded={open} onClick={() => a.onToggle(r)}>
          <PhoneThumbs r={r} />
          <PhoneLines r={r} />
          <Chev open={open} />
        </button>
      )}
      {open && (
        <div className="hp-open">
          <div className="hp-tiles" data-outs={r.short}>
            {r.tiles.map((t) => (
              <PhoneTile key={t.key} r={r} t={t} a={a} className="hp-tile" style={{ flex: phoneTileFlex(t.ar), aspectRatio: arCss(t.ar) }} pad="0 0 6px 7px" />
            ))}
            <span className="hh-fill" />
          </div>
          <PhoneActs r={r} a={a} />
          <PhoneStudio r={r} />
        </div>
      )}
    </div>
  );
}, sameRow);

function PhoneTile({ r, t, a, className, style, pad }: { r: HistRun; t: HistTile; a: ViewActions; className: string; style: React.CSSProperties; pad: string }) {
  const done = t.state === "done" && !!t.url;
  return (
    <div className={`${className} ${t.state}`} style={style} data-tile={t.displayId} role={done ? "button" : undefined} tabIndex={done ? 0 : undefined} onClick={done ? () => a.onOpenTile(r, t) : undefined}>
      <Still t={t} />
      <PhoneFailLink t={t} pad={pad} />
    </div>
  );
}

export function PhoneHistoryList({ sections, a, foot }: { sections: Section[]; a: ViewActions; foot?: ReactNode }) {
  return (
    <div className="hp-list" data-layout="list">
      {sections.map((s) => (
        <section key={s.key} data-section={s.key}>
          <div className="hp-sec">
            <span className="l">{s.label}</span>
            <span className="m num">{s.meta}</span>
          </div>
          {s.runs.map((r) => (
            <PhoneRow key={`${r.source}:${r.id}`} r={r} a={a} />
          ))}
        </section>
      ))}
      {foot}
    </div>
  );
}

const PhoneCard = memo(function PhoneCard({ r, a }: { r: HistRun; a: ViewActions }) {
  const c = phoneCells(r);
  const { minis, more } = boardMinis(r);
  const href = phoneRowHref(r);
  const open = !href && a.expanded.has(r.id);
  const body = (
    <>
      <span className="l1">
        <RunName c={c} />
        <span className="wf">{c.workflow}</span>
        <span className="at num">{c.started}</span>
      </span>
      <span className="minis">
        {minis.map((t) => (
          <span key={t.key} className={`hh-th ${t.state}`} style={{ aspectRatio: arCss(t.ar), height: 48 }}>
            <Still t={t} width={64} />
          </span>
        ))}
        {more && <span className="more num">{more}</span>}
      </span>
      <span className="l3 num">
        <span className="ok">{c.ok}</span>
        {c.bad && <span className="bad">{c.bad}</span>}
        <TrashChip text={c.trash} />
        <span className="fl" />
        <span className="sp">{c.spent ?? ""}</span>
      </span>
    </>
  );
  return (
    <div className={`hp-cardw${open ? " open" : ""}`} data-run={r.short}>
      {href ? (
        <Link prefetch={false} href={href} className="hp-card" title={PC.seeWhat}>
          {body}
        </Link>
      ) : (
        <button type="button" className="hp-card" aria-expanded={open} onClick={() => a.onToggle(r)}>
          {body}
        </button>
      )}
      {open && <PhoneActs r={r} a={a} board />}
      {open && <PhoneStudio r={r} />}
    </div>
  );
}, sameRow);

export function PhoneHistoryBoard({ days, a, foot }: { days: BoardDay[]; a: ViewActions; foot?: ReactNode }) {
  return (
    <>
      <div className="hp-board" data-layout="board" data-flush>
        {days.map((d) => (
          <div key={d.key} className="hp-col" data-day={d.key}>
            <div className="hp-colh">
              <span className="l">{d.label}</span>
              <span className="m num">{d.meta}</span>
            </div>
            {d.runs.map((r) => (
              <PhoneCard key={`${r.source}:${r.id}`} r={r} a={a} />
            ))}
          </div>
        ))}
      </div>
      {foot}
    </>
  );
}

const PhoneStripRow = memo(function PhoneStripRow({ r, a }: { r: HistRun; a: ViewActions }) {
  const c = phoneCells(r);
  const copied = a.copied === r.short;
  return (
    <div className="hp-srow" data-run={r.short} data-source={r.source}>
      <div className="hd">
        <div className="hp-lines">
          <span className="l1">
            <RunName c={c} />
            <span className="at num">{c.started}</span>
            <span className="wf ink">{c.workflow}</span>
          </span>
          <span className="l2">
            {c.character &&
              (c.avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="av" src={thumbUrl(c.avatar, 64)} onError={thumbFallback} alt="" />
              ) : (
                <span className="av" aria-hidden />
              ))}
            <span className="ch mute">{c.character ?? ""}</span>
            <span className="sp num">{c.spent ?? ""}</span>
          </span>
          <span className="l3 num">
            <span className="ok">{c.ok}</span>
            {c.bad && <span className="bad">{c.bad}</span>}
            <TrashChip text={c.trash} />
          </span>
        </div>
        <button type="button" className="hp-copy" aria-label={copied ? PC.copied : PC.copyRun(r.short)} onClick={() => a.onCopy(r)} data-act="copy">
          <Icon d={copied ? ICON.check : ICON.copy} size={17} />
        </button>
      </div>
      <div className="hp-strip" data-flush>
        {r.tiles.map((t) => (
          <PhoneTile key={t.key} r={r} t={t} a={a} className="hp-stile" style={{ aspectRatio: arCss(t.ar) }} pad="0 0 7px 8px" />
        ))}
      </div>
    </div>
  );
}, sameRow);

export function PhoneHistoryStrips({ sections, a, foot }: { sections: Section[]; a: ViewActions; foot?: ReactNode }) {
  return (
    <div className="hp-strips" data-layout="strips">
      {sections.map((s) => (
        <section key={s.key} data-section={s.key}>
          <div className="hp-sec">
            <span className="l">{s.label}</span>
            <span className="m num">{s.meta}</span>
          </div>
          {s.runs.map((r) => (
            <PhoneStripRow key={`${r.source}:${r.id}`} r={r} a={a} />
          ))}
        </section>
      ))}
      {foot}
    </div>
  );
}

/** OP11: the end of a partly drawn History List / Strips — once it comes within HIST_AHEAD_PX of its scroller (the page's
 *  vertical one: .hh-page, the phone's .hp-scroll), `onMore` draws more; `n` re-arms it after each step (an end still on
 *  screen asks again). Library's DrawMore. The Board is never cut (HistoryPage). */
export function HistDrawMore({ n, onMore }: { n: number; onMore: () => void }) {
  const end = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = end.current;
    if (!el || typeof IntersectionObserver !== "function") return;
    let root: Element | null = el.parentElement;
    while (root && !/(auto|scroll)/.test(getComputedStyle(root).overflowY)) root = root.parentElement;
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && onMore(), { root, rootMargin: `${HIST_AHEAD_PX}px 0px` });
    io.observe(el);
    return () => io.disconnect();
  }, [n, onMore]);
  return <div ref={end} className="hh-drawmore" aria-hidden="true" data-drawn={n} />;
}
