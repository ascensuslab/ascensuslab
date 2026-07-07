"use client";

// Labeled, copyable text block — the Instruction / Description fields on
// describe cards (tab + History). `onUse` renders the "Use as prompt →" action.

import { useState } from "react";

export default function CopyField({
  label,
  text,
  onUse,
}: {
  label: string;
  text: string;
  onUse?: () => void;
}) {
  const [copied, setCopied] = useState(false);

  return (
    <div className="copy-field">
      <div className="copy-field-head">
        <span className="copy-field-label">{label}</span>
        {onUse && (
          <button type="button" className="add-lora add-lora--accent" onClick={onUse}>
            Use as prompt →
          </button>
        )}
        <button
          type="button"
          className="add-lora"
          onClick={() => {
            navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 1200);
          }}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <div className="copy-field-text">{text}</div>
    </div>
  );
}
