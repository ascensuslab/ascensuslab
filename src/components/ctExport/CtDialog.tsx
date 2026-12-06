"use client";

// CT2a — the send's dialogs, in the app's own dialog (Dialog.tsx's .rs-modal-ov + .rs-dialog: the same scrim, card and
// buttons; Esc and the scrim cancel). Never a native alert / confirm / prompt. Three shapes:
//   · Not saved for a model yet — Save for {her} and send · Choose a folder… · (Send the saved ones only) · Cancel
//   · Which Content Tracker model is {her}? — the CT's models as a list (one tap picks) · Cancel
//   · Which model is this for? — the characters holding it, by name · Cancel
//   · CT4: Send to the Content Tracker? — what goes, to whom · Cancel · Send (Enter sends: `enterKey`)

import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Button from "@/components/ui/Button";

export type CtDialogButton = { key: string; label: string; main?: boolean };
export type CtDialogRow = { key: string; label: string };
export type CtDialogProps = {
  title: string;
  body?: string;
  /** a list to pick from (one tap answers its key) */
  rows?: readonly CtDialogRow[];
  /** the buttons, left to right (Cancel is added first) */
  buttons?: readonly CtDialogButton[];
  /** the answer: a button's or a row's key; null = cancelled */
  onAnswer: (key: string | null) => void;
  /** in place (the demo page) instead of over the page */
  inline?: boolean;
  /** CT4: Enter answers this key (the question's Send; else the main button's); Esc always cancels */
  enterKey?: string;
  /** NE1: optional content rendered between body and buttons (Native Export settings) */
  extra?: ReactNode;
};

export function CtDialog({ title, body, rows, buttons = [], onAnswer, inline = false, enterKey, extra }: CtDialogProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  // the primary answer: the question's Send, else the main button
  const primary = enterKey ?? buttons.find((b) => b.main)?.key;
  // CT4b: the dialog owns Esc and Enter while it is up. A window CAPTURE listener runs before the page's own window
  // listeners (Saved's and the Feed's "Esc leaves Select mode" are bubble ones registered earlier, so they used to run
  // first); stopping the event here keeps them from ever seeing it. The lightbox (a capture listener too) already
  // stands aside for any .rs-modal-ov.
  useEffect(() => {
    if (inline) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        onAnswer(null);
      } else if (e.key === "Enter" && !e.isComposing) {
        e.stopImmediatePropagation();
        // a button or form control of the dialog itself handles its own Enter
        if (e.target instanceof HTMLElement && e.target.closest("[data-ct-dialog] button, [data-ct-dialog] select, [data-ct-dialog] input")) return;
        // anywhere else: never the opener under the question
        e.preventDefault();
        if (primary) onAnswer(primary);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [inline, onAnswer, primary]);
  // focus goes back to what opened the dialog (the tool's button) when it closes
  useEffect(() => {
    if (inline) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return () => {
      if (opener && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [inline]);
  // focus goes into the dialog on each question: its primary button, else the first row, else Cancel
  useEffect(() => {
    if (inline) return;
    const c = cardRef.current;
    const first =
      (primary ? c?.querySelector<HTMLElement>(`[data-ct-btn="${CSS.escape(primary)}"]`) : null) ??
      c?.querySelector<HTMLElement>("[data-ct-row]") ??
      c?.querySelector<HTMLElement>(".ct-btns button");
    first?.focus({ preventScroll: true });
  }, [inline, title, primary]);
  const card = (
    <div ref={cardRef} className="rs-dialog ct-dialog" role="dialog" aria-modal={inline ? undefined : true} aria-label={title} onClick={(e) => e.stopPropagation()} data-ct-dialog>
      <h3>{title}</h3>
      {body && <p>{body}</p>}
      {extra}
      {rows && rows.length > 0 && (
        <div className="ct-list" role="listbox" aria-label={title}>
          {rows.map((r) => (
            <button key={r.key} type="button" role="option" aria-selected={false} className="ct-row" onClick={() => onAnswer(r.key)} data-ct-row={r.key}>
              {r.label}
            </button>
          ))}
        </div>
      )}
      <div className="row ct-btns">
        <Button variant="ghost" size="sm" onClick={() => onAnswer(null)}>
          Cancel
        </Button>
        {buttons.map((b) => (
          <Button key={b.key} variant={b.main ? "solid" : "ghost"} size="sm" onClick={() => onAnswer(b.key)} data-ct-btn={b.key}>
            {b.label}
          </Button>
        ))}
      </div>
    </div>
  );
  if (inline) return card;
  return createPortal(
    <div className="rs-modal-ov" onClick={() => onAnswer(null)}>
      {card}
    </div>,
    document.body,
  );
}
