// MO1 (2026-12-23): the app's small movements — the numbers and the decisions, without a DOM (scripts/motion-golden.mts).
// What enters is CSS (src/app/motion.css); what leaves, the sliding pill, the press and the first tick are
// src/components/ui/MotionLayer.tsx. The rule (Daniel: "everything needs to be instant"): the state changes at once,
// the movement only accompanies it — nothing waits for it, nothing lasts more than MAX_MS, nothing moves on arrival.

export const MAX_MS = 300;

export const EASE = {
  expo: "cubic-bezier(0.16,1,0.3,1)",
  emph: "cubic-bezier(0.32,0.72,0,1)",
  in: "cubic-bezier(0.4,0,1,1)",
} as const;

/** how long each thing takes to leave / slide / press (the entries' twins are the --mo-* of motion.css) */
export const MS = { menuOut: 140, winOut: 150, sheetOut: 200, barOut: 180, toastOut: 200, pill: 220, press: 90, release: 160, tick: 280 } as const;

/** what leaves softly, by kind. Only the node React removes is looked at, never what is inside it. */
export const LEAVES: readonly { kind: Leaving; sel: string }[] = [
  { kind: "none", sel: ".ui-tip,.st-tip,.pg-help-tip,.ml-tip,.pt-pop" }, // hover tips: gone at once
  { kind: "window", sel: ".rs-modal-ov,.ch-dlg-ov,.bp-ov,.hb-dlg-ov" },
  { kind: "window", sel: ".hl-pal" },
  { kind: "sheet", sel: ".hl-sheet" },
  { kind: "scrim", sel: ".hl-scrim,.hl-sheet-scrim" },
  { kind: "bar", sel: ".hl-abar.tr-abar" },
  { kind: "toast", sel: ".rs-toast,.rs-toasthost" },
  { kind: "menu", sel: ".hl-pop" },
];
export type Leaving = "none" | "menu" | "window" | "sheet" | "scrim" | "bar" | "toast";

export const leavingOf = (matches: (sel: string) => boolean): Leaving => LEAVES.find((l) => matches(l.sel))?.kind ?? "none";

/** the single-choice rows whose chosen background (or underline) slides */
export const SEGS =
  ".bp-seg,.pg-seg,.pg-vseg,.tr-seg,.co-seg,.cs-seg,.hb-seg,.ape-tabs,.ch-seg,.ch-viewseg,.cv-engines,.lb-seg,.hl-seg,.hl-segc,.st-seg,.v2-tabs,.vp-tabs,.tr-sg,.fd-filter .seg,.flt .seg,.hl-nav";

/** Slide from the option that was chosen to the one that is — only when exactly one was and exactly one is, and it changed
 *  (a multiple-choice row has no pill to move). */
export function pillMove<T>(before: readonly T[], now: readonly T[]): { from: T; to: T } | null {
  return before.length === 1 && now.length === 1 && before[0] !== now[0] ? { from: before[0], to: now[0] } : null;
}

export type Box = { left: number; top: number; width: number; height: number };

/** Where a menu grows from: the point pressed (or the focused button), as % of the menu, and the side it comes from. */
export function growFrom(menu: Box, at: { x: number; y: number } | null): { ox: number; oy: number; dy: number } {
  if (!at || menu.width <= 0 || menu.height <= 0) return { ox: 50, oy: 0, dy: -6 };
  const ox = Math.round(Math.max(0, Math.min(100, ((at.x - menu.left) / menu.width) * 100)));
  const up = at.y > menu.top + menu.height / 2;
  return { ox, oy: up ? 100 : 0, dy: up ? 6 : -6 };
}

/** A press is shown on a button, not on a picture or a whole row: no taller than a phone's action button, no wider than
 *  its bar; never on what opens a menu (the menu is the answer) nor on a tab (the pill is). */
export const pressable = (b: { width: number; height: number; opens: boolean; tab: boolean; disabled: boolean }): boolean =>
  !b.opens && !b.tab && !b.disabled && b.width > 0 && b.width <= 380 && b.height > 0 && b.height <= 56;

/** How far a pressed button draws in: 4 %, but never more than 1 px a side. The browser drops a click whose release falls
 *  outside the button, so on a wide one 4 % (up to 7 px a side) lost the clicks made near its edges. */
export const pressScale = (width: number): number => Math.max(0.96, 1 - 2 / width);
