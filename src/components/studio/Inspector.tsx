"use client";

// Inspector: two generation processes — Image (Compose/Engine as steps, with
// the text-to-image / image-to-image switch inside Compose) and Video. The
// .rs-proc switcher picks the process; opening Video ENTERS that mode — the
// footer CTA and submit target follow.

import { useRef } from "react";
import { useStudio } from "@/components/studio/useStudioState";
import Tabs from "@/components/ui/Tabs";
import ComposeTab from "@/components/studio/tabs/ComposeTab";
import EngineTab from "@/components/studio/tabs/EngineTab";
import VideoTab from "@/components/studio/tabs/VideoTab";
import InspectorFooter from "@/components/studio/InspectorFooter";

type ImageTab = "compose" | "engine";
type Process = "image" | "video";

const IMAGE_TABS = [
  { id: "compose", label: "Compose" },
  { id: "engine", label: "Engine" },
] as const satisfies readonly { id: ImageTab; label: string }[];

const PROCESSES: { id: Process; label: string }[] = [
  { id: "image", label: "Image" },
  { id: "video", label: "Video" },
];

export default function Inspector() {
  const s = useStudio();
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
            {p.label}
          </button>
        ))}
      </div>
      {process === "image" && (
        <Tabs tabs={IMAGE_TABS} active={s.tab as ImageTab} onSelect={selectImageTab} />
      )}
      <div className="rs-insp-body">
        {s.tab === "compose" && <ComposeTab />}
        {s.tab === "engine" && <EngineTab />}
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
