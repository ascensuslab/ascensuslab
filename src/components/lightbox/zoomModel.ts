// The Lightbox's zoom, pure: a scale and an offset (translate, then scale from the top-left corner), both in units of the
// picture's own frame (x = −0.5 = moved left by half its width).
// PZ3 (2026-12-22, Bartolic: "the image needs move not zoom inside the image"): the picture grows out of its frame and is
// moved freely over the room round it (the stage; its half of it in Side by side), so the offset is bounded by the room,
// not by the frame.

export type Zoom = { s: number; x: number; y: number };
/** a point, in frames from the frame's top-left corner (0..1 inside it) */
export type At = { x: number; y: number };
/** the edges of the room the picture may move in, in frames from the frame's top-left corner (l and t ≤ 0, r and b ≥ 1) */
export type Room = { l: number; t: number; r: number; b: number };

export const ZOOM_WHOLE: Zoom = { s: 1, x: 0, y: 0 };
export const ZOOM_MAX = 8;

const within = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The offset kept in reach, per axis (`lo`, `hi` = the room's edges): the picture's middle goes as far as an edge of the
 *  room, and a bigger picture as far as its own edge meets the room's middle or the frame's edge — so a good part of it
 *  always shows, and a zoom from home never slips under the pointer. The reach shrinks to nothing as the scale comes back
 *  to 1 (over 1.5 → 1): zooming out brings the picture home with no jump at the end. */
function bound(o: number, s: number, lo: number, hi: number): number {
  const near = Math.min(1, (s - 1) * 2);
  const mid = (lo + hi) / 2;
  const from = Math.min(lo, mid - s / 2, 1 - s / 2) - 0.5;
  const to = Math.max(hi, mid + s / 2, s / 2) - 0.5;
  return 0.5 + within(o + s / 2 - 0.5, from * near, to * near) - s / 2;
}

function clamp(z: Zoom, room: Room): Zoom {
  if (z.s <= 1) return ZOOM_WHOLE;
  return { s: z.s, x: bound(z.x, z.s, room.l, room.r), y: bound(z.y, z.s, room.t, room.b) };
}

/** zoom by `factor` around the point `p`: the spot under the pointer stays under it (a pointer beside the picture = the
 *  nearest spot on it) */
export function zoomAt(z: Zoom, factor: number, p: At, room: Room): Zoom {
  if (!Number.isFinite(factor) || factor <= 0) return z;
  const s = within(z.s * factor, 1, ZOOM_MAX);
  const k = s / z.s;
  const px = within(p.x, z.x, z.x + z.s);
  const py = within(p.y, z.y, z.y + z.s);
  return clamp({ s, x: px - (px - z.x) * k, y: py - (py - z.y) * k }, room);
}

/** move the zoomed picture by (dx, dy) frames */
export function panBy(z: Zoom, dx: number, dy: number, room: Room): Zoom {
  return z.s <= 1 ? z : clamp({ s: z.s, x: z.x + dx, y: z.y + dy }, room);
}

/** `k` of the way from one zoom to another; a spot that is at the same place in both stays there all along */
export function mixZoom(a: Zoom, b: Zoom, k: number): Zoom {
  return { s: a.s + (b.s - a.s) * k, x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
}

/** the same to the eye (under a tenth of a pixel on a 1000 px frame) */
export function closeZoom(a: Zoom, b: Zoom): boolean {
  return Math.abs(a.s - b.s) < 1e-4 && Math.abs(a.x - b.x) < 1e-4 && Math.abs(a.y - b.y) < 1e-4;
}

/** the zoom as a CSS transform on the frame-sized layer (translate % = of that layer = of the frame) */
export function transformOf(z: Zoom): string {
  return z.s > 1 ? `translate(${z.x * 100}%, ${z.y * 100}%) scale(${z.s})` : "";
}

type Wheel = { deltaY: number; deltaMode: number; wheelDeltaY?: number; ctrlKey: boolean; metaKey: boolean };

/** What a wheel event asks for: "pinch" (a trackpad's pinch, which Chrome sends as ctrl + wheel, or ctrl / ⌘ + a mouse
 *  wheel), "notch" (a plain mouse wheel) or "scroll" (a trackpad's two fingers). Chrome / Safari report a trackpad's
 *  wheelDeltaY as exactly −3 × deltaY; a mouse wheel's is not; Firefox's mouse wheel scrolls by lines. */
export function wheelKindOf(e: Wheel): "pinch" | "notch" | "scroll" {
  // before the mouse test: Chrome gives a pinch the wheelDeltaY of a mouse notch (±120), whatever its deltaY
  if (e.ctrlKey || e.metaKey) return "pinch";
  if (e.deltaMode !== 0) return "notch";
  return e.wheelDeltaY && e.wheelDeltaY !== -3 * e.deltaY ? "notch" : "scroll";
}

/** the zoom factor of one wheel event. A pinch follows the fingers (Chrome sends deltaY = −100 × ln(scale), a fraction);
 *  ctrl + a mouse wheel's notch (whole pixels, 100 or more) is held to 1.65×; a mouse notch is 1.1–1.5× however little or much the system says it scrolled. */
export function wheelFactorOf(e: Wheel): number {
  const px = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * 800 : e.deltaY;
  if (px === 0) return 1;
  if (wheelKindOf(e) === "pinch") return Math.exp(-(Number.isInteger(px) ? within(px, -50, 50) : px) * 0.01);
  return Math.exp(-Math.sign(px) * within(Math.abs(px), 40, 160) * 0.0025);
}
