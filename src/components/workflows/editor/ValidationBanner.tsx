"use client";

// The validation banner (slice U4, 2026-10-07 — the handoff: "a 44 px banner with a 1.5 px --text inset ring and a '!'
// disc (not red: it is not a run state)"; "1 problem · step 3 needs a video — nothing gives one · step 2 gives an image"
// with "Go to step 3" · "Add an input · video"; after a model switch "1 problem · the clip’s wire has nowhere to go —
// Claude Sonnet 5.5 doesn’t read video" · "Back to Gemini 3.8 Flash" · "Remove the wire"; Validate with no problem:
// "No problems · 4 steps · every wire matches its type"). It sits inside the canvas, on top. The words: graph.ts.

import type { Banner, ProblemAct } from "./graph";

export default function ValidationBanner({ banner, onAct, onClose }: { banner: Banner | null; onAct: (a: ProblemAct) => void; onClose: () => void }) {
  if (!banner) return null;
  if (banner.tone === "ok")
    return (
      <div className="we-banner ok" role="status" onPointerDown={(e) => e.stopPropagation()}>
        <span className="we-bang">✓</span>
        <span className="h">{banner.head}</span>
        <span className="t">{banner.text}</span>
        <span className="sp" />
        <button type="button" className="x" aria-label="Close" onClick={onClose}>
          ✕
        </button>
      </div>
    );
  return (
    <div className="we-banner" role="alert" onPointerDown={(e) => e.stopPropagation()}>
      <span className="we-bang">!</span>
      <span className="h">{banner.head}</span>
      <span className="t">{banner.text}</span>
      {banner.sub && <span className="s">{banner.sub}</span>}
      <span className="sp" />
      {banner.actions.map((a) => (
        <button key={a.label} type="button" className="we-bbtn" onClick={() => onAct(a.act)}>
          {a.label}
        </button>
      ))}
    </div>
  );
}
