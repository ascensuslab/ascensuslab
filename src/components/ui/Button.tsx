"use client";

// THE button (drop 12, ADDENDUM-12 §1): one component, four variants, two
// sizes. Variant sets fill + weight; size sets type — never both, so a footer
// pair can never be asymmetric. The primary is NEVER coloured; danger exists
// only inside a confirm step; labels are sentence case.

import type { ButtonHTMLAttributes, ReactNode } from "react";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "solid" | "ghost" | "danger" | "quiet";
  size?: "md" | "sm";
  block?: boolean;
  /** mono keyboard hint rendered at 60% opacity, e.g. "⌘⏎" */
  hint?: string;
  /** leading Lucide icon, e.g. <Sparkles size={13} strokeWidth={2}/> —
   *  .rs-btn's gap spaces it; currentColor follows variant + disabled */
  icon?: ReactNode;
};

export default function Button({
  variant = "solid",
  size = "md",
  block,
  hint,
  icon,
  className,
  children,
  type,
  ...rest
}: Props) {
  const cls = [
    "rs-btn",
    variant !== "solid" && variant,
    size === "sm" && "sm",
    block && "block",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <button type={type ?? "button"} className={cls} {...rest}>
      {icon}
      {children}
      {hint && <span className="hint">{hint}</span>}
    </button>
  );
}

/** The reason line under a blocked primary (§1a): required whenever the user
 *  can do something about the block — "pick a template first (top bar)". */
export function BlockWhy({ children }: { children: ReactNode }) {
  return <div className="rs-blockwhy">{children}</div>;
}
