"use client";

// The helper box (Create · Studio slices 2–3, 2026-12-01 — handoff section 4): the left box of the dock, 448 px. Its
// top row switches tools, then fold; folded, a small box (196 px) with what the tool runs on and its state, and the
// composer takes the room. The tools are one list (HELPER_TOOLS below): a new tool is one entry — its key, its tab
// (label, icon), its panel and its two folded lines — drawn from the box's state (useHelperBox) and the page's actions.

import type { ReactNode } from "react";
import { Icon } from "@/components/blueprints/bits";
import { CUTOUT, DEPTH, type HelperToolKey } from "@/lib/studio/helperTools";
import type { StudioPic } from "@/lib/studio/play";
import { ImageToolPanel, imageToolFolded } from "./ImageTool";
import { KeyframePanel, keyframeFolded } from "./KeyframeTool";
import { PromptPanel, promptFolded } from "./PromptTool";
import { ToolIcon } from "./toolIcons";
import type { HelperBoxApi } from "./useHelperBox";

/** what every tool is handed: the box's state and the page's actions */
export type HelperCtx = {
  box: HelperBoxApi;
  /** the tool's button is the page's one black button (the composer's prompt is empty) */
  primary: boolean;
  /** the library sheet, filling this tool */
  onPick: (tool: HelperToolKey) => void;
  /** a picture of this tool seen big */
  onOpenPicture: (tool: HelperToolKey, url: string) => void;
  onTemplates: () => void;
  seconds: (url: string) => number | null;
  /** + : the composer's next picture */
  toComposer: (p: StudioPic) => void;
  /** its tag in the composer (img2), or null */
  inComposer: (url: string) => string | null;
};

export type HelperTool = {
  key: HelperToolKey;
  label: string;
  icon: ReactNode;
  panel: (c: HelperCtx) => ReactNode;
  /** folded: its first line (what it runs on) and its state line */
  folded: (c: HelperCtx) => { head: ReactNode; state: ReactNode };
};

export const HELPER_TOOLS: readonly HelperTool[] = [
  {
    key: "prompt",
    label: "Prompt",
    icon: Icon.spark(13),
    panel: (c) => (
      <PromptPanel
        h={c.box.prompt}
        primary={c.primary}
        onAddPicture={() => c.onPick("prompt")}
        onOpenPicture={(url) => c.onOpenPicture("prompt", url)}
        onTemplates={c.onTemplates}
        seconds={c.seconds}
      />
    ),
    folded: (c) => promptFolded({ h: c.box.prompt, primary: c.primary }),
  },
  {
    key: "keyframe",
    label: "Keyframe",
    icon: ToolIcon.keyframe(13),
    panel: (c) => (
      <KeyframePanel
        kf={c.box.kf}
        primary={c.primary}
        onPick={() => c.onPick("keyframe")}
        onOpenPicture={(url) => c.onOpenPicture("keyframe", url)}
        toComposer={c.toComposer}
        inComposer={c.inComposer}
      />
    ),
    folded: (c) => keyframeFolded({ kf: c.box.kf }),
  },
  ...([CUTOUT, DEPTH] as const).map(
    (spec): HelperTool => ({
      key: spec.key,
      label: spec.label,
      icon: ToolIcon[spec.key](13),
      panel: (c) => (
        <ImageToolPanel
          key={spec.key}
          t={spec.key === "cutout" ? c.box.cut : c.box.depth}
          primary={c.primary}
          onPick={() => c.onPick(spec.key)}
          onOpenPicture={(url) => c.onOpenPicture(spec.key, url)}
          toComposer={c.toComposer}
          inComposer={c.inComposer}
        />
      ),
      folded: (c) => imageToolFolded({ t: spec.key === "cutout" ? c.box.cut : c.box.depth, primary: c.primary, toComposer: c.toComposer, inComposer: c.inComposer }),
    }),
  ),
];

export default function HelperBox(c: HelperCtx) {
  const { box } = c;
  const cur = HELPER_TOOLS.find((t) => t.key === box.tool) ?? HELPER_TOOLS[0];

  if (!box.open) {
    const f = cur.folded(c);
    return (
      <section className="cs-box hb folded" aria-label={`Helper · ${cur.label}`}>
        <div className="hb-fhd">
          {f.head}
          <button type="button" className="hb-ib up" onClick={() => box.setOpen(true)} aria-label={`Open the helper · ${cur.label}`} title="Open">
            {Icon.chevron(13)}
          </button>
        </div>
        <div className="hb-frow">{f.state}</div>
      </section>
    );
  }
  return (
    <section className="cs-box hb" aria-label="Helper" data-tool={cur.key}>
      <div className="hb-top">
        <div className="hb-tabs" role="tablist" aria-label="Helper tools">
          {HELPER_TOOLS.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={t.key === cur.key} className={t.key === cur.key ? "on" : undefined} onClick={() => box.setTool(t.key)}>
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>
        <button type="button" className="hb-ib" onClick={() => box.setOpen(false)} aria-label="Fold the helper" title="Fold">
          {Icon.chevron(13)}
        </button>
      </div>
      <div className="hb-panel" role="tabpanel">
        {cur.panel(c)}
      </div>
    </section>
  );
}
