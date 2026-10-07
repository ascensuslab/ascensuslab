"use client";

// The wires (slice U4, 2026-10-07 — the handoff: "wires 1.5 px --line-strong; the selected node's wires 2 px --text-2", a
// bezier from a right port to a left port; a wire into a port the model dropped is dashed --text 2 px; while a run
// lives (4d): solid --text-2 from a node that is done, dashed --line-strong from one not done yet, and a pulse along
// the outgoing wires of a running node — 2.5 px --text, dash 2 14, 0.9 s linear). One SVG in the board's own
// coordinates (it pans and zooms with the nodes); a wider transparent stroke under each wire takes the click.

import type { MouseEvent as RMouseEvent } from "react";

export type WireLook = "dim" | "lit" | "bad" | "on" | "wait" | "picked";
export type DrawnWire = { id: string; d: string; look: WireLook; pulse: boolean };

export default function Wires({
  wires,
  ghost,
  onPick,
}: {
  wires: readonly DrawnWire[];
  /** the wire being drawn (dashed, to the pointer) */
  ghost: { d: string; x: number; y: number } | null;
  onPick?: (id: string, e: RMouseEvent) => void;
}) {
  return (
    <svg className="we-wires" aria-hidden>
      {onPick &&
        wires.map((w) => (
          <path key={`h-${w.id}`} className="we-hit" d={w.d} onClick={(e) => onPick(w.id, e)} onPointerDown={(e) => e.stopPropagation()} />
        ))}
      {wires.map((w) => (
        <path key={w.id} className={`we-wire${w.look === "dim" ? "" : ` ${w.look}`}`} d={w.d} />
      ))}
      {wires.filter((w) => w.pulse).map((w) => (
        <path key={`p-${w.id}`} className="we-pulse" d={w.d} />
      ))}
      {ghost && (
        <>
          <path className="we-wire ghost" d={ghost.d} />
          <circle className="we-ghostend" cx={ghost.x} cy={ghost.y} r={4} />
        </>
      )}
    </svg>
  );
}
