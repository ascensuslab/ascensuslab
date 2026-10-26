"use client";

// The floating view control (VT2, 2026-10-25 — designer round 11, design/handoff-view-tools-2026-10-25/CHANGES.md §2 + §4;
// ViewTools.dc.html / ViewTools-States.dc.html; opus5-changes/2026-10-25-view-tools/BRIEF.md). Daniel: "put the + − and
// the different views of the content on the bottom right instead but like it's floating … so then the search bar is
// always on the same spot on the top." The page's view tools left the header; they float here.
//   - Where: fixed to the viewport, right 16 / bottom 16, z 25 (the phone: right 12 / bottom 76, above the 64 px tab bar) —
//     above the content and the strips, under popovers and sheets (z 30) and the lightbox (z 40). It belongs to the page:
//     useViewTools(node) puts the page's control in the shell's layer while the page is mounted (the strip's old
//     useStripTools pattern — the setter in its own context, so the page never re-renders from the slot); pages without
//     view tools put nothing and none is drawn.
//   - The surface: one Hairline glass object — radius 6, padding 2, the glass on a child span (--m-panel, blur 30
//     saturate 1.8, the --m-edge-2 ring + --m-float-sh); desktop 36 high (buttons 32, radius 4; the divider 1 × 16
//     --m-edge-2, margin 0 3px), the phone 48 high (buttons 44; the divider 1 × 20). Buttons: rest transparent · hover
//     --m-sel · pressed --m-press · keyboard focus the 1.5 px --m-ink inset ring · the ends of a range at .35,
//     aria-disabled. `background-color 120ms ease-out`.
//   - The parts: ShapeZoomTools (shape · | · − · +), CycleTool (History's List / Board / Strips glyph, one button that
//     cycles), FilterTool (the Filter, with its count badge — the phone's sheet; VT3: the desktop Feed's too, its popover
//     opening above the control) and SoundTool (Daniel's change B: the app's ONE volume,
//     src/lib/ui/volume.ts — the speaker at the right end after a divider; a click mutes / unmutes; hover (desktop) or a
//     long press (the phone) opens the slider popover above it: 36 × 120 ◆, the popup glass, radius 8, the level "30 %",
//     a vertical slider 0–100, the mute glyph at its foot; the wheel over the button and ← → ↑ ↓ step 5 %; Esc and leave
//     close it).
//   - Hidden and moved (CSS, hairline.css "the floating view control"): not rendered (display:none — the glass above
//     would blur it through) while a layer in VT_HIDE_UNDER is open (the lightbox, a sheet, the Copy / Recreate sheet,
//     the Library window, Search, the palette, a dialog); the phone also hides it in Select mode and under an action bar;
//     a toast up on the phone steps it to bottom 132 over 120 ms; on the desktop the toasts sit above it (bottom 68).
//     It stays under the popovers that drop from the top (Filter, the account menu) and in Select mode on the desktop.
// ViewToolsView / the parts are pure markup (the goldens render them); SoundTool holds its popover's state only.

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useHold } from "@/lib/ui/useHold";
import { audibleOf, percentOf, setVolumeLevel, stepVolume, toggleVolumeMuted, useAppVolume } from "@/lib/ui/volume";

/** Every string of the control (the header's old titles, CHANGES §2 "Copy"; the sound's, the brief §3). */
export const VT_COPY = {
  group: "View",
  rowsTip: "Rows · switch to squares",
  squaresTip: "Squares · switch to rows",
  smaller: "Smaller",
  bigger: "Bigger",
  filter: "Filter",
  filterOn: (n: number) => `Filter · ${n} on`,
  sound: (pct: number) => `Sound · ${pct} %`,
  muted: "Muted",
  level: (pct: number) => `${pct} %`,
  volume: "Volume",
  mute: "Mute",
  unmute: "Unmute",
} as const;

/** The glyph paths (CHANGES §2 "Glyph paths", unchanged from the header's; the speaker pair = trending's SPEAKER_PATH). */
export const VT_ICON = {
  rows: "M3 5h5v6H3z M10 5h11v6H10z M3 13h10v6H3z M15 13h6v6h-6z",
  squares: "M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M13 13h7v7h-7z",
  minus: "M5 12h14",
  plus: "M12 5v14 M5 12h14",
  filter: "M4 6h16 M7 12h10 M10 18h4",
  soundOn: "M4 9.5h4l5-4v13l-5-4H4z M16.5 9a4 4 0 0 1 0 6 M19 6.5a7.5 7.5 0 0 1 0 11",
  soundOff: "M4 9.5h4l5-4v13l-5-4H4z M17 9.5l5 5 M22 9.5l-5 5",
} as const;

/** The layers the control is never drawn under (CHANGES §2 "Hidden and moved"): the lightbox (desktop · phone), every
 *  sheet (the shell's — the phone's Filter sheet, Saved's folders —, Trending's Copy and Recreate sheets), the Library
 *  window, the phone's full-screen Search, the ⌘K palette, the dialogs. hairline.css carries one `:has()` rule per entry
 *  (the shell golden checks they agree). */
export const VT_HIDE_UNDER = [".lb-root", ".plb-root", ".hl-sheet", ".cs-sheet", ".cs-phone", ".lib-root", ".hl-psearch", ".hl-pal", ".ch-dlg-ov", ".rs-modal-ov"] as const;

// ── the slot ──
const SetCtx = createContext<(n: ReactNode) => void>(() => {});
const NodeCtx = createContext<ReactNode>(null);

/** Put `node` (a ViewToolsView) in the shell's floating layer while the calling page is mounted. */
export function useViewTools(node: ReactNode): void {
  const set = useContext(SetCtx);
  useEffect(() => {
    set(node);
  }, [node, set]);
  useEffect(() => () => set(null), [set]);
}

export function ViewToolsProvider({ children }: { children: ReactNode }) {
  const [node, setNode] = useState<ReactNode>(null);
  return (
    <SetCtx.Provider value={setNode}>
      <NodeCtx.Provider value={node}>{children}</NodeCtx.Provider>
    </SetCtx.Provider>
  );
}

/** The shell's layer: the page's control, fixed bottom-right (nothing when the page has none). */
export function ViewToolsLayer() {
  const node = useContext(NodeCtx);
  if (!node) return null;
  return (
    <div className="vt-float" data-vt-float>
      {node}
    </div>
  );
}

// ── the parts ──
function Glyph({ d, size, sw }: { d: string; size: number; sw: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** The surface: role group "View", the glass on a child span; `phone` = the 48 px size. */
export function ViewToolsView({ phone = false, children }: { phone?: boolean; children: ReactNode }) {
  return (
    <div className={`vt${phone ? " ph" : ""}`} role="group" aria-label={VT_COPY.group}>
      <span className="vt-glass" aria-hidden="true" />
      {children}
    </div>
  );
}

export function VtDivider() {
  return <span className="vt-div" aria-hidden="true" />;
}

/** One button: the glyph is the state; `off` = the end of a range (.35, aria-disabled, no click). */
export function VtButton({ d, size, sw, label, off = false, onClick, tool, badge, expanded }: {
  d: string;
  size: number;
  sw: number;
  label: string;
  off?: boolean;
  /** VT3: the click (its event — the Feed's Filter places its popover from the control's rect) */
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  /** data-tool (the walks' handle) */
  tool: string;
  /** the Filter's count (16 × 16, --m-btn; VT3: 14 × 14 at the 32 px button's corner on the desktop) */
  badge?: number;
  expanded?: boolean;
}) {
  return (
    <button
      type="button"
      className={`vt-b${off ? " off" : ""}`}
      aria-label={label}
      title={label}
      aria-disabled={off || undefined}
      aria-expanded={expanded}
      data-tool={tool}
      onClick={off ? undefined : onClick}
    >
      <Glyph d={d} size={size} sw={sw} />
      {badge ? <span className="vt-bdg">{badge}</span> : null}
    </button>
  );
}

/** shape · | · − · + (Feed, Saved, Characters, a character's page, Trending); the phone: the shape alone. */
export function ShapeZoomTools({ phone = false, square, onShape, onSmaller, onBigger, atMin = false, atMax = false }: {
  phone?: boolean;
  square: boolean;
  onShape: () => void;
  onSmaller?: () => void;
  onBigger?: () => void;
  atMin?: boolean;
  atMax?: boolean;
}) {
  const big = phone ? 20 : 17;
  const small = phone ? 18 : 15;
  const shape = <VtButton d={square ? VT_ICON.squares : VT_ICON.rows} size={big} sw={1.6} label={square ? VT_COPY.squaresTip : VT_COPY.rowsTip} onClick={onShape} tool="shape" />;
  // open point 2 (the brief): no − / + on the phone
  if (phone || !onSmaller || !onBigger) return shape;
  return (
    <>
      {shape}
      <VtDivider />
      <VtButton d={VT_ICON.minus} size={small} sw={2} label={VT_COPY.smaller} off={atMin} onClick={onSmaller} tool="smaller" />
      <VtButton d={VT_ICON.plus} size={small} sw={2} label={VT_COPY.bigger} off={atMax} onClick={onBigger} tool="bigger" />
    </>
  );
}

/** History's one cycling glyph (open point 3: kept) — `d` its current view's glyph, `label` "List · click for Board". */
export function CycleTool({ phone = false, d, label, onCycle, view }: { phone?: boolean; d: string; label: string; onCycle: () => void; view: string }) {
  return (
    <span className="vt-cyc" data-layout-btn={view}>
      <VtButton d={d} size={phone ? 20 : 17} sw={1.6} label={label} onClick={onCycle} tool="layout" />
    </span>
  );
}

/** The Filter (the phone: it opens the page's sheet; VT3 — Daniel 2026-10-26 "put the filter also in the bottom right like
 *  the + − sound and view" — the desktop Feed: its popover above the control); `count` = the filters that differ from the
 *  defaults. The 19 px glyph on both sizes (its three bars read as wide as the 17 px shape glyph's rows). */
export function FilterTool({ count = 0, open = false, onFilter }: { count?: number; open?: boolean; onFilter: (e: React.MouseEvent<HTMLButtonElement>) => void }) {
  return <VtButton d={VT_ICON.filter} size={19} sw={1.8} label={count ? VT_COPY.filterOn(count) : VT_COPY.filter} onClick={onFilter} tool="filter" badge={count} expanded={open} />;
}

/** the hover popover closes this long after the pointer leaves the button and the popover (the gap between them) */
const HOVER_CLOSE_MS = 160;

/** The sound button (Daniel's change B) + its slider popover. Reads and writes the app's one volume. */
export function SoundTool({ phone = false, initialOpen = false }: { phone?: boolean; initialOpen?: boolean }) {
  const v = useAppVolume();
  const heard = audibleOf(v);
  const pct = percentOf(v.level);
  const label = heard ? VT_COPY.sound(pct) : VT_COPY.muted;
  const [open, setOpen] = useState(initialOpen);
  const wrap = useRef<HTMLSpanElement | null>(null);
  const track = useRef<HTMLSpanElement | null>(null);
  const dragging = useRef(false);
  const closeT = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelClose = () => {
    if (closeT.current) clearTimeout(closeT.current);
    closeT.current = null;
  };
  const closeSoon = () => {
    cancelClose();
    closeT.current = setTimeout(() => {
      if (!dragging.current) setOpen(false);
    }, HOVER_CLOSE_MS);
  };
  useEffect(() => () => cancelClose(), []);
  // the phone: a tap outside closes it; Esc everywhere
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);
  // a long press opens it on the phone (the click after the hold is swallowed — no mute)
  const hold = useHold(phone ? () => setOpen(true) : null);
  const levelAt = (clientY: number) => {
    // the rail runs 6 px in from both ends of the track (the knob's half)
    const r = track.current?.getBoundingClientRect();
    if (!r || r.height <= 12) return;
    setVolumeLevel(1 - (clientY - r.top - 6) / (r.height - 12));
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowUp" || e.key === "ArrowRight") {
      e.preventDefault();
      stepVolume(1);
    } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
      e.preventDefault();
      stepVolume(-1);
    }
  };
  return (
    <span
      ref={wrap}
      className="vt-snd"
      data-sound={heard ? "on" : "off"}
      onMouseEnter={
        phone
          ? undefined
          : () => {
              cancelClose();
              setOpen(true);
            }
      }
      onMouseLeave={phone ? undefined : closeSoon}
    >
      <button
        type="button"
        className="vt-b"
        aria-label={label}
        title={open ? undefined : label}
        aria-pressed={!heard}
        data-tool="sound"
        onClick={() => toggleVolumeMuted()}
        onKeyDown={keys}
        onWheel={(e) => {
          if (e.deltaY !== 0) stepVolume(e.deltaY < 0 ? 1 : -1);
        }}
        {...hold}
      >
        <Glyph d={heard ? VT_ICON.soundOn : VT_ICON.soundOff} size={phone ? 20 : 17} sw={1.7} />
      </button>
      {open && (
        <span className="vt-vol" data-vol-pop>
          <span className="pct" data-vol-level>
            {VT_COPY.level(heard ? pct : 0)}
          </span>
          <span
            ref={track}
            className="trk"
            role="slider"
            tabIndex={0}
            aria-label={VT_COPY.volume}
            aria-orientation="vertical"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={heard ? pct : 0}
            aria-valuetext={heard ? VT_COPY.level(pct) : VT_COPY.muted}
            data-vol-slider
            onKeyDown={keys}
            onPointerDown={(e) => {
              dragging.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
              levelAt(e.clientY);
            }}
            onPointerMove={(e) => {
              if (dragging.current) levelAt(e.clientY);
            }}
            onPointerUp={(e) => {
              dragging.current = false;
              if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
            }}
            onPointerCancel={() => {
              dragging.current = false;
            }}
          >
            <span className="fill" style={{ height: `calc((100% - 12px) * ${heard ? pct / 100 : 0})` }} />
            <span className="knob" style={{ bottom: `calc((100% - 12px) * ${heard ? pct / 100 : 0})` }} />
          </span>
          <button type="button" className="mute" aria-label={heard ? VT_COPY.mute : VT_COPY.unmute} title={heard ? VT_COPY.mute : VT_COPY.unmute} onClick={() => toggleVolumeMuted()} data-vol-mute>
            <Glyph d={VT_ICON.soundOff} size={14} sw={1.8} />
          </button>
        </span>
      )}
    </span>
  );
}
