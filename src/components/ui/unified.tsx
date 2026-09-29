"use client";

// Drop-12 primitives (ADDENDUM-12) — the unified component layer's React side.
// Each maps 1:1 onto a unify.css block; nothing here invents styling.

import type { ReactNode } from "react";

/** §5 · in-tile failure — word · verbatim reason · money fact (+ optional retry);
 *  min = boxes under ~90px show the word only */
export function TileFail({ word, reason, hint, money, min, onRetry, retryLabel }: {
  word: string;
  reason?: string;
  /** a second line under the reason (a swap past the worker's 900 s: "try a smaller batch") */
  hint?: string;
  money?: string;
  min?: boolean;
  onRetry?: () => void;
  retryLabel?: ReactNode;
}) {
  return (
    <span className={["rs-tilefail", min && "min"].filter(Boolean).join(" ")}>
      <em>{word}</em>
      {reason && <span>{reason}</span>}
      {hint && <span className="hint">{hint}</span>}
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
