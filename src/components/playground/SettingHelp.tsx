"use client";

// HP1 (2026-11-30): a setting's label that explains itself. The label carries a dotted underline (the cue); its tip — the
// label in bold, then the help in everyday words (src/lib/models/settingHelp.ts) — opens on a mouse hover, on keyboard
// focus (Tab; Enter / Space toggle, Escape closes), and on a tap on phones (a second tap, a tap elsewhere or a scroll
// closes it). The tip is ShapePicker's (AR1): the popup glass `.hl-pop .st-tip`, portalled to <body> above the label
// (below it when there is no room), never taking a pointer. No help → the plain label, no cue.

import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { settingHelp } from "@/lib/models/settingHelp";

type At = { x: number; top: number; bottom: number; pinned: boolean };

function HelpPop({ id, head, text, at }: { id: string; head: string; text: string; at: At }) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const h = el?.offsetHeight ?? 0;
  const w = el?.offsetWidth ?? 0;
  const above = at.top - h - 6 >= 8;
  const left = Math.max(8, Math.min(window.innerWidth - w - 8, at.x - w / 2));
  return createPortal(
    <div ref={setEl} id={id} role="tooltip" className="hl-pop st-tip pg-help-tip" style={{ left, top: above ? at.top - h - 6 : at.bottom + 6, visibility: el ? "visible" : "hidden" }}>
      <b>{head}</b>
      <span>{text}</span>
    </div>,
    document.body,
  );
}

/** a setting's label with its help: `name` = the parameter's name, `description` = the schema's (the fallback) */
export default function HelpLabel({ name, label, description, className = "l" }: { name: string; label: string; description?: string | null; className?: string }) {
  const help = settingHelp(name, description);
  const id = `pg-help-${useId().replace(/:/g, "")}`;
  const ref = useRef<HTMLSpanElement>(null);
  const [at, setAt] = useState<At | null>(null);

  useEffect(() => {
    if (!at) return;
    const off = () => setAt(null);
    const outside = (e: globalThis.PointerEvent) => {
      if (ref.current && e.target instanceof Node && ref.current.contains(e.target)) return;
      setAt(null);
    };
    window.addEventListener("scroll", off, true);
    window.addEventListener("resize", off);
    document.addEventListener("pointerdown", outside, true);
    return () => {
      window.removeEventListener("scroll", off, true);
      window.removeEventListener("resize", off);
      document.removeEventListener("pointerdown", outside, true);
    };
  }, [at]);

  if (!help) return <span className={className}>{label}</span>;

  const show = (pinned: boolean) => {
    const r = ref.current?.getBoundingClientRect();
    if (r) setAt({ x: r.left + r.width / 2, top: r.top, bottom: r.bottom, pinned });
  };
  const toggle = () => (at?.pinned ? setAt(null) : show(true));

  return (
    <>
      <span
        ref={ref}
        className={`${className} pg-help`}
        role="button"
        tabIndex={0}
        aria-expanded={!!at}
        aria-describedby={at ? id : undefined}
        onPointerEnter={(e: PointerEvent<HTMLSpanElement>) => {
          if (e.pointerType === "mouse" && !at) show(false);
        }}
        onPointerLeave={(e: PointerEvent<HTMLSpanElement>) => {
          if (e.pointerType === "mouse" && !at?.pinned) setAt(null);
        }}
        // a click or a tap pins the tip open (a mouse's hover tip stays); the next one closes it
        onClick={toggle}
        onKeyDown={(e: KeyboardEvent<HTMLSpanElement>) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            toggle();
          } else if (e.key === "Escape" && at) {
            e.stopPropagation();
            setAt(null);
          }
        }}
        onFocus={(e) => {
          if (e.currentTarget.matches(":focus-visible")) show(false);
        }}
        onBlur={() => setAt(null)}
      >
        {label}
      </span>
      {at ? <HelpPop id={id} head={label} text={help.text} at={at} /> : null}
    </>
  );
}
