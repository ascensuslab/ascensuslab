"use client";

// ED3 (2026-12-21, Bartolic: "must show an icon too of that body part"; "it should just show one body part … make it sexy";
// then "i want it to be actually good looking attractive … something like these images, obviously more uniform", with three
// body-contour glyphs as the style): each Body slider (the photo's and the video's) wears ONE part of a woman's body, all ten
// drawn here for this app in one style: bold round-capped contour lines plus one filled piece (bikini, top, choker, chain,
// bangle, pump, hair) on a 48 grid. Colour = currentColor (lightbox.css .v2-bp: muted, the accent once the slider is moved).
// No state.

import type { BodyValues } from "./v2/types";

/** the photo's keys, and the video's two that differ: its `hips` is the photo's `buttHips`; `belly` is the video's alone */
export type BodyPart = keyof BodyValues | "hips" | "belly";

type Glyph = {
  /** filled shapes: the garment or the jewellery, the hair */
  fill: readonly string[];
  /** the body's contour lines (stroked, round caps) */
  line: readonly string[];
  /** a beaded line (a chain), drawn as round dots */
  beads?: readonly string[];
};

const ICONS: Readonly<Record<Exclude<BodyPart, "hips">, Glyph>> = {
  // long hair with a centre parting, lips, the neck
  head: {
    fill: [
      "M24 3.5C14 3.5 8.5 10.5 8.5 20C8.5 27 7.5 33 5 38C10 39.5 14 38.5 16.5 36.5V31C13.2 28 12.2 23.5 12.6 19C17 18 21 15.2 23.2 11.5C26 15.2 31 17.6 35.4 18.6C35.8 23.5 34.8 28 31.5 31V36.5C34 38.5 38 39.5 43 38C40.5 33 39.5 27 39.5 20C39.5 10.5 34 3.5 24 3.5Z",
      "M21.3 28.6C22.4 27.8 23.3 28.1 24 28.6C24.7 28.1 25.6 27.8 26.7 28.6C25.6 30.6 22.4 30.6 21.3 28.6Z",
    ],
    line: [
      "M16.5 31C19 34.6 21.5 36 24 36C26.5 36 29 34.6 31.5 31",
      "M20.6 35.6V45",
      "M27.4 35.6V45",
    ],
  },
  // jaw and lips, a long neck with a choker and a drop
  neck: {
    fill: [
      "M19.2 18.2C22 19.3 26 19.3 28.8 18.2V22.8C26 23.9 22 23.9 19.2 22.8Z",
      "M24 24.6C25.8 26.8 26.2 28.4 24 30.4C21.8 28.4 22.2 26.8 24 24.6Z",
      "M20.6 5.6C22 4.6 23.2 4.9 24 5.5C24.8 4.9 26 4.6 27.4 5.6C26 8.2 22 8.2 20.6 5.6Z",
    ],
    line: [
      "M14 3C14.6 9.2 18.6 13.6 24 14C29.4 13.6 33.4 9.2 34 3",
      "M19.2 12.4V31.6C19.2 35.6 16.6 38.4 12.2 40.2C9.4 41.4 7 42.8 5.4 45",
      "M28.8 12.4V31.6C28.8 35.6 31.4 38.4 35.8 40.2C38.6 41.4 41 42.8 42.6 45",
    ],
  },
  // bare sloping shoulders over a strapless sweetheart top
  shoulders: {
    fill: [
      "M12.6 35.4C15.4 33.4 19.6 33.2 24 36.2C28.4 33.2 32.6 33.4 35.4 35.4L35 46H13Z",
    ],
    line: [
      "M20.6 3V7.4C20.6 10.4 18.4 12 15 13.2C11.6 14.4 8.8 15.8 8 19.4C7.4 22.4 7.4 27 7.8 31.4C7.9 35.8 8.6 40.6 9.4 46",
      "M27.4 3V7.4C27.4 10.4 29.6 12 33 13.2C36.4 14.4 39.2 15.8 40 19.4C40.6 22.4 40.6 27 40.2 31.4C40.1 35.8 39.4 40.6 38.6 46",
      "M12.6 25C12.4 28.4 12.4 31.6 12.6 34.6",
      "M35.4 25C35.6 28.4 35.6 31.6 35.4 34.6",
    ],
  },
  // a triangle bikini top on its strings
  breasts: {
    fill: [
      "M13.6 15C10.2 19 6.4 24 5.6 29.2C11 31 18 31.4 23 30C20.4 25 17.4 20 13.6 15Z",
      "M34.4 15C37.8 19 41.6 24 42.4 29.2C37 31 30 31.4 25 30C27.6 25 30.6 20 34.4 15Z",
    ],
    line: [
      "M13.6 15.5L18.5 3",
      "M34.4 15.5L29.5 3",
      "M5.6 29.4L2 31.4",
      "M42.4 29.4L46 31.4",
      "M23 30.2H25",
      "M5 36C6 40 7.2 43 7.6 46",
      "M43 36C42 40 40.8 43 40.4 46",
    ],
  },
  // an hourglass waist, the navel, a bikini bottom
  waist: {
    fill: [
      "M8.6 34C15 36.2 33 36.2 39.4 34L40.2 38.3C33.5 39.5 28 42.5 25.6 46H22.4C20 42.5 14.5 39.5 7.8 38.3Z",
      "M24 22.6C24.8 22.6 25.2 23.6 25.2 24.6C25.2 25.6 24.8 26.6 24 26.6C23.2 26.6 22.8 25.6 22.8 24.6C22.8 23.6 23.2 22.6 24 22.6Z",
    ],
    line: [
      "M11 3C12 9 15 14 15 20C15 25 11 29 9 33C7.6 36 7 40 7.5 46",
      "M37 3C36 9 33 14 33 20C33 25 37 29 39 33C40.4 36 41 40 40.5 46",
    ],
  },
  // the navel, a beaded belly chain with a drop, a bikini bottom
  belly: {
    fill: [
      "M8.4 38.6C15 41 33 41 39.6 38.6L40 42.6C34 43.8 28.4 45.2 26 46.4H22C19.6 45.2 14 43.8 8 42.6Z",
      "M24 31.8C25.6 33.8 26 35.2 24 37C22 35.2 22.4 33.8 24 31.8Z",
      "M24 15.6C25 15.6 25.6 16.9 25.6 18.3C25.6 19.7 25 21 24 21C23 21 22.4 19.7 22.4 18.3C22.4 16.9 23 15.6 24 15.6Z",
    ],
    line: [
      "M10.6 3C11.4 9 11.4 15 10.2 20.4C9 25.6 8 30 7.6 34.6C7.4 36 7.5 37.4 7.7 38.6",
      "M37.4 3C36.6 9 36.6 15 37.8 20.4C39 25.6 40 30 40.4 34.6C40.6 36 40.5 37.4 40.3 38.6",
    ],
    beads: [
      "M9.6 23.6C14.4 27.8 19.6 30 24 30C28.4 30 33.6 27.8 38.4 23.6",
    ],
  },
  // from behind: the hips and the bum in a thong
  buttHips: {
    fill: [
      "M9.4 18.4C16 21 32 21 38.6 18.4L39.8 22.4C33 24.4 27.4 29.4 24.6 34.2H23.4C20.6 29.4 15 24.4 8.2 22.4Z",
    ],
    line: [
      "M15 3C15 9 12.6 13 9.6 17C6 22 4.5 27 5 32C5.5 37 7.6 41 9 46",
      "M33 3C33 9 35.4 13 38.4 17C42 22 43.5 27 43 32C42.5 37 40.4 41 39 46",
      "M10.8 38.6C15 41.4 20.4 41.4 23.4 37.6",
      "M37.2 38.6C33 41.4 27.6 41.4 24.6 37.6",
      "M24 34.6V37.4",
      "M24 6.5V12",
    ],
  },
  // a slim bent arm with a bangle
  arms: {
    fill: [
      "M29 13.2C32 14.2 35 14.2 38 13.2L38.2 17C35.2 18 32 18 29.1 17Z",
    ],
    line: [
      "M3 24C9.6 22.2 15.6 21.6 20.8 22.6C24.2 23.2 26.6 22 27.8 19C28.6 16.8 29 15.2 29.1 13.4",
      "M3 34.6C11 36.2 20.4 36.8 28.4 36.2C34.4 35.8 38.2 32 38.6 26.2C38.8 22.8 38.6 19.8 38.2 17.2",
      "M29.2 10.4C28.6 7.4 29.4 4.6 31.8 3.6C34 2.8 36.8 3.4 37.8 5.6C38.4 7 38.4 8.8 38.2 10.4",
    ],
  },
  // a bikini bottom over the thighs
  thighs: {
    fill: [
      "M5.6 3C14 5.6 34 5.6 42.4 3L43.2 8C34 10 27.4 14 24.8 19.6H23.2C20.6 14 14 10 4.8 8Z",
    ],
    line: [
      "M4.8 8.4C3.9 15 4.4 21 5.8 26C7.4 32 9.6 38.4 11 46",
      "M43.2 8.4C44.1 15 43.6 21 42.2 26C40.6 32 38.4 38.4 37 46",
      "M19.6 46C20 37 21.4 28 23.4 21",
      "M28.4 46C28 37 26.6 28 24.6 21",
    ],
  },
  // one long leg in profile in a stiletto pump
  legs: {
    fill: [
      "M17.8 39.2C20.4 40.4 23.2 41 25.8 41.4C29 42.4 32.6 43.6 35 44.6C36.2 45.2 35.8 46.4 34.6 46.4C30.4 46.6 26.4 45.8 23.4 44.2C22.2 43.6 21.4 43.4 20.8 43.6L20.4 46.6H18.6L17.6 42.6C17.3 41.4 17.4 40.2 17.8 39.2Z",
    ],
    line: [
      "M27 3C29 9 29 15.6 27.4 21.4C26.6 24.6 25.6 28 24.8 31.6C24.2 34.4 23.8 37 23.8 39C24 40 24.8 40.8 25.8 41.4",
      "M11.6 3C11.4 10 13.4 16.4 15.6 21.4C16.3 23 14.2 26.2 14.4 30C14.6 33.6 17 36.8 17.8 39.4",
    ],
  },
};

export function BodyPartIcon({ part }: { part: BodyPart }) {
  const g = ICONS[part === "hips" ? "buttHips" : part];
  return (
    <svg className="v2-bp" viewBox="0 0 48 48" aria-hidden>
      <g fill="currentColor">
        {g.fill.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
      <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth={3.2}>
        {g.line.map((d) => (
          <path key={d} d={d} />
        ))}
        {g.beads?.map((d) => (
          <path key={d} d={d} strokeWidth={3.6} strokeDasharray="0.01 4.6" />
        ))}
      </g>
    </svg>
  );
}
