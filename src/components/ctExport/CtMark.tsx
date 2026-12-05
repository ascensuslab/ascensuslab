"use client";

// CT2a — the feature's two small pieces.
//   CtMark          a tile's quiet mark: "done" = in the CT (its words on hover), "sending" = "Sending…", null = nothing
//   CtSendButton    "Send to Content Tracker" — `variant` "tool" = the set bar's icon button (Saved's tools pill: .ib on
//                   the desktop, .sec in the phone's bar), "quiet" = a quiet button (the lightbox's top row). When every
//                   file is already in the CT it reads "In Content Tracker" and is inert.
// Render neither when useCtGate().connected is false.

import type { MouseEvent } from "react";
import { CT_UI_COPY, type CtMarkState } from "@/lib/ctExport/ui";

/** the CT glyph: a tray with an arrow going up into it (send) or a tick in it (in the CT) */
export function CtGlyph({ size = 14, done = false }: { size?: number; done?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
      {done ? <path d="M8 9.5l3 3 5-6" /> : <path d="M12 15V4M7.5 8.5L12 4l4.5 4.5" />}
    </svg>
  );
}

export function CtMark({ state, inline = false }: { state: CtMarkState | undefined; inline?: boolean }) {
  if (!state) return null;
  const words = state === "done" ? CT_UI_COPY.inCt : CT_UI_COPY.sending;
  return (
    <span className={`ct-mark ${state}${inline ? " inline" : ""}`} title={words} aria-label={words} data-ct-mark={state}>
      {state === "done" && <CtGlyph size={10} done />}
      <span className="w">{words}</span>
    </span>
  );
}

export function CtSendButton({ onSend, state = null, busy = false, disabled = false, variant = "quiet", phone = false }: {
  onSend: (e: MouseEvent<HTMLButtonElement>) => void;
  /** the files' mark: "done" → In Content Tracker, inert */
  state?: CtMarkState;
  /** a send running */
  busy?: boolean;
  disabled?: boolean;
  variant?: "tool" | "quiet";
  phone?: boolean;
}) {
  const done = state === "done";
  const label = done ? CT_UI_COPY.inCt : CT_UI_COPY.send;
  const off = disabled || busy || done;
  const click = off ? undefined : onSend;
  if (variant === "tool") {
    return (
      <button type="button" className={phone ? "sec" : "ib"} aria-label={label} title={label} aria-disabled={off} aria-busy={busy || undefined} onClick={click} data-ct-send={done ? "done" : "send"}>
        <CtGlyph size={phone ? 18 : 16} done={done} />
      </button>
    );
  }
  return (
    <button type="button" className="ct-lbbtn" aria-disabled={off} aria-busy={busy || undefined} title={label} onClick={click} data-ct-send={done ? "done" : "send"}>
      <CtGlyph size={13} done={done} />
      {label}
    </button>
  );
}
