"use client";

// The Studio (slice ST1, 2026-10-17 — design/handoff-studio-2026-10-17/, round 10: "one thing at a time, by hand,
// everything visible before anything is paid"). The page is src/components/studio/StudioPage.tsx (Video mode — ST1;
// Carousel mode — ST2). Shell + auth live in (app)/layout.tsx.
//   /studio?mode=video&reel={trending id}&for={character id} · /studio?mode=carousel&photo={source}:{id}

import { Suspense } from "react";
import StudioPage from "@/components/studio/StudioPage";
import "@/components/studio/studio.css";
import "@/components/saved/saved.css"; // SV1: Save to… / the Saved clip source
// CS1 (2026-10-25): the stage's lightbox (Carousel's Open, Video's cards since ST4) — without it a cold /studio drew it bare
import "@/components/lightbox/lightbox.css";

// Suspense: the page reads its hand-off from the URL (useSearchParams)
export default function Studio() {
  return (
    <Suspense>
      <StudioPage />
    </Suspense>
  );
}
