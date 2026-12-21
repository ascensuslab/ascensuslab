// ED3 (2026-12-21, Bartolic: "must show an icon too of that body part"): the Body tab's sliders (the photo's and the
// video's) each wear a small standing figure with THAT part drawn in the accent — Head, Neck, Shoulders, Breasts, Waist,
// Butt / Hips, Arms, Thighs, Legs (and the video's Belly). One figure, one highlight; the rules live in lightbox.css (.v2-bp).
// Pure markup, no state.

import type { BodyValues } from "./v2/types";

/** the photo's keys, and the video's two that differ: its `hips` is the photo's `buttHips`; `belly` is the video's alone */
export type BodyPart = keyof BodyValues | "hips" | "belly";

/** the figure's parts in drawing order: the part's key, its shape (a circle / ellipse is filled when lit, a line is not) */
type Shape = { part: BodyPart; el: "circle" | "ellipse" | "path"; props: Record<string, string | number> };
const FIGURE: readonly Shape[] = [
  { part: "head", el: "circle", props: { cx: 12, cy: 3.4, r: 2.3 } },
  { part: "neck", el: "path", props: { d: "M12 5.8v2.2" } },
  { part: "shoulders", el: "path", props: { d: "M6.2 9.6Q12 6.6 17.8 9.6" } },
  { part: "breasts", el: "ellipse", props: { cx: 12, cy: 11.6, rx: 3.6, ry: 1.7 } },
  { part: "belly", el: "ellipse", props: { cx: 12, cy: 14.8, rx: 3, ry: 1.3 } },
  { part: "waist", el: "path", props: { d: "M8.9 13.6Q10.6 14.8 8.9 16M15.1 13.6Q13.4 14.8 15.1 16" } },
  { part: "buttHips", el: "ellipse", props: { cx: 12, cy: 17.7, rx: 4.5, ry: 1.8 } },
  { part: "arms", el: "path", props: { d: "M5.7 10.4L4.2 16.6M18.3 10.4L19.8 16.6" } },
  { part: "thighs", el: "path", props: { d: "M10.3 19.2L9.9 21.2M13.7 19.2L14.1 21.2" } },
  { part: "legs", el: "path", props: { d: "M9.9 21.2L9.6 23.5M14.1 21.2L14.4 23.5" } },
];

export function BodyPartIcon({ part: key }: { part: BodyPart }) {
  const part = key === "hips" ? "buttHips" : key;
  return (
    <svg className="v2-bp" viewBox="0 0 24 24" aria-hidden>
      {FIGURE.filter((s) => s.part !== "belly" || part === "belly").map((s) => {
        const cls = `${s.part === part ? "hl" : "fg"}${s.el === "path" ? "" : " f"}`;
        return s.el === "circle" ? (
          <circle key={s.part} className={cls} {...s.props} />
        ) : s.el === "ellipse" ? (
          <ellipse key={s.part} className={cls} {...s.props} />
        ) : (
          <path key={s.part} className={cls} {...s.props} />
        );
      })}
    </svg>
  );
}
