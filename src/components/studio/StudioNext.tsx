"use client";

// Studio (redesign 2026-09 "Stone", docs/REDESIGN_2026-09.md §5 R1): rendered straight into the
// app shell's main panel — the header (StudioHeader), the video gallery, and the generation bar
// floating over it (VideoBar: the photo stack, Wardrobe | Prompt, the run column, and every
// panel, peek and sheet that opens above it). All state lives in useStudioState (StudioCtx).
// (Dev mode's Image tab — the old image gallery + the Compose / Engine / Faceswap inspector —
// went with the image pipeline on 2026-09-26.)
// Studio › Image (2026-09-29): the bar's Video | Image tabs (BarTabs, the store's `mode`) pick
// which bar is mounted — VideoBar or ImageBar (the one-click swap), same shell, same place. Only
// the mounted bar listens for ⌘⏎ / Esc / paste. The gallery and the lightbox show both kinds.
// Upscale (2026-09-30) and Carousel (2026-10-04, CarouselBar — Nano Banana) are the third and fourth bars.

import { StudioCtx, useStudioState } from "@/components/studio/useStudioState";
import StudioHeader from "@/components/studio/StudioHeader";
import VideoGallery from "@/components/studio/VideoGallery";
import VideoBar from "@/components/studio/VideoBar";
import ImageBar from "@/components/studio/ImageBar";
import UpscaleBar from "@/components/studio/UpscaleBar";
import CarouselBar from "@/components/studio/CarouselBar";
import Lightbox from "@/components/studio/Lightbox";
import { ToastHost } from "@/components/ui/feedback";

export default function StudioNext() {
  const store = useStudioState();
  return (
    <StudioCtx.Provider value={store}>
      <StudioHeader />
      <VideoGallery />
      {store.mode === "image" ? (
        <ImageBar />
      ) : store.mode === "upscale" ? (
        <UpscaleBar />
      ) : store.mode === "carousel" ? (
        <CarouselBar />
      ) : (
        <VideoBar />
      )}
      <Lightbox />
      <ToastHost />
    </StudioCtx.Provider>
  );
}
