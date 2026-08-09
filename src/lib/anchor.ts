// ONE anchored-popover placement (ADDENDUM-12 §12) — replaces the six
// hand-computed position:fixed sites that each had different clamp math.
// Give it the trigger's rect; get a fixed-position style clamped into the
// viewport with a small margin.

import type { CSSProperties } from "react";

export function anchorStyle(rect: DOMRect, opts?: {
  width?: number;      // popover width used for right-edge clamping
  height?: number;     // estimated height for bottom-edge flipping
  margin?: number;     // viewport margin (default 8)
  align?: "left" | "right";
}): CSSProperties {
  const m = opts?.margin ?? 8;
  const w = opts?.width ?? 260;
  const h = opts?.height ?? 320;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  let left = opts?.align === "right" ? rect.right - w : rect.left;
  left = Math.max(m, Math.min(left, vw - w - m));

  let top = rect.bottom + 6;
  if (top + h > vh - m && rect.top - 6 - h > m) top = rect.top - 6 - h; // flip above
  top = Math.max(m, Math.min(top, vh - m));

  return { position: "fixed", left, top, zIndex: 40 };
}
