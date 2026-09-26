"use client";

// Studio (redesign 2026-09 "Stone", docs/REDESIGN_2026-09.md §5 R1): rendered straight into the
// app shell's main panel — the header (StudioHeader), the video gallery, and the generation bar
// floating over it (VideoBar: the photo stack, Wardrobe | Prompt, the run column, and every
// panel, peek and sheet that opens above it). All state lives in useStudioState (StudioCtx).
// (Dev mode's Image tab — the old image gallery + the Compose / Engine / Faceswap inspector —
// went with the image pipeline on 2026-09-26.)

import { StudioCtx, useStudioState } from "@/components/studio/useStudioState";
import StudioHeader from "@/components/studio/StudioHeader";
import VideoGallery from "@/components/studio/VideoGallery";
import VideoBar from "@/components/studio/VideoBar";
import Lightbox from "@/components/studio/Lightbox";
import { ToastHost } from "@/components/ui/feedback";

export default function StudioNext() {
  const store = useStudioState();
  return (
    <StudioCtx.Provider value={store}>
      <StudioHeader />
      <VideoGallery />
      <VideoBar />
      <Lightbox />
      <ToastHost />
    </StudioCtx.Provider>
  );
}
