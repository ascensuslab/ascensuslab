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
import { ctDialogDoes } from "@/components/ctExport/dialogKeys";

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

// CTM1: a dropdown of the dialog is open — its button says so (its list is portalled to <body>, outside the card)
const OPEN_LIST = '[aria-haspopup="listbox"][aria-expanded="true"]';

export function CtDialog({ title, body, rows, buttons = [], onAnswer, inline = false, enterKey, extra }: CtDialogProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  // the primary answer: the question's Send, else the main button
  const primary = enterKey ?? buttons.find((b) => b.main)?.key;
  // CT4b: the dialog owns Esc and Enter while it is up. A window CAPTURE listener runs before the page's own window
  // listeners (Saved's and the Feed's "Esc leaves Select mode" are bubble ones registered earlier, so they used to run
  // first); stopping the event here keeps them from ever seeing it. The lightbox (a capture listener too) already
  // stands aside for any .rs-modal-ov.
  // CTM1: registered once per dialog (the answer read through a ref), so it always runs before an open dropdown's own
  // listeners, which close the list: it must see the list still open. dialogKeys.ts says what each key does.
  const live = useRef({ onAnswer, primary });
  useEffect(() => {
    live.current = { onAnswer, primary };
  });
  const listWasOpen = useRef(false);
  useEffect(() => {
    if (inline) return;
    const listOpen = () => !!cardRef.current?.querySelector(OPEN_LIST);
    const onKey = (e: KeyboardEvent) => {
      const t = e.target instanceof HTMLElement ? e.target : null;
      const open = listOpen();
      const does = ctDialogDoes({
        key: e.key,
        composing: e.isComposing,
        repeat: e.repeat,
        listOpen: open,
        on: open && t?.closest('[role="listbox"]') ? "list" : t?.closest('[data-ct-dialog] [aria-haspopup="listbox"]') ? "trigger" : t?.closest("[data-ct-dialog] button, [data-ct-dialog] select, [data-ct-dialog] input") ? "control" : "page",
      });
      // not the dialog's key, or the open list's Esc (AnchoredPop closes it and stops the event there)
      if (does === "none" || does === "list") return;
      e.stopImmediatePropagation();
      // a button or form control of the dialog, or an option of its open list, handles its own Enter
      if (does === "own") return;
      // anywhere else: never the opener under the question
      e.preventDefault();
      if (does === "cancel") live.current.onAnswer(null);
      else if (does === "primary" && live.current.primary) live.current.onAnswer(live.current.primary);
    };
    // a press outside an open list closes the list: the click it ends in is not the scrim's Cancel
    const onDown = () => {
      listWasOpen.current = listOpen();
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onDown, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onDown, true);
    };
  }, [inline]);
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
    <div
      className="rs-modal-ov"
      onClick={(e) => {
        if (!listWasOpen.current) return onAnswer(null);
        listWasOpen.current = false;
        e.stopPropagation();
      }}
    >
      {card}
    </div>,
    document.body,
  );
}
