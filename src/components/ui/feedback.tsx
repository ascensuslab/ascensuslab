"use client";

// Feedback primitives — sheet.css .rs-toast/.rs-empty/.rs-banner/.rs-skeleton.
// Toast contract (Addendum 01): bottom-right, stacked upward, 380px max;
// errors persist until dismissed, success auto-dismisses at 6s.
// Fire from anywhere: toast({ kind, title, detail }) — <ToastHost/> renders.

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";

export type ToastInput = {
  kind?: "ok" | "err";
  title: string;
  detail?: string;
  /** Optional inline action (drop 9's add-to-model Undo). Runs, then dismisses. */
  action?: { label: string; run: () => void };
};
type ToastItem = ToastInput & { id: number };

export function toast(t: ToastInput) {
  window.dispatchEvent(new CustomEvent<ToastInput>("rs-toast", { detail: t }));
}

const OK_DISMISS_MS = 6000;
let nextId = 1;

export function ToastHost() {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(() => {
    const onToast = (e: Event) => {
      const t = (e as CustomEvent<ToastInput>).detail;
      const item: ToastItem = { kind: "err", ...t, id: nextId++ };
      setItems((prev) => [...prev, item]);
      if (item.kind === "ok") {
        setTimeout(
          () => setItems((prev) => prev.filter((x) => x.id !== item.id)),
          OK_DISMISS_MS,
        );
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
                setItems((prev) => prev.filter((x) => x.id !== t.id));
              }}
            >
              {t.action.label}
            </span>
          )}
          <span
            className="x"
            onClick={() => setItems((prev) => prev.filter((x) => x.id !== t.id))}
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

export function Empty({ title, detail, action, variant }: {
  title: ReactNode;
  detail?: ReactNode;
  /** at most ONE ghost sm action (§5) */
  action?: ReactNode;
  /** default = in-region dashed box · page = full-page · mini = popover/drawer */
  variant?: "page" | "mini";
}) {
  return (
    <div className={["rs-empty", variant].filter(Boolean).join(" ")}>
      <div className="t">{title}</div>
      {detail && <div className="d">{detail}</div>}
      {action}
    </div>
  );
}

export function Skeleton({
  className,
  style,
}: {
  className?: string;
  style?: CSSProperties;
}) {
  return <div className={["rs-skeleton", className].filter(Boolean).join(" ")} style={style} />;
}
