"use client";

// Trending's filter controls: the page's second header row (not glass) — segmented controls (counts "· {n}"), dropdowns
// (their menus are the shared AnchoredPop popover, portalled to <body>: a popup never sits inside an element with its own
// blur) and the count. Sound and Select live elsewhere (shell/ViewTools.tsx; the hover box / hold enters Select mode).
// The phone: the filter is a tall sheet (top 56); Type, Region, Status, Network as segmented controls; Character as
// avatar chips; Tags, Added by and Sort as chips; the header shows the live count. Controls apply at once.

import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import AnchoredPop from "@/components/ui/AnchoredPop";
import {
  PLATFORM_NAME,
  PLATFORM_PATH,
  regionFlag,
  DEFAULT_SORT,
  TR_DEFAULT_SORT,
  LIB_SORT_ORDER,
  LIB_SORT_WORD,
  SORT_ORDER,
  SORT_TIP,
  SORT_WORD,
  TR_COPY,
  type OurCharacter,
  type Platform,
  type TrSort,
} from "@/components/trending/trendingModel";
import FavStar from "@/components/trending/FavStar";
import { typeChoiceOf, type TypeChoice } from "@/lib/trending/typeChoices";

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
function Av({ src, cls, letter }: { src: string | null; cls?: string; /** a person: her initial, round */ letter?: string }) {
  if (letter) return <i className={`${cls ?? ""} who`} aria-hidden="true">{letter}</i>;
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img className={cls} src={thumbUrl(src, 64)} onError={thumbFallback} alt="" loading="lazy" /> : <i className={cls} />;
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

/** a dropdown button + its popover menu; the keyboard: ↓ ↑ open it, ↑ ↓ Home End step (AnchoredPop `keys`), Enter picks, Esc
 *  closes it back on the button */
export function Drop({ label, avatar, letter, chosen, title, control, phone, children }: {
  label: string;
  avatar?: string | null | false;
  /** a person: her initial */
  letter?: string;
  /** the menu's rows at a finger's height */
  phone?: boolean;
  chosen: boolean;
  title: string;
  control: string;
  children: (close: () => void) => ReactNode;
}) {
  const ref = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const onKey = (e: ReactKeyboardEvent) => {
    if (open || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
    e.preventDefault();
    e.stopPropagation();
    setOpen(true);
  };
  return (
    <>
      <button ref={ref} type="button" className={`tr-drop${chosen ? " on" : ""}`} title={title} aria-haspopup="menu" aria-expanded={open} data-control={control} onClick={() => setOpen((o) => !o)} onKeyDown={onKey}>
        {letter ? <Av src={null} cls="av" letter={letter} /> : avatar !== undefined && avatar !== false && <Av src={avatar} cls="av" />}
        <span className="l">{label}</span>
        <span className="cv">
          <Glyph d={CHEVRON} size={9} sw={2.6} />
        </span>
      </button>
      <AnchoredPop anchor={ref} open={open} onClose={() => setOpen(false)} className={`tr-menu${phone ? " ph" : ""}`} label={title} keys>
        {children(() => setOpen(false))}
      </AnchoredPop>
    </>
  );
}

/** a menu row (30 high, the ✓ at the end when on); `star` = a favorite's ★ after the label (its `title` says it) */
export function MenuRow({ on, avatar, letter, label, onPick, data, title, star }: { on: boolean; avatar?: string | null; letter?: string; label: string; onPick: () => void; data?: string; title?: string; star?: boolean }) {
  return (
    <button type="button" role="menuitemcheckbox" aria-checked={on} className={on ? "on" : undefined} data-row={data} title={title} onClick={onPick}>
      {letter ? <Av src={null} cls="av" letter={letter} /> : avatar !== undefined && <Av src={avatar} cls="av" />}
      <span className="l">{label}</span>
      {star && <FavStar />}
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

export type ChipOpt = { key: string; label: string; star?: boolean };
/** the Account type chips (the phone's sheet), the favorites with their ★ */
export const typeChipOpts = (types: readonly TypeChoice[]): ChipOpt[] => types.map((t) => ({ key: t.id, label: t.name, ...(t.favorite ? { star: true } : {}) }));

/** 36 high chips (Tags: several at once; Added by: one — "Anyone" filled when none); `star` = a favorite's ★ */
export function Chips({ opts, on, onPick, filled = false, data }: { opts: readonly ChipOpt[]; on: (key: string) => boolean; onPick: (key: string) => void; filled?: boolean; data: string }) {
  return (
    <div className={`tr-schips${filled ? " filled" : ""}`} data-chips={data}>
      {opts.map((o) => (
        <button key={o.key} type="button" className={on(o.key) ? "on" : undefined} aria-pressed={on(o.key)} title={o.star ? TR_COPY.favoriteRow(o.label) : undefined} onClick={() => onPick(o.key)}>
          {o.star && <FavStar size={12} />}
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** the Sort dropdown (2026-12-07 — the CRM's Trend Hub: Trending now · Trending (all time) · Latest · Recently added ·
 *  Most viewed · Most liked; a reel without the number goes last), each row with its one-line tip (SORT_TIP); on =
 *  anything but the default (the tab: Recently added — RA1). `lib` (TH-AC2): a library's — Trending now · Trending (all
 *  time) · Newest · Most viewed · Most liked; on = anything but Trending (TB4) */
export function SortDrop({ value, lib, onPick }: { value: TrSort; lib?: boolean; onPick: (s: TrSort) => void }) {
  const order = lib ? LIB_SORT_ORDER : SORT_ORDER;
  const word = lib ? LIB_SORT_WORD : SORT_WORD;
  // a library's Newest keeps no tip (its order is the library's, not « added to the Hub »)
  const tipOf = (k: TrSort): string | undefined => (lib && k === "newest" ? undefined : SORT_TIP[k]);
  return (
    <Drop label={word[value]} chosen={value !== (lib ? DEFAULT_SORT : TR_DEFAULT_SORT)} title={tipOf(value) ?? TR_COPY.sortTip} control="sort">
      {(close) => (
        <>
          {order.map((k) => (
            <MenuRow
              key={k}
              on={k === value}
              label={word[k]}
              data={k}
              title={tipOf(k)}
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
/** the phone sheet's Sort: one chip each, Newest filled when chosen; `lib` (TH-AC2): a library's order and words */
export function SortChips({ value, lib, onPick }: { value: TrSort; lib?: boolean; onPick: (s: TrSort) => void }) {
  const word = lib ? LIB_SORT_WORD : SORT_WORD;
  return <Chips filled data="sort" opts={(lib ? LIB_SORT_ORDER : SORT_ORDER).map((k) => ({ key: k, label: word[k] }))} on={(k) => k === value} onPick={(k) => onPick(k as TrSort)} />;
}

/** Account type ▾: All account types · the Favorites (★, the owners' order) · a line · the others by name — Profiles', All content's and Account types' rows
 *  (moved here from TrendingPage, 2026-12-20, so All content uses it too). One row per name; `value` = any id of a row */
export function TypeDrop({ types, value, onPick }: { types: readonly TypeChoice[]; value: string | null; onPick: (id: string | null) => void }) {
  const t = typeChoiceOf(types, value);
  const favs = types.filter((x) => x.favorite);
  const rest = types.filter((x) => !x.favorite);
  const row = (x: TypeChoice, close: () => void) => (
    <MenuRow
      key={x.id}
      on={x === t}
      label={x.name}
      data={x.id}
      {...(x.favorite ? { star: true, title: TR_COPY.favoriteRow(x.name) } : {})}
      onPick={() => {
        onPick(x.id);
        close();
      }}
    />
  );
  return (
    <Drop label={t ? t.name : value ? TR_COPY.accountType : TR_COPY.allAccountTypes} chosen={!!value} title={TR_COPY.accountTypeTip} control="account_type">
      {(close) => (
        <>
          <MenuRow
            on={!value}
            label={TR_COPY.allAccountTypes}
            data="all"
            onPick={() => {
              onPick(null);
              close();
            }}
          />
          {favs.length > 0 && (
            <div className="tr-mhd" role="presentation" title={TR_COPY.favoriteTip}>
              {TR_COPY.favorites}
            </div>
          )}
          {favs.map((x) => row(x, close))}
          {favs.length > 0 && rest.length > 0 && <div className="tr-msep" role="separator" />}
          {rest.map((x) => row(x, close))}
        </>
      )}
    </Drop>
  );
}
