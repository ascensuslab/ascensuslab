"use client";

// The Image tabs (dev mode only — docs/REDESIGN_2026-09.md §0.5: not redesigned, they keep their
// layout and inherit Stone through the --rs-* remap): Compose / Engine / Faceswap (beta) + the
// footer CTA, inside the Stone side panel (StudioNext). Studio › Video lives in the bar
// (VideoBar) — this inspector no longer has a Video process.
// `Group` stays exported here: the un-rebuilt screens import it.

import type { ReactNode } from "react";
import { PenLine, ScanFace, Settings2 } from "lucide-react";
import { useStudio } from "@/components/studio/useStudioState";
import Tabs from "@/components/ui/Tabs";
import ComposeTab from "@/components/studio/tabs/ComposeTab";
import EngineTab from "@/components/studio/tabs/EngineTab";
import FaceswapTab from "@/components/studio/tabs/FaceswapTab";
import InspectorFooter from "@/components/studio/InspectorFooter";

type ImageTab = "compose" | "engine" | "faceswap";

const IMAGE_TABS = [
  { id: "compose", label: "Compose", icon: <PenLine size={13} strokeWidth={2} /> },
  { id: "engine", label: "Engine", icon: <Settings2 size={13} strokeWidth={2} /> },
  // Deliberately lowkey: this beta tab is faceswap's ONLY surface in the app.
  { id: "faceswap", label: "Faceswap", icon: <ScanFace size={13} strokeWidth={2} />, badge: "beta" },
] as const satisfies readonly { id: ImageTab; label: string; icon?: ReactNode; badge?: string }[];

export default function Inspector() {
  const s = useStudio();
  const tab: ImageTab = s.tab === "video" ? "compose" : s.tab;
  return (
    <>
      <Tabs tabs={IMAGE_TABS} active={tab} onSelect={(t) => s.setTab(t)} />
      <div className="rs-insp-body">
        {tab === "compose" && <ComposeTab />}
        {tab === "engine" && <EngineTab />}
        {tab === "faceswap" && <FaceswapTab />}
      </div>
      <InspectorFooter />
    </>
  );
}

/** Group header — designed .rs-grouphead (label · rule · optional state tag). */
export function Group({
  title,
  tag,
  tagBad,
  children,
}: {
  title: string;
  tag?: string;
  /** red state tag (e.g. a blocked "mixed" selection) instead of the ok green */
  tagBad?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="rs-group">
      <div className="rs-grouphead">
        <h4>{title}</h4>
        <span className="rule" />
        {tag && <span className={`rs-tag ${tagBad ? "bad" : ""}`}>{tag}</span>}
      </div>
      {children}
    </div>
  );
}
