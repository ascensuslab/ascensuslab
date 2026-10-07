"use client";

// The Run sheet's frame (2026-10-07, slice U2; CHANGES.md "Run sheet (new)"): the desktop sheet — `.st-sheet` with bottom 16
// (no bar), radius 24, --raised, --shadow-pop — with the 52 px header (the workflow's name 15/700 · the step chips in
// product words · "Preset · none ▾" · "Open in editor" · ✕), the body = the form (it scrolls; max 760) · 1 px line · the run
// column 228 (`.st-run.md-run`: the cost, the note, the app's line, "Save as preset" 36, Run ⌘⏎ 44; blocked = "—" + the
// reasons as underlined buttons, Run at .45 — Save as preset only while nothing is filled: a preset may be partial); and the phone sheet (full height: the grabber, the name, ✕, the chip
// line; one column; the cost + Run 132×48 pinned with the safe area). Presentational.

import { Fragment, type ReactNode } from "react";
import Link from "next/link";
import { RS_WORDS } from "@/components/run/runSheetView";

/** money and clocks in mono inside a sentence ("+ Gemini 3.8 Flash ≈ $0.01 · app", "14 s × $0.0612 / s") */
export function Mono({ text }: { text: string }) {
  const parts = text.split(/((?:≈ |≤ )?\$[\d.,]+|\b\d+:\d{2}\b)/);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <span key={i} className="num">
            {p}
          </span>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}

export function RunColumn({
  count,
  countRest,
  reasons,
  big,
  note,
  app,
  runText,
  showSave,
  saveEnabled,
  onReason,
  onSave,
  onRun,
}: {
  /** a list: "12" (mono 28) + "clips · 2:26 total" */
  count?: number | null;
  countRest?: string | null;
  reasons: readonly string[];
  big: string;
  note: string;
  app: string | null;
  runText: string;
  showSave: boolean;
  /** Save as preset is NOT tied to the reasons (a preset may be partial): dimmed only when nothing is filled */
  saveEnabled?: boolean;
  onReason: (why: string) => void;
  onSave: () => void;
  onRun: () => void;
}) {
  const blocked = reasons.length > 0;
  return (
    <div className="st-run md-run rsh-run">
      {count ? (
        <>
          <span className="rsh-n num">{count}</span>
          <span className="rsh-nrest">
            <Mono text={countRest ?? ""} />
          </span>
        </>
      ) : null}
      <span className="rsh-sp" />
      {blocked ? (
        <>
          <span className="rsh-big num dim">—</span>
          <div className="rsh-why">
            {reasons.map((r) => (
              <button key={r} type="button" className="why" onClick={() => onReason(r)}>
                {r}
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <span className="rsh-big num">{big}</span>
          {note && (
            <span className="rsh-note">
              <Mono text={note} />
            </span>
          )}
          {app && (
            <span className="rsh-app">
              <Mono text={app} />
            </span>
          )}
        </>
      )}
      {showSave && (
        <button type="button" className="rsh-save" aria-disabled={!saveEnabled} onClick={() => saveEnabled && onSave()}>
          {RS_WORDS.savePreset}
        </button>
      )}
      <button type="button" className="st-primary rsh-go" aria-disabled={blocked} onClick={onRun}>
        {runText} <span className="k">{RS_WORDS.keys}</span>
      </button>
    </div>
  );
}

/** the phone's pinned bar: the cost + its line (or the first reason) · Run 132×48 */
export function PhoneBar({ reasons, big, line, runText, onReason, onRun }: {
  reasons: readonly string[];
  big: string;
  line: string;
  runText: string;
  onReason: (why: string) => void;
  onRun: () => void;
}) {
  const blocked = reasons.length > 0;
  return (
    <div className="rsh-ph-bar">
      <div className="c">
        <span className="b num">{blocked ? "—" : big}</span>
        {blocked ? (
          <button type="button" className="l why" onClick={() => onReason(reasons[0])}>
            {reasons[0]}
          </button>
        ) : (
          <span className="l">
            <Mono text={line} />
          </span>
        )}
      </div>
      <button type="button" className="st-primary rsh-pgo" aria-disabled={blocked} onClick={onRun}>
        {runText}
      </button>
    </div>
  );
}

export default function RunFrame({
  phone,
  name,
  chips,
  presetSlot,
  editorHref,
  wide,
  form,
  column,
  phoneBar,
  overlay,
  onClose,
}: {
  phone: boolean;
  name: string;
  /** the steps that cost, in product words (a free step is never shown — FR) */
  chips: readonly string[];
  presetSlot?: ReactNode;
  editorHref?: string | null;
  /** a list: the form widens to 1040 */
  wide?: boolean;
  form: ReactNode;
  column: ReactNode;
  phoneBar: ReactNode;
  /** the Save as preset dialog, the trim, the finder — over the sheet */
  overlay?: ReactNode;
  onClose: () => void;
}) {
  if (phone) {
    return (
      <div className="rsh-phone" role="dialog" aria-label={name || "Run"}>
        <div className="rsh-ph-head">
          <span className="rsh-grab" aria-hidden />
          <div className="r">
            <span className="n">{name}</span>
            <button type="button" className="rsh-x lg" aria-label="Close" title="Close" onClick={onClose}>
              ✕
            </button>
          </div>
          {chips.length > 0 && <span className="ch">{chips.join(" → ")}</span>}
        </div>
        <div className="rsh-ph-body">{form}</div>
        {phoneBar}
        {overlay}
      </div>
    );
  }
  return (
    <div className="st-sheet rsh-sheet" role="dialog" aria-label={name || "Run"}>
      <div className="st-sheet-head rsh-head">
        <span className="rsh-name">{name}</span>
        <span className="rsh-chips">
          {chips.map((c, i) => (
            <Fragment key={`${c}-${i}`}>
              {i > 0 && <span className="arr">→</span>}
              <span className="rsh-chip">{c}</span>
            </Fragment>
          ))}
        </span>
        <span className="st-spacer" />
        {presetSlot}
        {editorHref && (
          <Link className="rsh-editor" href={editorHref}>
            {RS_WORDS.openInEditor}
          </Link>
        )}
        <button type="button" className="rsh-x" aria-label="Close" title="Close · esc" onClick={onClose}>
          ✕
        </button>
      </div>
      <div className="rsh-body">
        <div className="rsh-form">
          <div className={`rsh-fmax${wide ? " wide" : ""}`}>{form}</div>
        </div>
        {column}
      </div>
      {overlay}
    </div>
  );
}
