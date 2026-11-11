"use client";

// Feedback primitives — sheet.css .rs-toast/.rs-empty/.rs-banner/.rs-skeleton.
// Toast contract (Addendum 01): bottom-right, stacked upward, 380px max;
// errors persist until dismissed, success auto-dismisses at 6s.
// Fire from anywhere: toast({ kind, title, detail }) — <ToastHost/> renders.
// UI2 (2026-11-11 — the reference slots' failed upload, CHANGES §2 "Failed": "the red clears … when the toast closes"):
// `onDismiss` runs once when the toast leaves — its ×, its action, or the ok toast's 6 s.

import { useEffect, useRef, useState, type ReactNode } from "react";

export type ToastInput = {
  kind?: "ok" | "err";
  title: string;
  detail?: string;
  /** Optional inline action (drop 9's add-to-model Undo). Runs, then dismisses. */
  action?: { label: string; run: () => void };
  /** UI2: runs once when the toast leaves (× · its action · an ok toast's 6 s) */
  onDismiss?: () => void;
};
type ToastItem = ToastInput & { id: number };

export function toast(t: ToastInput) {
  window.dispatchEvent(new CustomEvent<ToastInput>("rs-toast", { detail: t }));
}

const OK_DISMISS_MS = 6000;
let nextId = 1;

export function ToastHost() {
  const [items, setItems] = useState<ToastItem[]>([]);
  // the shown toasts, for dismiss (its onDismiss runs outside the state updater, once)
  const shown = useRef<ToastItem[]>([]);
  const dismiss = (id: number) => {
    const item = shown.current.find((x) => x.id === id);
    if (!item) return;
    shown.current = shown.current.filter((x) => x.id !== id);
    setItems(shown.current);
    try {
      item.onDismiss?.();
    } catch (e) {
      console.warn(`a toast's onDismiss failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  const dismissRef = useRef(dismiss);
  useEffect(() => {
    dismissRef.current = dismiss;
  });

  useEffect(() => {
    const onToast = (e: Event) => {
      const t = (e as CustomEvent<ToastInput>).detail;
      const item: ToastItem = { kind: "err", ...t, id: nextId++ };
      shown.current = [...shown.current, item];
      setItems(shown.current);
      if (item.kind === "ok") {
        setTimeout(() => dismissRef.current(item.id), OK_DISMISS_MS);
      }
    };
    window.addEventListener("rs-toast", onToast);
    return () => window.removeEventListener("rs-toast", onToast);
  }, []);

  if (items.length === 0) return null;
  return (
    <div className="rs-toasthost">
      {items.map((t) => (
        <div key={t.id} className={`rs-toast ${t.kind === "ok" ? "ok" : ""}`}>
          <div>
            <div className="t">{t.title}</div>
            {t.detail && <div className="d">{t.detail}</div>}
          </div>
          {t.action && (
            <span
              className="x"
              style={{ textDecoration: "underline", textUnderlineOffset: 2 }}
              onClick={() => {
                t.action?.run();
                dismiss(t.id);
              }}
            >
              {t.action.label}
            </span>
          )}
          <span
            className="x"
            onClick={() => dismiss(t.id)}
          >
            ×
          </span>
        </div>
      ))}
    </div>
  );
}

export function Banner({ children }: { children: ReactNode }) {
  return <div className="rs-banner">{children}</div>;
}
