"use client";

// Trending's filter controls (round 9, slice H1, 2026-10-14 — design/handoff-trending-2026-10-14/CHANGES.md §1 "Header
// row 2: the filter row", §3 Sound, §6 / §7 their rows, §8 "The filter sheet"; Trending.dc.html / P-Trending.dc.html's
// values verbatim). The round 7 popover is gone: the row is in the open (the page's second header row, not glass).
//   Segmented   28 high, padding 2, radius 6, --m-sel; segments padding 0 10px, radius 4, gap 5; counts "· {n}" in
//               --m-mute 500, tabular. On --m-glass-3 + 0 1px 2px rgba(0,0,0,.15), 600; off --m-mute, 500.
//   Read captions  padding 0 10px 0 8px, radius 6, the 13 px three-line glyph. On --m-glass-3 + the ring and the small
//               shadow, 600 --m-ink; off transparent, the --m-edge-2 ring, 500 --m-mute.
//   Dropdowns   padding 0 8px 0 9px, radius 6, the --m-edge-2 ring, the 9 px chevron; a value chosen → --m-glass-3, 600.
//               Their menus are not drawn: the existing Hairline popover menu (AnchoredPop — plan, call 4), portalled to
//               <body> (a popup never sits inside an element with its own blur).
//   Sound       28 × 28, radius 6 (§3): off = the --m-edge-2 ring + the speaker with an ×; on = --m-glass-3, the 1.5 px
//               --m-ink ring, two waves. Tooltip "Sound on hover · off|on".
//   Select      padding 0 11px 0 9px, the 13 px checkbox glyph; on = --m-glass-3 + the 1.5 px --m-ink ring, 600 (H3).
//   Count       min-width 64, right-aligned, 12.5 px --m-mute, tabular.
// The phone (§8): the filter stays a sheet (tall, top 56): Type, Region, Status and Network as 36 high segmented controls;
// Character as 44 high chips with 28 px round avatars; Tags and Added by as 36 high chips; Read captions as a 48 high row
// with a 22 px tick square and its sub-line; the header shows the live count. Controls apply at once.

import { useEffect, useRef, useState, type ReactNode } from "react";
import AnchoredPop from "@/components/workflows/editor/AnchoredPop";
import { PLATFORM_NAME, PLATFORM_PATH, SPEAKER_PATH, TR_COPY, type OurCharacter, type Platform } from "@/components/trending/trendingModel";

export type SegOpt = { key: string; label?: string; icon?: string; count?: number | null; aria?: string };

const CHEVRON = "M6 9l6 6 6-6";
const CAPTIONS = "M4 6h16 M4 11h16 M4 16h10";
const SELECT = "M4 4h16v16H4z M8.5 12.5l2.5 2.5 4.5-5";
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
export const regionOpts = (codes: readonly string[]): SegOpt[] => [{ key: "all", label: TR_COPY.all, aria: TR_COPY.allRegions }, ...codes.map((c) => ({ key: c, label: c, aria: c }))];

export function CaptionsToggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button type="button" className={`tr-cap${on ? " on" : ""}`} aria-pressed={on} data-control="captions" onClick={onToggle}>
      <Glyph d={CAPTIONS} size={13} />
      {TR_COPY.readCaptions}
    </button>
  );
}

/** a dropdown button + its Hairline popover menu (the menus are not drawn — CHANGES §10 "Menus not drawn") */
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
export function MenuRow({ on, avatar, label, onPick, data }: { on: boolean; avatar?: string | null; label: string; onPick: () => void; data?: string }) {
  return (
    <button type="button" role="menuitemcheckbox" aria-checked={on} className={on ? "on" : undefined} data-row={data} onClick={onPick}>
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

export function SoundButton({ on, onToggle, phone = false }: { on: boolean; onToggle: () => void; phone?: boolean }) {
  const label = phone ? TR_COPY.soundPhone(on) : TR_COPY.sound(on);
  return (
    <button type="button" className={`tr-sound${on ? " on" : ""}${phone ? " ph" : ""}`} aria-label={label} title={phone ? undefined : label} aria-pressed={on} data-control="sound" onClick={onToggle}>
      <span className="v">
        <Glyph d={on ? SPEAKER_PATH.on : SPEAKER_PATH.off} size={phone ? 17 : 15} sw={1.8} />
      </span>
    </button>
  );
}

/** Select (CHANGES §2): the mode's toggle — on = --m-glass-3 + the 1.5 px --m-ink ring, 600; clicking it again leaves the
 *  mode and clears the selection (the page's). The phone's 44 px text button reads `Done` in the mode (§8). Drawn by H1
 *  (`data-slice="h3"` kept as the marker its walk reads), wired by H3. */
export function SelectButton({ phone = false, on = false, onToggle }: { phone?: boolean; on?: boolean; onToggle?: () => void }) {
  return (
    <button type="button" className={`tr-select${phone ? " ph" : ""}${on ? " on" : ""}`} aria-pressed={on} data-slice="h3" data-control="select" onClick={onToggle}>
      {!phone && <Glyph d={SELECT} size={13} sw={2} />}
      {phone && on ? TR_COPY.selectDone : TR_COPY.select}
    </button>
  );
}

export function Count({ text }: { text: string }) {
  return (
    <span className="tr-count-r" data-control="count">
      {text}
    </span>
  );
}

// ── the phone's sheet (§8 "The filter sheet") ─────────────────────────────────────────────────────────────────────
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

export function CaptionsRow({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button type="button" className={`tr-scap${on ? " on" : ""}`} aria-pressed={on} data-control="captions" onClick={onToggle}>
      <span className="tx">
        {TR_COPY.readCaptions}
        <span className="sub">{TR_COPY.readCaptionsSub}</span>
      </span>
      <span className="tk">
        <Glyph d={TICK} size={12} sw={3.4} />
      </span>
    </button>
  );
}
