// OP8 (2026-12-07, D0): the ambient's still, blurred ONCE (Ambient.tsx AmbientLayer) instead of by the compositor on
// every frame. Pure: the canvas's scale, the filter at that scale, background-size:cover's rectangle.

/** how many CSS pixels one canvas pixel covers: the blur's radius / 20 (80 px → 4, 60 px → 3), at least 1. A blur that
 *  wide leaves nothing finer than a few pixels, so the stretched canvas is the same picture at 1/16 of the pixels. */
export function bakeScale(filter: string): number {
  const m = /blur\(\s*([\d.]+)px\s*\)/.exec(filter);
  const r = m ? Number(m[1]) : 0;
  return r > 0 ? Math.max(1, Math.floor(r / 20)) : 1;
}

/** the CSS filter for the canvas: every blur radius divided by the scale; saturate / brightness unchanged */
export function bakedFilter(filter: string, scale: number): string {
  const f = filter.trim() || "none";
  return f.replace(/blur\(\s*([\d.]+)px\s*\)/g, (_, n: string) => `blur(${Number(n) / scale}px)`);
}

/** background-size: cover + background-position: center, as a rectangle in the box */
export function coverRect(iw: number, ih: number, w: number, h: number): { x: number; y: number; w: number; h: number } {
  const k = Math.max(w / iw, h / ih);
  const dw = iw * k;
  const dh = ih * k;
  return { x: (w - dw) / 2, y: (h - dh) / 2, w: dw, h: dh };
}
