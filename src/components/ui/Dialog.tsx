"use client";

// Confirm dialog — sheet.css .rs-dialog, centred over a scrim. Esc cancels.
// Replaces the old window.confirm() calls in the redesigned surfaces.

import { useEffect, type ReactNode } from "react";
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
