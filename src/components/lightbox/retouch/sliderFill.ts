// The filled piece of an editor's slider (DV1, 2026-12-22): from the slider's rest (0, or the left end where it has no
// minus side) to its knob, as the two ends the track's ink runs between (`.v2-slider input`, lightbox.css).

import type { CSSProperties } from "react";

export function sliderFill(value: number, min = -100, max = 100): CSSProperties {
  const pct = (v: number) => Math.round(((Math.max(min, Math.min(max, v)) - min) / Math.max(1e-6, max - min)) * 1000) / 10;
  const rest = pct(Math.max(min, Math.min(max, 0)));
  const at = pct(value);
  return { "--a": `${Math.min(rest, at)}%`, "--b": `${Math.max(rest, at)}%` } as CSSProperties;
}
