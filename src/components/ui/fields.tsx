"use client";

// Form primitives — sheet.css .rs-textarea/.rs-hint/.rs-check. (Label, Input, Select, Seg,
// NumInput and the ParamRow slider served the image inspector and went with the image pipeline,
// 2026-09-26 — tag image-pipeline-final.)

import { type ReactNode, type TextareaHTMLAttributes } from "react";

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const { className, ...rest } = props;
  return <textarea className={["rs-textarea", className].filter(Boolean).join(" ")} {...rest} />;
}

export function Hint({ bad, children }: { bad?: boolean; children: ReactNode }) {
  return <p className={`rs-hint ${bad ? "bad" : ""}`}>{children}</p>;
}

export function Check({
  on,
  onChange,
  children,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  children: ReactNode;
}) {
  return (
    <span
      className={`rs-check ${on ? "on" : ""}`}
      role="checkbox"
      aria-checked={on}
      onClick={() => onChange(!on)}
    >
      <i />
      {children}
    </span>
  );
}
