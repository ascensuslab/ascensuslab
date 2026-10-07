"use client";

// A node's port row (slice U4, 2026-10-07 — the handoff's "Editor · turn 4" anatomy): 20 px; an in-port reads
// "name type" (the type only when it differs from the name), the set value in mono when nothing is wired, "required"
// when required and empty, and — after a model switch — the bold row with a dashed hollow dot and "not read by this
// model"; a port nothing can feed shows a hollow dot + "· nothing gives one". An out-port reads "name type" with its dot
// on the right. A dot is where a wire starts or lands (drag from a dot to a dot); `data-we-port` lets the canvas find
// the port under the pointer while a wire is being drawn.

import type { PointerEvent as RPointerEvent } from "react";
import type { InPort, OutPort } from "./graph";

export type LinkMark = "ok" | "no" | null;

export function InPortRow({
  nodeId,
  p,
  note,
  mark,
  hot,
  readOnly,
  onDotDown,
}: {
  nodeId: string;
  p: InPort;
  note?: string;
  mark: LinkMark;
  hot?: boolean;
  readOnly: boolean;
  onDotDown: (e: RPointerEvent, nodeId: string, dir: "in", port: string) => void;
}) {
  const gone = p.state === "gone";
  const nothing = !gone && !!note && /nothing gives/.test(note);
  const cls = ["we-port", "in", p.state === "wired" ? "wired" : "", gone ? "gone" : "", nothing ? "nothing" : ""].filter(Boolean).join(" ");
  const portKey = p.name;
  return (
    <div className={cls} data-we-port="in" data-node={nodeId} data-port={portKey}>
      <button
        type="button"
        className={`we-dot${mark ? ` ${mark}` : ""}${hot ? " hot" : ""}`}
        aria-label={`${p.label}${p.type ? ` · ${p.type}` : ""}`}
        tabIndex={-1}
        disabled={readOnly && p.state !== "wired"}
        onPointerDown={(e) => onDotDown(e, nodeId, "in", portKey)}
      />
      <span className="n">{p.label}</span>
      {p.type && p.type !== p.label && <span className="t">{p.type}</span>}
      <span className="sp" />
      {gone ? (
        <span className="note">not read by this model</span>
      ) : note ? (
        <span className="note">· {note}</span>
      ) : p.value !== null && p.state !== "wired" ? (
        <span className="v">{p.value}</span>
      ) : p.required && p.state === "empty" ? (
        <span className="req">required</span>
      ) : null}
    </div>
  );
}

export function OutPortRow({
  nodeId,
  p,
  mark,
  hot,
  onDotDown,
}: {
  nodeId: string;
  p: OutPort;
  mark: LinkMark;
  hot?: boolean;
  onDotDown: (e: RPointerEvent, nodeId: string, dir: "out", port: string) => void;
}) {
  return (
    <div className={`we-port out${p.wired ? " wired" : ""}`} data-we-port="out" data-node={nodeId} data-port={p.name}>
      <span className="n">{p.name}</span>
      {p.type && p.type !== p.name && <span className="t">{p.type}</span>}
      <button
        type="button"
        className={`we-dot${mark ? ` ${mark}` : ""}${hot ? " hot" : ""}`}
        aria-label={`${p.name}${p.type ? ` · ${p.type}` : ""}`}
        tabIndex={-1}
        onPointerDown={(e) => onDotDown(e, nodeId, "out", p.name)}
      />
    </div>
  );
}
