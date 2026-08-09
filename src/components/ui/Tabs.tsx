"use client";

// Inspector tab bar — sheet.css .rs-tabs (underline-style, 2px ink border).

export type TabDef<T extends string> = { id: T; label: string };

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
          {t.label}
        </a>
      ))}
    </div>
  );
}
