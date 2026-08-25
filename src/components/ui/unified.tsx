"use client";

// Drop-12 primitives (ADDENDUM-12) — the unified component layer's React side.
// Each maps 1:1 onto a unify.css block; nothing here invents styling.

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { ChevronDown, X as XIcon } from "lucide-react";

/** §1 · micro-label — every section/group/day/rail header; sm = inside components */
export function Cap({ sm, className, children }: { sm?: boolean; className?: string; children: ReactNode }) {
  return <h4 className={["rs-cap", sm && "sm", className].filter(Boolean).join(" ")}>{children}</h4>;
}

/** §3 · THE close/remove × — always visible on persistent objects, hover-revealed
 *  inside media tiles (the tile scopes that itself); glass on scrims */
export function X({ glass, label = "Remove", className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { glass?: boolean; label?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={["rs-x", glass && "glass", className].filter(Boolean).join(" ")}
      {...rest}
    >
      <XIcon size={13} strokeWidth={2} />
    </button>
  );
}

/** §4 · state word — dot + lowercase mono, colour by job state only */
export function StateWord({ state, children }: {
  state: "ok" | "err" | "dim" | "plain";
  children: ReactNode;
}) {
  return <span className={`rs-state ${state === "plain" ? "" : state}`}>{children}</span>;
}

/** §5 · in-tile failure — word · verbatim reason · money fact (+ optional retry);
 *  min = boxes under ~90px show the word only */
export function TileFail({ word, reason, money, min, onRetry, retryLabel }: {
  word: string;
  reason?: string;
  money?: string;
  min?: boolean;
  onRetry?: () => void;
  retryLabel?: ReactNode;
}) {
  return (
    <span className={["rs-tilefail", min && "min"].filter(Boolean).join(" ")}>
      <em>{word}</em>
      {reason && <span>{reason}</span>}
      {money && <span className="money">{money}</span>}
      {onRetry && (
        <button type="button" className="rs-btn ghost sm"
          onClick={(e) => { e.stopPropagation(); onRetry(); }}>
          {retryLabel ?? "Retry"}
        </button>
      )}
    </span>
  );
}

/** §13 · passive value badge — 1288×1712 · e2e-bulk · ×2 */
export function Pill({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={["rs-pill", className].filter(Boolean).join(" ")}>{children}</span>;
}

/** §13 · trigger chip — anything that opens a popover (template/account/model/batches) */
export function ChipTrigger({ children, mono, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { mono?: ReactNode }) {
  return (
    <button type="button" className={["rs-chip-trigger", className].filter(Boolean).join(" ")} {...rest}>
      {children}
      {mono != null && <span className="mono">{mono}</span>}
      <ChevronDown size={12} strokeWidth={2} aria-hidden />
    </button>
  );
}

/** §16 · label/value row — key is a sm cap, value mono tabular right-aligned */
export function KV({ k, v }: { k: ReactNode; v: ReactNode }) {
  return (
    <div className="rs-kv">
      <span className="k">{k}</span>
      <span className="v">{v}</span>
    </div>
  );
}

/** §10 · THE selection bar — count · quiet fact · verbs · Done esc (rightmost).
 *  Sticky bottom of the scroll region via CSS; callers pass verbs as children
 *  in the canonical order and Done via onDone. */
export function Selbar({ count, breakdown, why, children, onDone }: {
  count: number;
  breakdown?: ReactNode;
  why?: ReactNode;
  children?: ReactNode;
  onDone: () => void;
}) {
  return (
    <div className="rs-selbar">
      <span className="count"><b>{count}</b> selected{breakdown != null && <> · {breakdown}</>}</span>
      {why != null ? <span className="why">{why}</span> : <span className="why" />}
      {children}
      <button type="button" className="rs-btn ghost sm" onClick={onDone}>
        Done<span className="hint">esc</span>
      </button>
    </div>
  );
}
