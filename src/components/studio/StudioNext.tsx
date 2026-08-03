"use client";

// The redesigned Studio (design 3a "Gallery"): main column (top bar · session
// header · gallery · run ledger · pinboard tray) + the 380px inspector.
// All state lives in useStudioState, provided via StudioCtx; each region is
// its own component file (the monolith rule).

import { StudioCtx, useStudioState } from "@/components/studio/useStudioState";
import TopBar from "@/components/studio/TopBar";
import SessionHeader from "@/components/studio/SessionHeader";
import Gallery from "@/components/studio/Gallery";
import LedgerDrawer from "@/components/studio/LedgerDrawer";
import PinTray from "@/components/studio/PinTray";
import Inspector from "@/components/studio/Inspector";
import Lightbox from "@/components/studio/Lightbox";
import { ToastHost } from "@/components/ui/feedback";

export default function StudioNext() {
  const store = useStudioState();
  return (
    <StudioCtx.Provider value={store}>
      <main className="rs-main">
        <TopBar />
        <SessionHeader />
        <Gallery />
        <LedgerDrawer />
        <PinTray />
      </main>
      <aside className="rs-inspector">
        <Inspector />
      </aside>
      <Lightbox />
      <ToastHost />
    </StudioCtx.Provider>
  );
}
