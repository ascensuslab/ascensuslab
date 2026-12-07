"use client";

// Feedback primitives — sheet.css .rs-toast/.rs-empty/.rs-banner/.rs-skeleton.
// Toasts: bottom-right, stacked upward, 380px max; errors persist until dismissed, success auto-dismisses at 6s.
// Fire from anywhere: toast({ kind, title, detail }) — <ToastHost/> renders. `onDismiss` runs once when the toast leaves
// (its ×, its action, or the 6 s timeout).

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";

export type ToastInput = {
  kind?: "ok" | "err";
  title: string;
  detail?: string;
  /** Optional inline action (drop 9's add-to-model Undo). Runs, then dismisses. */
  action?: { label: string; run: () => void };
  /** RD5a: an optional link after the action (« Open Trash »); following it dismisses the toast */
  link?: { label: string; href: string };
  /** runs once when the toast leaves (× · its action · an ok toast's 6 s) */
  onDismiss?: () => void;
  /** an ok toast's time on screen (default 6 s) */
  ms?: number;
  /** RD1c: a name for the toast — a later toast with the same key takes its place; dismissToast(key) takes it away */
  key?: string;
  /** RD1c: an ok toast that stays until replaced or dismissed (a "Saving…" while a call runs) */
  sticky?: boolean;
};
type ToastItem = ToastInput & { id: number };

export function toast(t: ToastInput) {
  window.dispatchEvent(new CustomEvent<ToastInput>("rs-toast", { detail: t }));
}

/** RD1c: take away the toast shown under this key (nothing when there is none) */
export function dismissToast(key: string) {
  window.dispatchEvent(new CustomEvent<string>("rs-toast-dismiss", { detail: key }));
}

const OK_DISMISS_MS = 6000;
/** RD1r: the site's standard Undo window — a toast that carries an Undo stays this long (Trash, All outfits' Assign) */
export const UNDO_MS = 10_000;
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
      // a keyed toast takes the place of the one shown under its key (that one leaves without its onDismiss)
      const at = item.key ? shown.current.findIndex((x) => x.key === item.key) : -1;
      shown.current = at < 0 ? [...shown.current, item] : shown.current.map((x, i) => (i === at ? item : x));
      setItems(shown.current);
      if (item.kind === "ok" && !item.sticky) {
        setTimeout(() => dismissRef.current(item.id), item.ms ?? OK_DISMISS_MS);
      }
    };
    const onDismiss = (e: Event) => {
      const key = (e as CustomEvent<string>).detail;
      for (const x of shown.current.filter((y) => y.key === key)) dismissRef.current(x.id);
    };
    window.addEventListener("rs-toast", onToast);
    window.addEventListener("rs-toast-dismiss", onDismiss);
    return () => {
      window.removeEventListener("rs-toast", onToast);
      window.removeEventListener("rs-toast-dismiss", onDismiss);
    };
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
          {t.link && (
            <Link className="x" href={t.link.href} style={{ textDecoration: "underline", textUnderlineOffset: 2, color: "inherit" }} onClick={() => dismiss(t.id)}>
              {t.link.label}
            </Link>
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
