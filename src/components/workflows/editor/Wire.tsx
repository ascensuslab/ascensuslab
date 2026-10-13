"use client";

// The wires in Hairline (slice U3b, 2026-10-12 — CHANGES §8.7; the Hairline README §3 keeps the geometry): an SVG cubic
// from the output dot (the node's right edge) to the input dot (the left edge), dx = max(40, |x2 − x1| / 2); 2 px in the
// OUTPUT's type colour, round caps; the selected node's wires 3 px and every other wire at .35; a wire into a port the
// model dropped is dashed red. The wire being drawn follows the pointer; a REFUSED one (its target does not take it) is
// the same curve in --m-red, dashed 5 5, stopping 7 px short of the dot. One SVG in the board's own coordinates (it pans
// and zooms with the nodes); a wider transparent stroke under each wire takes the click. The wires do not change while
// a run lives (§8.6: the type colours stay; the counts are on the nodes).

import type { MouseEvent as RMouseEvent } from "react";

export type WireLook = "base" | "lit" | "dim" | "bad" | "picked";
export type DrawnWire = { id: string; d: string; look: WireLook; color: string };

export default function Wires({
  wires,
  ghost,
  onPick,
}: {
  wires: readonly DrawnWire[];
  /** the wire being drawn (to the pointer); `refused` = its target does not take it */
  ghost: { d: string; x: number; y: number; color: string; refused: boolean } | null;
  onPick?: (id: string, e: RMouseEvent) => void;
}) {
  return (
    <svg className="we-wires" aria-hidden>
      {onPick &&
        wires.map((w) => (
          <path key={`h-${w.id}`} className="we-hit" d={w.d} onClick={(e) => onPick(w.id, e)} onPointerDown={(e) => e.stopPropagation()} />
        ))}
      {wires.map((w) => (
        <path key={w.id} className={`hw-wire ${w.look}`} d={w.d} style={w.look === "bad" ? undefined : { stroke: w.color }} />
      ))}
      {ghost && <path className={`hw-wire ghost${ghost.refused ? " refused" : ""}`} d={ghost.d} style={ghost.refused ? undefined : { stroke: ghost.color }} />}
    </svg>
  );
}
