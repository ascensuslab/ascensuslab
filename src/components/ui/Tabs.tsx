"use client";

// Inspector tab bar — sheet.css .rs-tabs (underline-style, 2px ink border).

import type { ReactNode } from "react";

export type TabDef<T extends string> = {
  id: T;
  label: string;
  icon?: ReactNode;
  /** small neutral pill after the label, e.g. "beta" */
  badge?: string;
};

export default function Tabs<T extends string>({
  tabs,
  active,
  onSelect,
}: {
  tabs: readonly TabDef<T>[];
  active: T;
  onSelect: (id: T) => void;
}) {
  return (
    <div className="rs-tabs" role="tablist">
      {tabs.map((t) => (
        <a
          key={t.id}
          role="tab"
          aria-selected={t.id === active}
          className={t.id === active ? "it on" : "it"}
          onClick={() => onSelect(t.id)}
        >
          {t.icon}
          {t.label}
          {t.badge && <span className="rs-pill">{t.badge}</span>}
        </a>
      ))}
    </div>
  );
}
