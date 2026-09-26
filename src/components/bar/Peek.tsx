// The hover preview above the bar (REDESIGN_2026-09 §4): a raised card at bottom 348 px of
// the main panel, `x` from the hovered element's left, title + sub, the picture contain-on-
// white at the given size. pointer-events:none — it never steals the hover.
// Render it as a child of the main panel (position: relative).

export type PeekProps = {
  x: number;
  title: string;
  sub?: string;
  src: string;
  w: number;
  h: number;
  video?: boolean;
};

/** x for a Peek from the hovered element, relative to the panel it sits in, kept on screen. */
export function peekX(el: HTMLElement, panel: HTMLElement | null, w: number): number {
  const r = el.getBoundingClientRect();
  const p = panel?.getBoundingClientRect();
  const left = r.left - (p?.left ?? 0);
  const max = (p?.width ?? window.innerWidth) - w - 40;
  return Math.max(16, Math.min(left, max));
}

export default function Peek({ x, title, sub, src, w, h, video }: PeekProps) {
  return (
    <div className="st-pop st-peek" style={{ left: x }} aria-hidden>
      {/* the card hugs the picture: title and sub truncate to its width (R7) */}
      <div className="hd">
        <b title={title}>{title}</b>
        {sub && <span>{sub}</span>}
      </div>
      <div className="pic" style={{ width: w, height: h }}>
        {video ? (
          <video src={src} muted autoPlay loop playsInline />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" />
        )}
      </div>
    </div>
  );
}
