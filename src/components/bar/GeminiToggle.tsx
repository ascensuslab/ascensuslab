"use client";

// Gemini on/off (REDESIGN_2026-09 §4). Two faces of one switch:
// - "card" (Bulk bar): title + a sub line ("… · ≈ $0.01 a clip") + the toggle, on --surface-3;
// - "sheet" (Studio's gear sheet): "Gemini" · "≈ $0.01 · app" · the toggle, then the sentence
//   that says what it does. Pure and props-driven.

import type { ReactNode } from "react";

export const GEMINI_EXPLAINER =
  "Watches the clip when you generate and fills the slots marked with a dotted line: who is replaced, who stays, facts to respect, your changes, body sizes.";

type Common = { on: boolean; onChange: (on: boolean) => void; disabled?: boolean };

function Switch({ on, onChange, disabled, label }: Common & { label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className={`st-toggle${on ? " on" : ""}`}
      disabled={disabled}
      onClick={() => onChange(!on)}
    />
  );
}

export default function GeminiToggle(
  props: Common &
    (
      | { variant: "card"; title?: ReactNode; sub: ReactNode }
      | { variant: "sheet"; cost?: ReactNode; explainer?: ReactNode }
    ),
) {
  if (props.variant === "card") {
    return (
      <div className="st-gem-card">
        <div className="m">
          <b>{props.title ?? "Enhance every clip’s prompt"}</b>
          <span>{props.sub}</span>
        </div>
        <Switch on={props.on} onChange={props.onChange} disabled={props.disabled} label="Prompt enhance" />
      </div>
    );
  }
  return (
    <div className="st-gem-sheet">
      <div className="hd">
        <b>Prompt enhance</b>
        <span>{props.cost ?? <><span className="num">≈ $0.01</span> · app</>}</span>
        <Switch on={props.on} onChange={props.onChange} disabled={props.disabled} label="Prompt enhance" />
      </div>
      <p>{props.explainer ?? GEMINI_EXPLAINER}</p>
    </div>
  );
}
