// PZ1 · the Lightbox picture's zoom, pure: a scale and an offset (translate, then scale from the top-left corner), kept
// so the picture always covers its box — never smaller than whole, never dragged off an edge.

export type Zoom = { s: number; x: number; y: number };
export type Box = { w: number; h: number };

export const ZOOM_WHOLE: Zoom = { s: 1, x: 0, y: 0 };
export const ZOOM_MAX = 8;

/** the offset kept inside the box: at scale s the picture spans w·s, so x lies in [w − w·s, 0] */
function clamp(z: Zoom, b: Box): Zoom {
  if (z.s <= 1) return ZOOM_WHOLE;
  const x = Math.min(0, Math.max(b.w - b.w * z.s, z.x));
  const y = Math.min(0, Math.max(b.h - b.h * z.s, z.y));
  return { s: z.s, x, y };
}

/** zoom by `factor` around the point `p` (in the box): the spot under the cursor stays under it */
export function zoomAt(z: Zoom, factor: number, p: { x: number; y: number }, b: Box): Zoom {
  if (!Number.isFinite(factor) || factor <= 0) return z;
  const s = Math.min(ZOOM_MAX, Math.max(1, z.s * factor));
  const k = s / z.s;
  return clamp({ s, x: p.x - (p.x - z.x) * k, y: p.y - (p.y - z.y) * k }, b);
}

/** move the zoomed picture by (dx, dy) pixels */
export function panBy(z: Zoom, dx: number, dy: number, b: Box): Zoom {
  return z.s <= 1 ? z : clamp({ s: z.s, x: z.x + dx, y: z.y + dy }, b);
}
