// One Studio mode (round 11, slice SR1, 2026-10-31 — the handoff studio-round-11/CHANGES.md §1.3, §3, §9;
// opus5-changes/2026-10-31-studio-round-11/BRIEF.md decisions 1–3): /studio/wan (Wan 3.0) · /studio/seedance (Seedance
// 2.5 — today's Video panes with the model locked, its own draft) · /studio/image · /studio/carousel; anything else is a
// 404. The hand-offs keep their query: ?reel=&for= · ?reels=&for=&src= · ?photo= · ?from= (studioView.readStudioParams).
// The page is src/components/studio/StudioPage.tsx (the mode row, then the mode's panes). Shell + auth: (app)/layout.tsx.

import { notFound } from "next/navigation";
import { Suspense } from "react";
import StudioPage from "@/components/studio/StudioPage";
import { isStudioPath } from "@/components/studio/studioView";
import "@/components/studio/studio.css";
import "@/components/saved/saved.css"; // SV1: Save to… / the Saved clip source
// CS1 (2026-10-25): the stage's lightbox (Carousel's Open, Video's cards since ST4) — without it a cold load drew it bare
import "@/components/lightbox/lightbox.css";

export default async function StudioModePage({ params }: { params: Promise<{ mode: string }> }) {
  const { mode } = await params;
  if (!isStudioPath(mode)) notFound();
  // Suspense: the page reads its hand-off from the URL (useSearchParams)
  return (
    <Suspense>
      <StudioPage path={mode} />
    </Suspense>
  );
}
