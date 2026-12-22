// PZ3 · a zoom in motion: where it is going, and where it is drawn on this frame. Kept outside React so a pinch or a drag
// moves the picture on the very next frame, with no render. A pinch, a two-finger scroll and a drag are drawn as they
// come; a mouse wheel's notch and the way home glide (`ease`, ms).
import { closeZoom, mixZoom, ZOOM_WHOLE, type Zoom } from "@/components/lightbox/zoomModel";

export type ZoomMotion = {
  /** where it is going: what the next gesture starts from */
  goal: () => Zoom;
  to: (z: Zoom, ease?: number) => void;
  /** called on every frame drawn; returns the way to stop */
  watch: (draw: (z: Zoom) => void) => () => void;
};

export function zoomMotion(): ZoomMotion {
  let shown = ZOOM_WHOLE;
  let goal = ZOOM_WHOLE;
  let glide = 0;
  let frame = 0;
  let last = 0;
  const draws = new Set<(z: Zoom) => void>();
  const tick = (now: number) => {
    // a long gap (a busy page) counts as one slow frame, so a glide never jumps
    const dt = Math.min(40, Math.max(0, now - last));
    last = now;
    const next = glide > 0 ? mixZoom(shown, goal, 1 - Math.exp(-dt / glide)) : goal;
    shown = closeZoom(next, goal) ? goal : next;
    frame = shown === goal || !draws.size ? 0 : requestAnimationFrame(tick);
    draws.forEach((draw) => draw(shown));
  };
  return {
    goal: () => goal,
    to: (z, ease = 0) => {
      if (z === goal) return;
      goal = z;
      glide = ease;
      if (frame) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    },
    watch: (draw) => {
      draws.add(draw);
      return () => void draws.delete(draw);
    },
  };
}
