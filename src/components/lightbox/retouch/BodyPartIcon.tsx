"use client";

// ED3 (2026-12-21, Bartolic: "must show an icon too of that body part"; "skeleton looks horrible" about the first, stick-figure
// try): the Body tab's sliders (the photo's and the video's) each wear a small SOLID standing figure with THAT part tinted in the
// accent — Head, Neck, Shoulders, Breasts, Waist, Butt / Hips, Arms, Thighs, Legs (and the video's Belly). One silhouette, one
// lit region (clipped to the silhouette, so it follows its outline); the rules live in lightbox.css (.v2-bp). No state.

import { useId } from "react";
import type { BodyValues } from "./v2/types";

/** the photo's keys, and the video's two that differ: its `hips` is the photo's `buttHips`; `belly` is the video's alone */
export type BodyPart = keyof BodyValues | "hips" | "belly";

/** the figure: a standing front view in fashion-sketch proportions (head about a sixth of the height, legs about 42 %),
 *  arms down a little away from a soft hourglass torso; the left half mirrored. The head is its own ellipse, drawn over. */
const SILHOUETTE =
  "M11.1 4L11 5.3Q10.6 5.8 8.9 6Q7.3 6.2 6.8 7Q6.5 7.6 6.4 8.6L6 11L5.8 13.4Q5.7 14.6 6.3 14.7Q6.9 14.7 6.9 13.6L7 11.2L7.5 8.6Q7.7 10.1 8.6 11.2Q7.3 12.2 7.4 13.6Q7.5 15.5 8.2 18.4Q8.4 20 9 22.4L9 23.5L11 23.5L11 22.4Q10.6 20.5 11 18.4Q11.3 16 11.8 14.2Q12 13.9 12.2 14.2Q12.7 16 13 18.4Q13.4 20.5 13 22.4L13 23.5L15 23.5L15 22.4Q15.6 20 15.8 18.4Q16.5 15.5 16.6 13.6Q16.7 12.2 15.4 11.2Q16.3 10.1 16.5 8.6L17 11.2L17.1 13.6Q17.1 14.7 17.7 14.7Q18.3 14.6 18.2 13.4L18 11L17.6 8.6Q17.5 7.6 17.2 7Q16.7 6.2 15.1 6Q13.4 5.8 13 5.3L12.9 4Z";
const HEAD = { cx: 12, cy: 2.5, rx: 1.65, ry: 1.85 };

/** each part's lit region (the silhouette's clip keeps only what is body): rectangles in the figure's 24 × 24 box. The
 *  torso's bands start right of the arms (x 7.6), so the arms stay grey; Legs (longer / shorter) lights the whole leg,
 *  Thighs its upper half. */
const REGION: Readonly<Record<Exclude<BodyPart, "head" | "hips">, { x: number; y: number; w: number; h: number }[]>> = {
  neck: [{ x: 10.2, y: 4.2, w: 3.6, h: 1.7 }],
  shoulders: [{ x: 3, y: 5.5, w: 18, h: 2.6 }],
  breasts: [{ x: 7.7, y: 8.2, w: 8.6, h: 2.5 }],
  waist: [{ x: 7.6, y: 10.5, w: 8.8, h: 1.6 }],
  belly: [{ x: 8.6, y: 11.2, w: 6.8, h: 1.9 }],
  buttHips: [{ x: 7.1, y: 12, w: 9.8, h: 2.8 }],
  arms: [
    { x: 3, y: 7.2, w: 4.4, h: 8 },
    { x: 16.6, y: 7.2, w: 4.4, h: 8 },
  ],
  thighs: [{ x: 6, y: 14, w: 12, h: 4.6 }],
  legs: [{ x: 6, y: 14, w: 12, h: 10 }],
};

export function BodyPartIcon({ part: key }: { part: BodyPart }) {
  const id = useId();
  const part = key === "hips" ? "buttHips" : key;
  const lit = part === "head" ? null : REGION[part];
  return (
    <svg className="v2-bp" viewBox="0 0 24 24" aria-hidden>
      <defs>
        <clipPath id={`${id}-sil`}>
          <path d={SILHOUETTE} />
        </clipPath>
      </defs>
      {/* the figure at one opacity (a group: where the head meets the neck it does not darken) */}
      <g className="sil">
        <path d={SILHOUETTE} />
        <ellipse {...HEAD} />
      </g>
      {part === "head" && <ellipse className="lit" {...HEAD} />}
      {lit && (
        <g clipPath={`url(#${id}-sil)`}>
          {lit.map((r, i) => (
            <rect key={i} className="lit" x={r.x} y={r.y} width={r.w} height={r.h} />
          ))}
        </g>
      )}
    </svg>
  );
}
