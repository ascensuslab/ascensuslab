"use client";

// Trending's filter controls: the page's second header row (not glass) — segmented controls (counts "· {n}"), dropdowns
// (their menus are the shared AnchoredPop popover, portalled to <body>: a popup never sits inside an element with its own
// blur) and the count. Sound and Select live elsewhere (shell/ViewTools.tsx; the hover box / hold enters Select mode).
// The phone: the filter is a tall sheet (top 56); Type, Region, Status, Network as segmented controls; Character as
// avatar chips; Tags, Added by and Sort as chips; the header shows the live count. Controls apply at once.

import { useEffect, useRef, useState, type ReactNode } from "react";
import AnchoredPop from "@/components/ui/AnchoredPop";
import {
  PLATFORM_NAME,
  PLATFORM_PATH,
  regionFlag,
  SORT_ORDER,
  SORT_WORD,
  TR_COPY,
  WINDOW_ORDER,
  WINDOW_WORD,
  type OurCharacter,
  type Platform,
  type TrSort,
  type TrWindow,
} from "@/components/trending/trendingModel";

export type SegOpt = { key: string; label?: string; icon?: string; count?: number | null; aria?: string; /** a region's flag emoji, after the label */ flag?: string };

const CHEVRON = "M6 9l6 6 6-6";
const TICK = "M5 12.5l4.5 4.5L19 7.5";

function Glyph({ d, size, sw = 1.9 }: { d: string; size: number; sw?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
function Av({ src, cls }: { src: string | null; cls?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img className={cls} src={src} alt="" loading="lazy" /> : <i className={cls} />;
}

/** the row's segmented control (desktop 28 px; `phone` = the sheet's 36 px, equal segments) */
export function Seg({ label, opts, value, onPick, phone = false }: { label: string; opts: readonly SegOpt[]; value: string; onPick: (key: string) => void; phone?: boolean }) {
  return (
    <div className={`tr-sg${phone ? " ph" : ""}`} role="group" aria-label={label} data-seg={label} style={phone ? { gridTemplateColumns: `repeat(${opts.length}, minmax(0,1fr))` } : undefined}>
      {opts.map((o) => {
        const on = o.key === value;
        return (
          <button key={o.key} type="button" className={on ? "on" : undefined} aria-pressed={on} aria-label={o.aria} title={phone ? undefined : o.aria} data-key={o.key} onClick={() => onPick(o.key)}>
            {o.icon && <Glyph d={o.icon} size={phone ? 17 : 15} />}
            {o.label}
            {o.flag && <span className="fl" aria-hidden="true">{o.flag}</span>}
            {o.count !== undefined && o.count !== null && <span className="n">· {o.count.toLocaleString("en-US")}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Network: All · TikTok glyph · Instagram glyph (logos, never the words) */
export const networkOpts = (order: readonly Platform[]): SegOpt[] => [
  { key: "all", label: TR_COPY.all, aria: TR_COPY.allNetworks },
  ...order.map((p) => ({ key: p, icon: PLATFORM_PATH[p], aria: PLATFORM_NAME[p] })),
];
/** Region: All · the codes */
export const regionOpts = (codes: readonly string[]): SegOpt[] => [{ key: "all", label: TR_COPY.all, aria: TR_COPY.allRegions }, ...codes.map((c) => ({ key: c, label: c, flag: regionFlag(c), aria: c }))];

/** a dropdown button + its popover menu */
export function Drop({ label, avatar, chosen, title, control, children }: {
  label: string;
  avatar?: string | null | false;
  chosen: boolean;
  title: string;
  control: string;
  children: (close: () => void) => ReactNode;
}) {
  const ref = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button ref={ref} type="button" className={`tr-drop${chosen ? " on" : ""}`} title={title} aria-haspopup="menu" aria-expanded={open} data-control={control} onClick={() => setOpen((o) => !o)}>
        {avatar !== undefined && avatar !== false && <Av src={avatar} cls="av" />}
        <span className="l">{label}</span>
        <span className="cv">
          <Glyph d={CHEVRON} size={9} sw={2.6} />
        </span>
      </button>
      <AnchoredPop anchor={ref} open={open} onClose={() => setOpen(false)} className="tr-menu" label={title}>
        {children(() => setOpen(false))}
      </AnchoredPop>
    </>
  );
}

/** a menu row (30 high, the ✓ at the end when on) */
export function MenuRow({ on, avatar, label, onPick, data, title }: { on: boolean; avatar?: string | null; label: string; onPick: () => void; data?: string; title?: string }) {
  return (
    <button type="button" role="menuitemcheckbox" aria-checked={on} className={on ? "on" : undefined} data-row={data} title={title} onClick={onPick}>
      {avatar !== undefined && <Av src={avatar} cls="av" />}
      <span className="l">{label}</span>
      <span className="ok">{on && <Glyph d={TICK} size={12} sw={2.6} />}</span>
    </button>
  );
}

/** the Character dropdown + menu (All characters · each character) */
export function CharacterDrop({ chars, value, onPick }: { chars: readonly OurCharacter[]; value: string | null; onPick: (id: string | null) => void }) {
  const ch = chars.find((c) => c.id === value) ?? null;
  return (
    <Drop label={ch ? ch.name : TR_COPY.allCharacters} avatar={ch ? ch.avatar : false} chosen={!!ch} title={TR_COPY.characterTip} control="character">
      {(close) => (
        <>
          <MenuRow
            on={!ch}
            label={TR_COPY.allCharacters}
            data="all"
            onPick={() => {
              onPick(null);
              close();
            }}
          />
          {chars.map((c) => (
            <MenuRow
              key={c.id}
              on={c.id === ch?.id}
              avatar={c.avatar}
              label={c.name}
              data={c.id}
              onPick={() => {
                onPick(c.id);
                close();
              }}
            />
          ))}
        </>
      )}
    </Drop>
  );
}

export function Count({ text }: { text: string }) {
  return (
    <span className="tr-count-r" data-control="count">
      {text}
    </span>
  );
}

// ── the phone's sheet ─────────────────────────────────────────────────────────────────────────────────────────────────
/** The shell's Sheet look (hl-sheet), tall from top 56, with the live count beside Done (the shell's Sheet has no slot
*  for it — the same classes, drawn here). Esc and the scrim close it. */
export function FilterSheetFrame({ count, onClose, children }: { count: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <>
      <button type="button" className="hl-sheet-scrim" aria-label={TR_COPY.closeFilter} onClick={onClose} />
      <section className="hl-sheet tall tr-fsheet" aria-label={TR_COPY.filter}>
        <span className="grab" aria-hidden="true" />
        <div className="head">
          <span className="t">{TR_COPY.filter}</span>
          <span className="cnt">{count}</span>
          <button type="button" className="done" onClick={onClose}>
            {TR_COPY.selectDone}
          </button>
        </div>
        <div className="body tr-sheet">{children}</div>
      </section>
    </>
  );
}

export function SheetGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="tr-sgrp">
      <span className="lab">{label}</span>
      {children}
    </div>
  );
}

/** Character as 44 high chips (All · each character, short names, 28 px round avatars) */
export function CharacterChips({ chars, value, onPick, short }: { chars: readonly OurCharacter[]; value: string | null; onPick: (id: string | null) => void; short: (n: string) => string }) {
  return (
    <div className="tr-schips ch">
      <button type="button" className={value === null ? "on" : undefined} aria-pressed={value === null} data-character="all" onClick={() => onPick(null)}>
        {TR_COPY.all}
      </button>
      {chars.map((c) => (
        <button key={c.id} type="button" className={`av${c.id === value ? " on" : ""}`} aria-pressed={c.id === value} data-character={c.id} onClick={() => onPick(c.id)}>
          <Av src={c.avatar} />
          {short(c.name)}
        </button>
      ))}
    </div>
  );
}

/** 36 high chips (Tags: several at once; Added by: one — "Anyone" filled when none) */
export function Chips({ opts, on, onPick, filled = false, data }: { opts: readonly { key: string; label: string }[]; on: (key: string) => boolean; onPick: (key: string) => void; filled?: boolean; data: string }) {
  return (
    <div className={`tr-schips${filled ? " filled" : ""}`} data-chips={data}>
      {opts.map((o) => (
        <button key={o.key} type="button" className={on(o.key) ? "on" : undefined} aria-pressed={on(o.key)} onClick={() => onPick(o.key)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** the Trending sort's tooltip: the CRM's multiplier, or (`fallback` — no loaded reel carries it yet) views per hour */
export const trendingSortTip = (fallback: boolean): string => (fallback ? TR_COPY.sortTrendingFallbackTip : TR_COPY.sortTrendingTip);
/** a Sort's own tooltip: Trending's and Underperforming's (TU1) name the multiplier; the others none */
const sortTipOf = (k: TrSort, fallback: boolean): string | undefined =>
  k === "trending" ? trendingSortTip(fallback) : k === "underperforming" ? (fallback ? TR_COPY.sortUnderperformingFallbackTip : TR_COPY.sortUnderperformingTip) : undefined;

/** the Sort dropdown (Newest · Trending · Underperforming · Most views · Most likes · Best engagement — the agency CRM's numbers; a reel
 *  without the number goes last); on = anything but Newest. `fallback`: Trending ranks by views per hour (its tooltip
 *  says so) */
export function SortDrop({ value, onPick, fallback = false }: { value: TrSort; onPick: (s: TrSort) => void; fallback?: boolean }) {
  return (
    <Drop label={SORT_WORD[value]} chosen={value !== "newest"} title={sortTipOf(value, fallback) ?? TR_COPY.sortTip} control="sort">
      {(close) => (
        <>
          {SORT_ORDER.map((k) => (
            <MenuRow
              key={k}
              on={k === value}
              label={SORT_WORD[k]}
              data={k}
              title={sortTipOf(k, fallback)}
              onPick={() => {
                onPick(k);
                close();
              }}
            />
          ))}
        </>
      )}
    </Drop>
  );
}
/** the phone sheet's Sort: one chip each, Newest filled when chosen */
export function SortChips({ value, onPick }: { value: TrSort; onPick: (s: TrSort) => void }) {
  return <Chips filled data="sort" opts={SORT_ORDER.map((k) => ({ key: k, label: SORT_WORD[k] }))} on={(k) => k === value} onPick={(k) => onPick(k as TrSort)} />;
}

/** the posted-date window (Past day · Past week · Past month · All time — the network's posting date, else the day it was
 *  added); on = anything but All time */
export function WindowDrop({ value, onPick }: { value: TrWindow; onPick: (w: TrWindow) => void }) {
  return (
    <Drop label={WINDOW_WORD[value]} chosen={value !== "all"} title={TR_COPY.windowTip} control="window">
      {(close) => (
        <>
          {WINDOW_ORDER.map((k) => (
            <MenuRow
              key={k}
              on={k === value}
              label={WINDOW_WORD[k]}
              data={k}
              onPick={() => {
                onPick(k);
                close();
              }}
            />
          ))}
        </>
      )}
    </Drop>
  );
}
/** the phone sheet's window: one chip each */
export function WindowChips({ value, onPick }: { value: TrWindow; onPick: (w: TrWindow) => void }) {
  return <Chips filled data="window" opts={WINDOW_ORDER.map((k) => ({ key: k, label: WINDOW_WORD[k] }))} on={(k) => k === value} onPick={(k) => onPick(k as TrWindow)} />;
}
