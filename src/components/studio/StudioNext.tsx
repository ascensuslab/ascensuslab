"use client";

// Studio (redesign 2026-09 "Stone", docs/REDESIGN_2026-09.md §5 R1): rendered straight into the
// app shell's main panel — the header (StudioHeader), the gallery, and the generation bar
// floating over it (VideoBar: the photo stack, Wardrobe | Prompt, the run column, and every
// panel, peek and sheet that opens above it). Dev mode's Image tab keeps the old image gallery
// and puts the image inspector (Compose / Engine / Faceswap) in the Stone side panel instead
// of the bar. All state lives in useStudioState (StudioCtx).

import SidePanel from "@/components/ui/SidePanel";
import { StudioCtx, useStudioState } from "@/components/studio/useStudioState";
import StudioHeader from "@/components/studio/StudioHeader";
import VideoGallery from "@/components/studio/VideoGallery";
import VideoBar from "@/components/studio/VideoBar";
import BarTabs from "@/components/studio/BarTabs";
import Gallery from "@/components/studio/Gallery";
import Inspector from "@/components/studio/Inspector";
import Lightbox from "@/components/studio/Lightbox";
import { ToastHost } from "@/components/ui/feedback";

export default function StudioNext() {
  const store = useStudioState();
  const video = store.tab === "video";
  return (
    <StudioCtx.Provider value={store}>
      <StudioHeader />
      {video ? (
        <>
          <VideoGallery />
          <VideoBar />
        </>
      ) : (
        <>
          <div className="st-body side st-imgbody">
            <Gallery />
          </div>
          <div className="st-bar-wrap st-imgtabs">
            <BarTabs />
          </div>
          <SidePanel bare>
            <Inspector />
          </SidePanel>
        </>
      )}
      <Lightbox />
      <ToastHost />
    </StudioCtx.Provider>
  );
}
