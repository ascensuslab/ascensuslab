"use client";

// Primary/ghost/danger button — design 3a sheet.css .rs-btn family.
// The primary is NEVER coloured (design rule #3): solid ink light, near-white dark.

import type { ButtonHTMLAttributes } from "react";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "solid" | "ghost" | "danger";
  size?: "md" | "sm";
  block?: boolean;
  /** mono keyboard hint rendered at 60% opacity, e.g. "⌘⏎" */
  hint?: string;
};

export default function Button({
  variant = "solid",
  size = "md",
  block,
  hint,
  className,
  children,
  type,
  ...rest
}: Props) {
  const cls = [
    "rs-btn",
    variant === "ghost" && "rs-btn-ghost",
    variant === "danger" && "rs-btn-danger",
    size === "sm" && "rs-btn-sm",
    block && "rs-btn-block",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <button type={type ?? "button"} className={cls} {...rest}>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </button>
  );
}
