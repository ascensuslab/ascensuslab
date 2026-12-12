"use client";

// Confirm dialog — sheet.css .rs-dialog, centred over a scrim. Esc cancels. The destructive confirm for actions from bars
// or menus with no anchoring panel. Also exports a promise-based `confirm()` (CustomEvent pattern, like toast) so hooks
// can ask, and `ask()` for a question with a second way forward (`altLabel`); never use `window.confirm()`. Mount
// <ConfirmHost/> once in layout. DN3 (2026-12-12): `confirmChecks()` — the same dialog with check boxes under its body (each
// with optional thumbnails), the confirm's words following the ticks (`confirmLabelOf`); it answers the ticks, or null.
// The boxes may come later (`checks` a promise): the dialog opens at once with `waitingNote`, the confirm held until they come.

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
  waiting,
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
  /** DN3: the confirm held (the dialog still reading what it asks about); Cancel stays */
  waiting?: boolean;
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
            disabled={busy || waiting}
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
/** DN3: one check box under the dialog's body — its words, ticked or not at first, up to 4 thumbnails (image urls) */
export type ConfirmCheck = { key: string; label: string; on: boolean; thumbs?: readonly string[] };
/** DN3: `confirmChecks()`'s options — the boxes, and the confirm's words for the ticks as they stand (absent: confirmLabel) */
export type ConfirmChecksOpts = ConfirmOpts & {
  /** the boxes, or a promise of them: the dialog opens at once, `waitingNote` under the body, the confirm held until they
   *  come (a failed promise → no boxes) */
  checks: readonly ConfirmCheck[] | Promise<readonly ConfirmCheck[]>;
  waitingNote?: string;
  confirmLabelOf?: (on: Readonly<Record<string, boolean>>) => string;
};
/** `ask()`'s options: a second way forward beside the confirm */
export type AskOpts = ConfirmOpts & { altLabel: string };
/** what `ask()` answers: the confirm, the alternative, or null (cancelled) */
export type AskAnswer = "confirm" | "alt" | null;

const EVT = "rs-confirm";
type ConfirmEvent = ConfirmOpts & {
  altLabel?: string;
  checks?: readonly ConfirmCheck[];
  /** DN3: the boxes still to come (confirmChecks with a promise) */
  checksLater?: Promise<readonly ConfirmCheck[]>;
  waitingNote?: string;
  confirmLabelOf?: (on: Readonly<Record<string, boolean>>) => string;
  /** the answer, with the ticks as they stood (DN3: confirmChecks reads them) */
  resolve: (a: AskAnswer, ticks?: Readonly<Record<string, boolean>>) => void;
};

const request = (detail: Omit<ConfirmEvent, "resolve">): Promise<AskAnswer> =>
  new Promise((resolve) => {
    window.dispatchEvent(new CustomEvent<ConfirmEvent>(EVT, { detail: { ...detail, resolve } }));
  });

/** Ask from anywhere (components OR hooks): `if (await confirm({...})) ...` */
export function confirm(opts: ConfirmOpts): Promise<boolean> {
  return request(opts).then((a) => a === "confirm");
}

/** DN3: ask with check boxes → the ticks (key → on) when confirmed, null when cancelled */
export function confirmChecks(opts: ConfirmChecksOpts): Promise<Record<string, boolean> | null> {
  return new Promise((resolve) => {
    const { checks, ...rest } = opts;
    const later = checks instanceof Promise;
    const ev: ConfirmEvent = {
      ...rest,
      checks: later ? [] : checks,
      checksLater: later ? checks : undefined,
      resolve: (a, ticks) => resolve(a === "confirm" ? { ...(ticks ?? {}) } : null),
    };
    window.dispatchEvent(new CustomEvent<ConfirmEvent>(EVT, { detail: ev }));
  });
}

/** Ask with two ways forward: `switch (await ask({ ..., altLabel }))` → "confirm" · "alt" · null */
export function ask(opts: AskOpts): Promise<AskAnswer> {
  return request(opts);
}

/** Mounted once in the root layout; renders whatever `confirm()` asks. */
export function ConfirmHost() {
  const [req, setReq] = useState<ConfirmEvent | null>(null);
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [waiting, setWaiting] = useState(false);
  const open = useRef<ConfirmEvent | null>(null);
  useEffect(() => {
    // a new question while one is up replaces it: the one up is answered "cancelled", never left waiting
    const on = (e: Event) => {
      open.current?.resolve(null);
      const ev = (e as CustomEvent<ConfirmEvent>).detail;
      open.current = ev;
      setTicks(Object.fromEntries((ev.checks ?? []).map((c) => [c.key, c.on])));
      setReq(ev);
      setWaiting(!!ev.checksLater);
      // the boxes that come later land only on the question still up (never on one that replaced it)
      ev.checksLater
        ?.catch(() => [] as readonly ConfirmCheck[])
        .then((cs) => {
          if (open.current !== ev) return;
          setTicks(Object.fromEntries(cs.map((c) => [c.key, c.on])));
          setReq({ ...ev, checks: cs });
          setWaiting(false);
        });
    };
    window.addEventListener(EVT, on);
    return () => window.removeEventListener(EVT, on);
  }, []);
  const settle = (a: AskAnswer) => {
    req?.resolve(a, ticks);
    open.current = null;
    setReq(null);
    setWaiting(false);
  };
  if (!req) return null;
  return (
    <ConfirmDialog
      open
      title={req.title}
      confirmLabel={req.confirmLabelOf ? req.confirmLabelOf(ticks) : req.confirmLabel}
      cancelLabel={req.cancelLabel === undefined ? "Cancel" : req.cancelLabel}
      altLabel={req.altLabel}
      danger={req.danger ?? true}
      waiting={waiting}
      onConfirm={() => settle("confirm")}
      onAlt={() => settle("alt")}
      onCancel={() => settle(null)}
    >
      {req.checks?.length || waiting ? (
        <>
          {req.body && <p>{req.body}</p>}
          {waiting && req.waitingNote ? <p className="rs-checks-wait">{req.waitingNote}</p> : null}
          <div className="rs-checks">
            {(req.checks ?? []).map((c) => (
              <label key={c.key} className="rs-check" data-check={c.key}>
                <input type="checkbox" checked={!!ticks[c.key]} onChange={(e) => setTicks((t) => ({ ...t, [c.key]: e.target.checked }))} />
                <span className="w">{c.label}</span>
                {c.thumbs?.length ? (
                  <span className="th" aria-hidden="true">
                    {c.thumbs.slice(0, 4).map((u) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={u} src={u} alt="" loading="lazy" decoding="async" draggable={false} />
                    ))}
                  </span>
                ) : null}
              </label>
            ))}
          </div>
        </>
      ) : (
        req.body
      )}
    </ConfirmDialog>
  );
}
