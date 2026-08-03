"use client";

// Shared chrome for the auth pages: the render wall (founder-picked banner)
// and the 34px crop-mark. Outside the app shell — no rail, no credits.
//
// The wall is a mono/color pair of the SAME render: the color layer sits on
// top, masked to a soft circle that follows the cursor (CSS vars, no React
// state — mousemove writes straight to the DOM). Both layers share one slow
// 60s push-in zoom (scale 1 → 1.1, runs once) so the mask stays registered.

import { useRef } from "react";

export function AuthWall() {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={ref}
      className="rs-auth-art"
      onMouseMove={(e) => {
        const el = ref.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        el.style.setProperty("--mx", `${e.clientX - r.left}px`);
        el.style.setProperty("--my", `${e.clientY - r.top}px`);
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/auth-wall.webp" alt="" />
      <div className="tint" aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/auth-wall-color.webp" alt="" />
      </div>
      {/* the crop-mark viewfinder framing the color window (brand mark corners) */}
      <span className="spot" aria-hidden>
        <i />
        <i />
        <i />
        <i />
      </span>
    </div>
  );
}

export function AuthMark() {
  return (
    <span className="rs-auth-mk">
      <i />
      <i />
      <i />
      <i />
      <span>RS</span>
    </span>
  );
}
