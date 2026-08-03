"use client";

// Inspector: the 5 design tabs. Compose/Engine/Detailer configure image
// generation (t2i/i2i via Compose's Mode segmented); opening Faceswap or
// Video ENTERS that mode — the footer CTA and submit target follow the tab.

import { useStudio, type StudioTab } from "@/components/studio/useStudioState";
import Tabs from "@/components/ui/Tabs";
import ComposeTab from "@/components/studio/tabs/ComposeTab";
import EngineTab from "@/components/studio/tabs/EngineTab";
import DetailerTab from "@/components/studio/tabs/DetailerTab";
import FaceswapTab from "@/components/studio/tabs/FaceswapTab";
import VideoTab from "@/components/studio/tabs/VideoTab";
import InspectorFooter from "@/components/studio/InspectorFooter";

const TABS = [
  { id: "compose", label: "Compose" },
  { id: "engine", label: "Engine" },
  { id: "detailer", label: "Detailer" },
  { id: "faceswap", label: "Faceswap" },
  { id: "video", label: "Video" },
] as const satisfies readonly { id: StudioTab; label: string }[];

export default function Inspector() {
  const s = useStudio();
  return (
    <>
      <Tabs tabs={TABS} active={s.tab} onSelect={s.setTab} />
      <div className="rs-insp-body">
        {s.tab === "compose" && <ComposeTab />}
        {s.tab === "engine" && <EngineTab />}
        {s.tab === "detailer" && <DetailerTab />}
        {s.tab === "faceswap" && <FaceswapTab />}
        {s.tab === "video" && <VideoTab />}
      </div>
      <InspectorFooter />
    </>
  );
}

/** Group header — designed .rs-grouphead (label · rule · optional state tag). */
export function Group({
  title,
  tag,
  children,
}: {
  title: string;
  tag?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rs-group">
      <div className="rs-grouphead">
        <h4>{title}</h4>
        <span className="rule" />
        {tag && <span className="rs-tag">{tag}</span>}
      </div>
      {children}
    </div>
  );
}
