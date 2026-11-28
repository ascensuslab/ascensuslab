"use client";

// Confirm dialog — sheet.css .rs-dialog, centred over a scrim. Esc cancels. The destructive confirm for actions from bars
// or menus with no anchoring panel. Also exports a promise-based `confirm()` (CustomEvent pattern, like toast) so hooks
// can ask, and `ask()` for a question with a second way forward (`altLabel`); never use `window.confirm()`. Mount
// <ConfirmHost/> once in layout.

import { useEffect, useRef, useState, type ReactNode } from "react";
import Button from "@/components/ui/Button";

function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  altLabel,
  danger,
  busy,
  onConfirm,
  onAlt,
  onCancel,
}: {
  open: boolean;
  title: string;
  children?: ReactNode;
  confirmLabel?: string;
  /** null = no Cancel button (Esc and the scrim still cancel) */
  cancelLabel?: string | null;
  altLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onAlt?: () => void;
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
          {cancelLabel !== null && (
            <Button variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
              {cancelLabel}
            </Button>
          )}
          {altLabel && onAlt && (
            <Button variant="ghost" size="sm" onClick={onAlt} disabled={busy}>
              {altLabel}
            </Button>
          )}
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
  /** null = no Cancel button (Esc and the scrim still cancel) */
  cancelLabel?: string | null;
  danger?: boolean;
};
/** `ask()`'s options: a second way forward beside the confirm */
export type AskOpts = ConfirmOpts & { altLabel: string };
/** what `ask()` answers: the confirm, the alternative, or null (cancelled) */
export type AskAnswer = "confirm" | "alt" | null;

const EVT = "rs-confirm";
type ConfirmEvent = ConfirmOpts & { altLabel?: string; resolve: (a: AskAnswer) => void };

const request = (detail: Omit<ConfirmEvent, "resolve">): Promise<AskAnswer> =>
  new Promise((resolve) => {
    window.dispatchEvent(new CustomEvent<ConfirmEvent>(EVT, { detail: { ...detail, resolve } }));
  });

/** Ask from anywhere (components OR hooks): `if (await confirm({...})) ...` */
export function confirm(opts: ConfirmOpts): Promise<boolean> {
  return request(opts).then((a) => a === "confirm");
}

/** Ask with two ways forward: `switch (await ask({ ..., altLabel }))` → "confirm" · "alt" · null */
export function ask(opts: AskOpts): Promise<AskAnswer> {
  return request(opts);
}

/** Mounted once in the root layout; renders whatever `confirm()` asks. */
export function ConfirmHost() {
  const [req, setReq] = useState<ConfirmEvent | null>(null);
  const open = useRef<ConfirmEvent | null>(null);
  useEffect(() => {
    // a new question while one is up replaces it: the one up is answered "cancelled", never left waiting
    const on = (e: Event) => {
      open.current?.resolve(null);
      open.current = (e as CustomEvent<ConfirmEvent>).detail;
      setReq(open.current);
    };
    window.addEventListener(EVT, on);
    return () => window.removeEventListener(EVT, on);
  }, []);
  const settle = (a: AskAnswer) => {
    req?.resolve(a);
    open.current = null;
    setReq(null);
  };
  if (!req) return null;
  return (
    <ConfirmDialog
      open
      title={req.title}
      confirmLabel={req.confirmLabel}
      cancelLabel={req.cancelLabel === undefined ? "Cancel" : req.cancelLabel}
      altLabel={req.altLabel}
      danger={req.danger ?? true}
      onConfirm={() => settle("confirm")}
      onAlt={() => settle("alt")}
      onCancel={() => settle(null)}
    >
      {req.body}
    </ConfirmDialog>
  );
}
