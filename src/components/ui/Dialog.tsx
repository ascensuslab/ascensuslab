"use client";

// Confirm dialog — sheet.css .rs-dialog, centred over a scrim. Esc cancels.
// Drop 12 (§8): tier-2 destructive confirm for actions triggered from bars or
// menus with no anchoring panel. Also exports a promise-based `confirm()`
// service (CustomEvent pattern, same as toast) so hooks — not just components
// — can ask; `window.confirm()` is dead. Mount <ConfirmHost/> once in layout.

import { useEffect, useState, type ReactNode } from "react";
import Button from "@/components/ui/Button";

export default function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  danger,
  busy,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  children?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onCancel]);

  if (!open) return null;
  return (
    <div className="rs-modal-ov" onClick={onCancel}>
      <div className="rs-dialog" onClick={(e) => e.stopPropagation()}>
        <h3>{title}</h3>
        {typeof children === "string" ? <p>{children}</p> : children}
        <div className="row">
          <Button variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button
            variant={danger ? "danger" : "solid"}
            size="sm"
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? "…" : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ── the promise service ─────────────────────────────────────────────────────
export type ConfirmOpts = {
  title: string;
  body?: string;
  /** verb + object, never "Yes"/"Confirm" — "Delete 3 results" */
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
};

const EVT = "rs-confirm";
type ConfirmEvent = ConfirmOpts & { resolve: (ok: boolean) => void };

/** Ask from anywhere (components OR hooks): `if (await confirm({...})) ...` */
export function confirm(opts: ConfirmOpts): Promise<boolean> {
  return new Promise((resolve) => {
    window.dispatchEvent(new CustomEvent<ConfirmEvent>(EVT, { detail: { ...opts, resolve } }));
  });
}

/** Mounted once in the root layout; renders whatever `confirm()` asks. */
export function ConfirmHost() {
  const [req, setReq] = useState<ConfirmEvent | null>(null);
  useEffect(() => {
    const on = (e: Event) => setReq((e as CustomEvent<ConfirmEvent>).detail);
    window.addEventListener(EVT, on);
    return () => window.removeEventListener(EVT, on);
  }, []);
  const settle = (ok: boolean) => {
    req?.resolve(ok);
    setReq(null);
  };
  if (!req) return null;
  return (
    <ConfirmDialog
      open
      title={req.title}
      confirmLabel={req.confirmLabel}
      cancelLabel={req.cancelLabel ?? "Cancel"}
      danger={req.danger ?? true}
      onConfirm={() => settle(true)}
      onCancel={() => settle(false)}
    >
      {req.body}
    </ConfirmDialog>
  );
}
