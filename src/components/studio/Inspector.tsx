"use client";

// Inspector: two generation processes — Image (Compose/Engine as steps, with
// the text-to-image / image-to-image switch inside Compose) and Video. The
// .rs-proc switcher picks the process; opening Video ENTERS that mode — the
// footer CTA and submit target follow.

import { useRef, type ReactNode } from "react";
import { Clapperboard, Image as ImageIcon, PenLine, ScanFace, Settings2 } from "lucide-react";
import { useStudio } from "@/components/studio/useStudioState";
import { useDevMode } from "@/lib/useDevMode";
import Tabs from "@/components/ui/Tabs";
import ComposeTab from "@/components/studio/tabs/ComposeTab";
import EngineTab from "@/components/studio/tabs/EngineTab";
import FaceswapTab from "@/components/studio/tabs/FaceswapTab";
import VideoTab from "@/components/studio/tabs/VideoTab";
import InspectorFooter from "@/components/studio/InspectorFooter";

type ImageTab = "compose" | "engine" | "faceswap";
type Process = "image" | "video";

const IMAGE_TABS = [
  { id: "compose", label: "Compose", icon: <PenLine size={13} strokeWidth={2} /> },
  { id: "engine", label: "Engine", icon: <Settings2 size={13} strokeWidth={2} /> },
  // Deliberately lowkey: this beta tab is faceswap's ONLY surface in the app.
  { id: "faceswap", label: "Faceswap", icon: <ScanFace size={13} strokeWidth={2} />, badge: "beta" },
] as const satisfies readonly { id: ImageTab; label: string; icon?: ReactNode; badge?: string }[];

const PROCESSES: { id: Process; label: string; icon: ReactNode }[] = [
  { id: "image", label: "Image", icon: <ImageIcon size={14} strokeWidth={2} /> },
  { id: "video", label: "Video", icon: <Clapperboard size={14} strokeWidth={2} /> },
];

export default function Inspector() {
  const s = useStudio();
  // Without dev mode the Studio is Video only — no process switch at all.
  const { images } = useDevMode();
  // Where the Image process was left, so Video round-trips restore it.
  const lastImageTab = useRef<ImageTab>("compose");
  const process: Process = s.tab === "video" ? "video" : "image";

  function selectProcess(p: Process) {
    s.setTab(p === "image" ? lastImageTab.current : p);
  }
  function selectImageTab(t: ImageTab) {
    lastImageTab.current = t;
    s.setTab(t);
  }

  return (
    <>
      {images && (
      <div className="rs-proc" role="tablist" aria-label="generation process">
        {PROCESSES.map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={process === p.id}
            className={process === p.id ? "on" : ""}
            onClick={() => selectProcess(p.id)}
          >
            {p.icon}
            {p.label}
          </button>
        ))}
      </div>
      )}
      {images && process === "image" && (
        <Tabs tabs={IMAGE_TABS} active={s.tab as ImageTab} onSelect={selectImageTab} />
      )}
      <div className="rs-insp-body">
        {s.tab === "compose" && <ComposeTab />}
        {s.tab === "engine" && <EngineTab />}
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
