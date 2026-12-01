// The helper's tool icons (Create · Studio — the handoff's round 9 marks, 16 px grid, 1.5 stroke).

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
};
