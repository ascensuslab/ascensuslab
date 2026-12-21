// The Studio's tool icons (the kit's 16 px line set, 1.5 stroke — the helper's of 8fbb355, + text, again and copy for
// Character swap: CSW1, CHANGES 5).

const P = { fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export const ToolIcon = {
  /** a frame on a reel */
  keyframe: (s = 14) => (
    <svg width={s} height={s} viewBox="0 0 16 16" {...P} aria-hidden>
      <rect x="2" y="4.5" width="12" height="8" rx="1.2" />
      <path d="M8 2v12M6.5 2h3" />
    </svg>
  ),
  /** scissors */
  cutout: (s = 14) => (
    <svg width={s} height={s} viewBox="0 0 16 16" {...P} aria-hidden>
      <circle cx="4.5" cy="11.5" r="2" />
      <circle cx="11.5" cy="11.5" r="2" />
      <path d="M6 10 12.5 2.5M10 10 3.5 2.5" />
    </svg>
  ),
  /** a half-lit disc */
  depth: (s = 14) => (
    <svg width={s} height={s} viewBox="0 0 16 16" {...P} aria-hidden>
      <circle cx="8" cy="8" r="5.5" />
      <path d="M8 2.5a5.5 5.5 0 0 1 0 11z" fill="currentColor" />
    </svg>
  ),
  /** swap this for another */
  swap: (s = 14) => (
    <svg width={s} height={s} viewBox="0 0 16 16" {...P} aria-hidden>
      <path d="M3 5.5h10l-2.5-2.5M13 10.5H3l2.5 2.5" />
    </svg>
  ),
  /** three lines: a step that is words */
  text: (s = 14) => (
    <svg width={s} height={s} viewBox="0 0 16 16" {...P} aria-hidden>
      <path d="M3 4.5h10M3 8h10M3 11.5h6" />
    </svg>
  ),
  /** a circular arrow: again */
  again: (s = 14) => (
    <svg width={s} height={s} viewBox="0 0 16 16" {...P} aria-hidden>
      <path d="M13 8a5 5 0 1 1-1.6-3.7M13 2.5v3h-3" />
    </svg>
  ),
  /** a pen over a stroke: Draw (DT1) */
  draw: (s = 14) => (
    <svg width={s} height={s} viewBox="0 0 16 16" {...P} aria-hidden>
      <path d="M10.5 2.5l3 3L6 13H3v-3z" />
      <path d="M9 4l3 3" />
    </svg>
  ),
  /** two sliders: Edit (ED1) */
  edit: (s = 14) => (
    <svg width={s} height={s} viewBox="0 0 16 16" {...P} aria-hidden>
      <path d="M2.5 5h5M12 5h1.5M2.5 11h1.5M8.5 11h5" />
      <circle cx="9.75" cy="5" r="1.75" />
      <circle cx="6.25" cy="11" r="1.75" />
    </svg>
  ),
  /** two pages: copy */
  copy: (s = 14) => (
    <svg width={s} height={s} viewBox="0 0 16 16" {...P} aria-hidden>
      <rect x="5.5" y="5.5" width="8" height="8" rx="1.2" />
      <path d="M10.5 3.5v-.5a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h.5" />
    </svg>
  ),
};
