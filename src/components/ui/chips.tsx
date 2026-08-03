"use client";

// Chip family — sheet.css .rs-chip / .rs-chip-outline / .rs-tag / .rs-lora-chip.
// Filter chips fill solid when active; outline chips are the quieter scope kind.

import type { ButtonHTMLAttributes, ReactNode } from "react";

type ChipProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  on?: boolean;
  outline?: boolean;
};

export function Chip({ on, outline, className, children, ...rest }: ChipProps) {
  const cls = [
    "rs-chip",
    outline && "rs-chip-outline",
    on && "on",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <button type="button" className={cls} aria-pressed={on || undefined} {...rest}>
      {children}
    </button>
  );
}

/** Green state tag on group headers, e.g. "ON" / "2 LORAS" */
export function Tag({ children }: { children: ReactNode }) {
  return <span className="rs-tag">{children}</span>;
}

/** Mono LoRA name chip, e.g. inside prompts/meta rails */
export function LoraChip({ children }: { children: ReactNode }) {
  return <span className="rs-lora-chip">{children}</span>;
}
