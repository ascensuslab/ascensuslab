"use client";

// Trending — the agency feed's reels and carousels; the page is src/components/trending/TrendingPage.tsx. Shell + auth
// live in (app)/layout.tsx.

import { Suspense } from "react";
import TrendingPage from "@/components/trending/TrendingPage";
import "@/components/trending/copy/copySheet.css"; // Recreate's sheet (the Copy sheet's look; CR1: the Copy sheet itself left the Lightbox)
import "@/components/saved/saved.css"; // SV1: Save to… / the Saved clip source

// Suspense: TrendingPage reads its filters from the URL via useSearchParams (same pattern as History).
export default function Trending() {
  return (
    <Suspense>
      <TrendingPage />
    </Suspense>
  );
}
