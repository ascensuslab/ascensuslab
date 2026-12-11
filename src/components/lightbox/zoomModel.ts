// PZ1 · the Lightbox picture's zoom, pure: a scale and an offset (translate, then scale from the top-left corner), kept
// so the picture always covers its box — never smaller than whole, never dragged off an edge.
// PZ2 · the offset is a FRACTION of the box (x = −0.5 = moved left by half the box's width), so one zoom can be shared by
// boxes of different sizes: Side by side and the Compare grid zoom and pan every picture the same (ZoomBox `zoom`).

export type Zoom = { s: number; x: number; y: number };
/** a point in the box, as fractions of its width and height (0..1) */
export type At = { x: number; y: number };

export const ZOOM_WHOLE: Zoom = { s: 1, x: 0, y: 0 };
export const ZOOM_MAX = 8;

/** the offset kept inside the box: at scale s the picture spans s boxes, so x lies in [1 − s, 0] */
function clamp(z: Zoom): Zoom {
  if (z.s <= 1) return ZOOM_WHOLE;
  const x = Math.min(0, Math.max(1 - z.s, z.x));
  const y = Math.min(0, Math.max(1 - z.s, z.y));
  return { s: z.s, x, y };
}

/** zoom by `factor` around the point `p` (fractions of the box): the spot under the cursor stays under it */
export function zoomAt(z: Zoom, factor: number, p: At): Zoom {
  if (!Number.isFinite(factor) || factor <= 0) return z;
  const s = Math.min(ZOOM_MAX, Math.max(1, z.s * factor));
  const k = s / z.s;
  return clamp({ s, x: p.x - (p.x - z.x) * k, y: p.y - (p.y - z.y) * k });
}

/** move the zoomed picture by (dx, dy) fractions of the box */
export function panBy(z: Zoom, dx: number, dy: number): Zoom {
  return z.s <= 1 ? z : clamp({ s: z.s, x: z.x + dx, y: z.y + dy });
}

/** the zoom as a CSS transform on the box-sized inner layer (translate % = of that layer = of the box) */
export function transformOf(z: Zoom): string | undefined {
  return z.s > 1 ? `translate(${z.x * 100}%, ${z.y * 100}%) scale(${z.s})` : undefined;
}

/** a wheel event from a mouse wheel (zooms) rather than a trackpad's two-finger scroll (moves). Chrome / Safari report a
 *  trackpad's wheelDeltaY as exactly −3 × deltaY; a wheel's notch is not; Firefox's mouse wheel scrolls by lines. */
export function isMouseWheel(e: { deltaY: number; deltaMode: number; wheelDeltaY?: number }): boolean {
  if (e.deltaMode !== 0) return true;
  const wd = e.wheelDeltaY;
  if (!wd) return false;
  return wd !== -3 * e.deltaY;
}

/** the zoom factor of one wheel event: a pinch sends many small deltas (0.01 per pixel), a mouse wheel's notch ~100 px
 *  (or 3 lines) — ~1.28× per notch */
export function wheelFactorOf(deltaY: number, deltaMode: number, mouse: boolean): number {
  const px = deltaMode === 1 ? deltaY * 33 : deltaMode === 2 ? deltaY * 800 : deltaY;
  return Math.exp(-px * (mouse ? 0.0025 : 0.01));
}
