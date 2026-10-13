"use client";

// A node on the board in Hairline (slice U3b, 2026-10-12 — design/handoff-agent-2026-10-12/CHANGES.md §8.5 "Node
// anatomy", §8.6 "Node states", §8.8 the Script node and "the agent is writing"; the Hairline README §3 keeps the box,
// the socket rows, the type colours and the wire geometry). Top to bottom:
//   the RGB sweep (a running node: the first child, under the header and the rows — `prefers-reduced-motion` → a
//     still 15 % band)
//   the header 30 px (cursor grab): the 7 px dot (ink on a paid node, faint on a free one) · the title (a paid node:
//     its MODEL) · a tick (done) / a sparkle (writing) · the right slot (the price on a paid node, the type tag on a free
//     one — a free node never shows a price; "11 of 28" running; "28" done; "26 done ·" + "2 failed" failed; "writing")
//   the socket rows (Port.tsx): row i = input i | output i; the centres at top + 45 + 22·i (the wires end there)
//   the fields (NodeFields.tsx): every argument a small field; a click in them never selects the node
//   the needs line ("Needs a prompt. Run waits until it’s wired.") or the error block (the stored error on one line, the
//     failed ids → the run view, Copy ids)
// The box: --m-glass-3 + blur 20 · radius 6 · the idle shadow; selected: the ink ring; failed: the red ring + a 5 % wash;
// missing input: a red inset; writing: the dashed outline (offset 3).

import Link from "next/link";
import { useState, type PointerEvent as RPointerEvent } from "react";
import { needsWords } from "./screenView";
import { AGENT_WORDS, errorWords, rightSlot, rowsOf, type Corner, type Counts, type NodeState } from "./nodeView";
import SocketRow, { type LinkMark, type SockState } from "./Port";
import { CodeBox, Field, Spark } from "./NodeFields";
import type { NodeView } from "./useEditorState";

export type NodeHandlers = {
  onNodeDown: (e: RPointerEvent, id: string) => void;
  onGripDown: (e: RPointerEvent, id: string, corner: Corner) => void;
  onDotDown: (e: RPointerEvent, nodeId: string, dir: "in" | "out", port: string) => void;
  onMore: (id: string) => void;
  /** while a wire is drawn: may this port take / give it */
  mark: (nodeId: string, dir: "in" | "out", port: string) => LinkMark;
};

/** what the run and the agent say about this node */
export type NodeRun = {
  state: NodeState;
  counts: Counts | null;
  /** a failed node's outputs: the item id ("c-005"), its run view, the stored error */
  errors: { item: string; href: string; error: string }[];
  /** "fde5/c-005 fde5/c-021" — the Copy ids chip */
  copyText: string;
};
export type NodeWriting = { code: string; added: string[] } | null;

function Tick() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="ic" aria-hidden>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

export default function BoardNode({
  view,
  selected,
  dragging,
  flash,
  readOnly,
  linking,
  outputDrop,
  run,
  writing,
  fresh,
  refusedPort,
  phone = false,
  h,
}: {
  view: NodeView;
  selected: boolean;
  dragging: boolean;
  flash: boolean;
  readOnly: boolean;
  linking: boolean;
  outputDrop: LinkMark;
  run: NodeRun | null;
  writing: NodeWriting;
  /** the sockets the agent just added (the "new" pulse) */
  fresh: readonly string[];
  /** the socket a refused wire points at (the red halo) */
  refusedPort: string | null;
  /** the phone: a tap on a node not selected zooms to it (its fields are under 44 px until then) — a cover takes the
   *  tap; the header is the select / unselect button */
  phone?: boolean;
  h: NodeHandlers;
}) {
  const [copied, setCopied] = useState(false);
  const state: NodeState = writing ? "writing" : (run?.state ?? (view.needed.length ? "missing" : "idle"));
  const slot = rightSlot(state, view.slot, run?.counts ?? null, view.role === "input");
  const cls = ["hw-node", `st-${state}`, view.paid ? "paid" : "free", selected ? "sel" : "", dragging ? "dragging" : "", flash ? "flash" : "", linking ? "linking" : ""].filter(Boolean).join(" ");
  const rows = rowsOf(view.ins.length, view.outs.length);
  const inState = (name: string): SockState => (refusedPort === name ? "refused" : view.needed.includes(name) && state !== "running" && state !== "done" ? "needed" : fresh.includes(name) ? "new" : null);
  const outState = (name: string): SockState => (fresh.includes(name) ? "new" : null);
  const mark = (dir: "in" | "out", port: string) => (linking ? h.mark(view.id, dir, port) : null);
  const err = run && state === "failed" ? errorWords(run.errors) : null;
  const stepKey = view.step?.key ?? null;
  const ro = readOnly || !!writing;
  return (
    <div
      className={cls}
      style={{ left: view.x, top: view.y, width: view.w, ...(view.fixedH ? { height: view.box.h } : {}) }}
      data-we-node={view.id}
      onPointerDown={(e) => h.onNodeDown(e, view.id)}
    >
      {state === "running" && <span className="hw-sweep" aria-hidden />}
      {phone && !selected && <span className="hw-ptap" aria-hidden />}
      <div
        className="hw-nhead"
        title={view.tip && view.tip !== view.title ? view.tip : undefined}
        {...(phone ? { role: "button", "aria-pressed": selected, "aria-label": view.title } : {})}
      >
        <span className={`dot${view.paid ? " ink" : ""}`} />
        <span className="t">{view.title}</span>
        {slot.tick && <Tick />}
        {slot.spark && (
          <span className="ic spark">
            <Spark size={11} />
          </span>
        )}
        {slot.text && <span className={`r${(view.paid && state === "idle") || state === "running" || state === "done" || state === "failed" ? " ink" : ""}`}>{slot.text}</span>}
        {slot.red && <span className="r red">{slot.red}</span>}
      </div>
      <div className="hw-socks">
        {Array.from({ length: rows }, (_, i) => (
          <SocketRow key={i} nodeId={view.id} inp={view.ins[i] ?? null} out={view.outs[i] ?? null} inState={view.ins[i] ? inState(view.ins[i].name) : null} outState={view.outs[i] ? outState(view.outs[i].name) : null} mark={mark} readOnly={readOnly} onDotDown={h.onDotDown} />
        ))}
        {view.role === "output" && (
          <div className={`hw-drop${outputDrop === "ok" ? " ok" : ""}`} data-we-port="in" data-node={view.id} data-port="">
            {linking && outputDrop === "ok" ? "drop it here · a new output" : view.ins.length ? "drag a port here for another" : "drag a port here"}
          </div>
        )}
      </div>
      {(view.fields.length > 0 || writing) && (
        <div className={`hw-fields${view.fixedH ? " hw-scroll" : ""}`} onPointerDown={(e) => e.stopPropagation()} data-readonly={ro ? "1" : undefined}>
          {writing ? (
            <>
              <div className="hw-agentline">
                <Spark size={11} />
                <span>{AGENT_WORDS.writing}</span>
              </div>
              <CodeBox text={writing.code} streaming />
              <div className="hw-adapt">
                <button type="button" className="chip big" title="Stop">
                  {AGENT_WORDS.stop}
                </button>
                <button type="button" className="chip big">
                  {AGENT_WORDS.askChange}
                </button>
                <span className="sp" />
                <span className="by">{AGENT_WORDS.readOnly}</span>
              </div>
            </>
          ) : (
            view.fields.map((f, i) => <Field key={`${f.k}-${i}`} f={f} stepKey={stepKey} onMore={() => h.onMore(view.id)} />)
          )}
        </div>
      )}
      {state === "missing" && view.needed[0] && <div className="hw-needs">{needsWords(view.needed[0])}</div>}
      {err && run && (
        <div className="hw-err">
          <span className="line" title={err.tip}>
            {err.line}
          </span>
          <div className="ids">
            {run.errors.slice(0, 6).map((e) => (
              <Link key={e.item} href={e.href} onPointerDown={(ev) => ev.stopPropagation()}>
                {e.item}
              </Link>
            ))}
            <span className="sp" />
            <button
              type="button"
              className="chip big strong"
              title="Copy the failed ids to ask the agent"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => {
                void navigator.clipboard?.writeText(run.copyText).catch(() => {});
                setCopied(true);
                setTimeout(() => setCopied(false), 1400);
              }}
            >
              {copied ? "Copied" : AGENT_WORDS.copyIds}
            </button>
          </div>
        </div>
      )}
      {!readOnly &&
        !phone &&
        (["tl", "tr", "bl", "br"] as const).map((c) => <span key={c} className={`hw-grip ${c}`} title="Drag to resize" aria-hidden onPointerDown={(e) => h.onGripDown(e, view.id, c)} />)}
    </div>
  );
}
