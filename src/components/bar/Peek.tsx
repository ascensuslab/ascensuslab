// The hover preview above the bar (REDESIGN_2026-09 §4): a raised card at bottom 306 px of
// the main panel (round 2, the 236 px bar), `x` from the hovered element's left, title + sub,
// the picture contain-on-white at the given size (round 2: outfit / background 200×356, prop
// 240×240), the input's token on it top-left. `frame` = a video's still (the clip's frame when an
// outfit / background slot keeps the clip's own). pointer-events:none — it never steals the hover.
// Render it as a child of the main panel (position: relative).

import TokenChip from "./TokenChip";

export type PeekProps = {
  x: number;
  title: string;
  sub?: string;
  src: string;
  w: number;
  h: number;
  video?: boolean;
  /** a video shown as its still (no playback), cover on black */
  frame?: boolean;
  /** "@Image3" — on the picture, top-left */
  token?: string;
};

/** x for a Peek from the hovered element, relative to the panel it sits in, kept on screen. */
export function peekX(el: HTMLElement, panel: HTMLElement | null, w: number): number {
  const r = el.getBoundingClientRect();
  const p = panel?.getBoundingClientRect();
  const left = r.left - (p?.left ?? 0);
  const max = (p?.width ?? window.innerWidth) - w - 40;
  return Math.max(16, Math.min(left, max));
}

export default function Peek({ x, title, sub, src, w, h, video, frame, token }: PeekProps) {
  return (
    <div className="st-pop st-peek" style={{ left: x }} aria-hidden>
      {/* the card hugs the picture: title and sub truncate to its width (R7) */}
      <div className="hd">
        <b title={title}>{title}</b>
        {sub && <span>{sub}</span>}
      </div>
      <div className={`pic${frame ? " frame" : ""}`} style={{ width: w, height: h }}>
        {frame ? (
          <video src={`${src}#t=0.5`} preload="metadata" muted playsInline />
        ) : video ? (
          <video src={src} muted autoPlay loop playsInline />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" />
        )}
        {token && <TokenChip token={token} media className="at" />}
      </div>
    </div>
  );
}
