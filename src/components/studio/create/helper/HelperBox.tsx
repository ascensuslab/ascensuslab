"use client";

// The helper box (Create · Studio slice 2, 2026-12-01 — handoff section 4): the left box of the dock, 448 px. Its top
// row switches tools, then fold; folded, a small box (196 px) with what the tool runs on and its state, and the composer
// takes the room. The tools are one list (HELPER_TOOLS below): a new tool is one entry — its key, its tab (label, icon),
// its panel and its two folded lines — and the box draws it. Slice 2 has Prompt; Keyframe, Cut-out and Depth join next.

import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "@/components/blueprints/bits";
import { PromptPanel, promptFolded, type PromptToolProps } from "./PromptTool";

/** what every tool is handed: the Prompt tool's state (the composer stamps and restores it), the page's actions */
export type HelperToolProps = PromptToolProps;
export type HelperTool = {
  key: string;
  label: string;
  icon: ReactNode;
  panel: (p: HelperToolProps) => ReactNode;
  /** folded: its first line (what it runs on) and its state line */
  folded: (p: HelperToolProps) => { head: ReactNode; state: ReactNode };
};

export const HELPER_TOOLS: readonly HelperTool[] = [
  { key: "prompt", label: "Prompt", icon: Icon.spark(13), panel: (p) => <PromptPanel {...p} />, folded: promptFolded },
];

const TOOL_KEY = "studio-helper:tool";

export default function HelperBox(p: HelperToolProps) {
  const { h } = p;
  const [tool, setTool] = useState(HELPER_TOOLS[0].key);
  useEffect(() => {
    try {
      const k = localStorage.getItem(TOOL_KEY);
      if (k && HELPER_TOOLS.some((t) => t.key === k)) queueMicrotask(() => setTool(k));
    } catch {}
  }, []);
  const pick = (k: string) => {
    setTool(k);
    try {
      localStorage.setItem(TOOL_KEY, k);
    } catch {}
  };
  const cur = HELPER_TOOLS.find((t) => t.key === tool) ?? HELPER_TOOLS[0];

  if (!h.open) {
    const f = cur.folded(p);
    return (
      <section className="cs-box hb folded" aria-label={`Helper · ${cur.label}`}>
        <div className="hb-fhd">
          {f.head}
          <button type="button" className="hb-ib up" onClick={() => h.setOpen(true)} aria-label={`Open the helper · ${cur.label}`} title="Open">
            {Icon.chevron(13)}
          </button>
        </div>
        <div className="hb-frow">{f.state}</div>
      </section>
    );
  }
  return (
    <section className="cs-box hb" aria-label="Helper">
      <div className="hb-top">
        <div className="hb-tabs" role="tablist" aria-label="Helper tools">
          {HELPER_TOOLS.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={t.key === cur.key} className={t.key === cur.key ? "on" : undefined} onClick={() => pick(t.key)}>
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>
        <button type="button" className="hb-ib" onClick={() => h.setOpen(false)} aria-label="Fold the helper" title="Fold">
          {Icon.chevron(13)}
        </button>
      </div>
      <div className="hb-panel" role="tabpanel">
        {cur.panel(p)}
      </div>
    </section>
  );
}
