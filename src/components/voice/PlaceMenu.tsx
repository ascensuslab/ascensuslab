"use client";

// The Place menu (RV1b) — Auto, then every place under its group's label — on its own (OP3 / VE-7: the Studio's Her
// voice control uses it without pulling in "Make her say", RealVoicePanel), with the two small glyphs both menus draw.

import { useMemo, useRef, useState } from "react";
import AnchoredPop from "@/components/ui/AnchoredPop";
import type { VoicePlace } from "@/lib/voice/places";

export const Chevron = () => (
  <svg width={11} height={11} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 9l6 6 6-6" />
  </svg>
);
export const Tick = () => (
  <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

/** the Place menu: Auto, then every place under its group's label */
export function PlaceMenu({ places, value, onPick, disabled }: { places: readonly VoicePlace[]; value: string; onPick: (id: string) => void; disabled?: boolean }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const groups = useMemo(() => {
    const out: { group: string; items: VoicePlace[] }[] = [];
    for (const p of places) {
      const g = out.find((x) => x.group === p.group);
      if (g) g.items.push(p);
      else out.push({ group: p.group, items: [p] });
    }
    return out;
  }, [places]);
  const cur = value === "auto" ? "Auto" : (places.find((p) => p.id === value)?.label ?? value);
  const row = (id: string, label: string, title?: string) => (
    <button
      key={id}
      type="button"
      role="menuitemradio"
      aria-checked={id === value}
      className={`rv-row${id === value ? " on" : ""}`}
      title={title}
      onClick={() => {
        onPick(id);
        setOpen(false);
      }}
    >
      <span className="ck">{id === value ? <Tick /> : null}</span>
      <span className="nm">{label}</span>
    </button>
  );
  return (
    <>
      <button ref={btn} type="button" className="rv-menu" aria-haspopup="menu" aria-expanded={open} disabled={disabled} onClick={() => setOpen((o) => !o)} data-rv-place={value}>
        <span className="v">{cur}</span>
        <Chevron />
      </button>
      <AnchoredPop anchor={btn} open={open} onClose={() => setOpen(false)} className="rv-pop" role="menu" label="Place">
        {row("auto", "Auto", "The place is chosen from what she says")}
        {groups.map((g) => (
          <div key={g.group} role="group" aria-label={g.group}>
            <div className="g">{g.group}</div>
            {g.items.map((p) => row(p.id, p.label, p.ready ? undefined : "Only its room echo for now: its background sounds are not imported"))}
          </div>
        ))}
      </AnchoredPop>
    </>
  );
}
