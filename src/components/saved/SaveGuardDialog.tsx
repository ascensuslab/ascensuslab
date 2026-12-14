"use client";

// SG1 (2026-12-13) — the save guard's question (lib/saved/saveGuard.ts decides; this only asks): the app's own dialog
// (rs.css .rs-dialog over .rs-modal-ov, never a native confirm), portalled to <body> over the Saved picker.
//   "This was made for Katzu."  "Save it to Elena's folder anyway?"
//   [Save to Katzu instead] (when offered) · [Save to Elena anyway] · [Cancel] — Cancel is the main button and has focus.
// Keyboard: Esc = Cancel; Enter = Cancel (the safe default) unless the keyboard moved to another button first. The scrim
// cancels too. Every button explains itself on hover (HoverTips' data-tip where the page mounts it, else the title).

import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import Button from "@/components/ui/Button";
import { tipAttrs } from "@/components/ui/HoverTips";
import { SAVE_GUARD_COPY as W, type SaveGuard } from "@/lib/saved/saveGuard";

export type GuardAnswer = "anyway" | "instead" | null;

export default function SaveGuardDialog({ guard, onAnswer, cancelTip = W.tipCancel }: { guard: SaveGuard; onAnswer: (a: GuardAnswer) => void; /** SD1: a drop's own words */ cancelTip?: string }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const answer = useRef(onAnswer);
  useEffect(() => {
    answer.current = onAnswer;
  }, [onAnswer]);
  useEffect(() => {
    box.current?.querySelector<HTMLButtonElement>('[data-guard="cancel"]')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" && e.key !== "Enter") return;
      // Enter on another of the dialog's buttons (reached with Tab) presses that button, as a keyboard expects
      const on = document.activeElement;
      if (e.key === "Enter" && on instanceof HTMLElement && box.current?.contains(on) && on.dataset.guard && on.dataset.guard !== "cancel") return;
      e.preventDefault();
      e.stopPropagation();
      answer.current(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  if (typeof document === "undefined") return null;
  const tip = (name: string, say: string) => ({ title: say, ...tipAttrs({ name, say }) });
  return createPortal(
    <div className="rs-modal-ov" onClick={(e) => (e.stopPropagation(), onAnswer(null))} data-save-guard>
      <div ref={box} className="rs-dialog" role="alertdialog" aria-modal="true" aria-labelledby={`${id}-t`} aria-describedby={`${id}-b`} onClick={(e) => e.stopPropagation()}>
        <h3 id={`${id}-t`}>{W.title(guard)}</h3>
        <p id={`${id}-b`}>{W.ask(guard)}</p>
        <div className="row" style={{ flexWrap: "wrap" }}>
          {guard.instead && (
            <Button variant="ghost" size="sm" data-guard="instead" onClick={() => onAnswer("instead")} {...tip(W.instead(guard), W.tipInstead(guard))}>
              {W.instead(guard)}
            </Button>
          )}
          <Button variant="ghost" size="sm" data-guard="anyway" onClick={() => onAnswer("anyway")} {...tip(W.anyway(guard), W.tipAnyway(guard))}>
            {W.anyway(guard)}
          </Button>
          <Button variant="solid" size="sm" data-guard="cancel" onClick={() => onAnswer(null)} {...tip(W.cancel, cancelTip)}>
            {W.cancel}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
