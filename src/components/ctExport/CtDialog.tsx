"use client";

// CT2a — the send's dialogs, in the app's own dialog (Dialog.tsx's .rs-modal-ov + .rs-dialog: the same scrim, card and
// buttons; Esc and the scrim cancel). Never a native alert / confirm / prompt. Three shapes:
//   · Not saved for a model yet — Save for {her} and send · Choose a folder… · (Send the saved ones only) · Cancel
//   · Which Content Tracker model is {her}? — the CT's models as a list (one tap picks) · Cancel
//   · Which model is this for? — the characters holding it, by name · Cancel
//   · CT4: Send to the Content Tracker? — what goes, to whom · Cancel · Send (Enter sends: `enterKey`)

import { useEffect } from "react";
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
  /** CT4: Enter answers this key (the question's Send); Esc always cancels */
  enterKey?: string;
};

export function CtDialog({ title, body, rows, buttons = [], onAnswer, inline = false, enterKey }: CtDialogProps) {
  useEffect(() => {
    if (inline) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onAnswer(null);
      else if (e.key === "Enter" && enterKey && !e.isComposing) {
        // a button of the dialog itself answers for itself (Cancel stays Cancel)
        if (e.target instanceof HTMLElement && e.target.closest("[data-ct-dialog] button")) return;
        // the focused button (the tool that opened it) must not fire again under the question
        e.preventDefault();
        onAnswer(enterKey);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [inline, onAnswer, enterKey]);
  const card = (
    <div className="rs-dialog ct-dialog" role="dialog" aria-modal={inline ? undefined : true} aria-label={title} onClick={(e) => e.stopPropagation()} data-ct-dialog>
      <h3>{title}</h3>
      {body && <p>{body}</p>}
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
