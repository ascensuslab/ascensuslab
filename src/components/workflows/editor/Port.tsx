"use client";

// A node's socket row (slice U3b, 2026-10-12; CHANGES §8.5 "Socket rows", §8.6 "Socket states"): 22 px, a 2-column
// grid — input i on the left (the 9 px dot on the node's left edge in its type colour, a 2 px ring in the node colour,
// the label lower-case 11 px --m-mute), output i on the right (the label UPPER-CASE 10.5 / 600, the dot on the right
// edge). A wired dot at 1, an unwired one at .45. States: needed (hollow red + "{name} · needed"), refused (the red
// halo + the name in red), new (the agent just added it: the pulse + "{name} · new"), gone (a model switch dropped it:
// "not read by this model"). A dot is where a wire starts or lands (`data-we-port`: the canvas finds the port under the
// pointer while a wire is drawn).

import type { PointerEvent as RPointerEvent } from "react";
import type { InPort, OutPort } from "./graph";
import { inSockType, outSockType } from "./nodeView";
import { TYPE_COLOR } from "./screenView";

export type LinkMark = "ok" | "no" | null;
export type SockState = "needed" | "refused" | "new" | null;

export default function SocketRow({
  nodeId,
  inp,
  out,
  inState,
  outState,
  mark,
  readOnly,
  onDotDown,
}: {
  nodeId: string;
  inp: InPort | null;
  out: OutPort | null;
  inState: SockState;
  outState: SockState;
  mark: (dir: "in" | "out", port: string) => LinkMark;
  readOnly: boolean;
  onDotDown: (e: RPointerEvent, nodeId: string, dir: "in" | "out", port: string) => void;
}) {
  return (
    <div className="hw-srow">
      {inp ? (
        <div className={`hw-sin${inp.state === "wired" ? " wired" : ""}${inState ? ` ${inState}` : ""}${inp.state === "gone" ? " gone" : ""}`} data-we-port="in" data-node={nodeId} data-port={inp.name}>
          <button
            type="button"
            className={`hw-dot${mark("in", inp.name) ? ` ${mark("in", inp.name)}` : ""}`}
            style={{ background: inState === "needed" ? "transparent" : TYPE_COLOR[inSockType(inp)] }}
            aria-label={`${inp.label}${inp.type ? ` · ${inp.type}` : ""}`}
            tabIndex={-1}
            disabled={readOnly && inp.state !== "wired"}
            onPointerDown={(e) => onDotDown(e, nodeId, "in", inp.name)}
          />
          <span className="n">
            {inp.label.toLowerCase()}
            {inState === "needed" ? " · needed" : inState === "new" ? " · new" : inp.state === "gone" ? " · not read by this model" : ""}
          </span>
        </div>
      ) : (
        <span />
      )}
      {out ? (
        <div className={`hw-sout${out.wired ? " wired" : ""}${outState ? ` ${outState}` : ""}`} data-we-port="out" data-node={nodeId} data-port={out.name}>
          <span className="n">
            {out.name.toUpperCase()}
            {outState === "new" ? " · NEW" : ""}
          </span>
          <button
            type="button"
            className={`hw-dot${mark("out", out.name) ? ` ${mark("out", out.name)}` : ""}`}
            style={{ background: TYPE_COLOR[outSockType(out)] }}
            aria-label={`${out.name}${out.type ? ` · ${out.type}` : ""}`}
            tabIndex={-1}
            onPointerDown={(e) => onDotDown(e, nodeId, "out", out.name)}
          />
        </div>
      ) : (
        <span />
      )}
    </div>
  );
}
