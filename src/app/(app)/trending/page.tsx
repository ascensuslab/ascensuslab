"use client";

// Trending (2026-09-30) — the agency feed's reels and carousels; the page is
// src/components/trending/TrendingPage.tsx. Shell + auth live in (app)/layout.tsx.

import { Suspense } from "react";
import TrendingPage from "@/components/trending/TrendingPage";

// Suspense: TrendingPage reads its filters from the URL via useSearchParams (same pattern as History).
export default function Trending() {
  return (
    <Suspense>
      <TrendingPage />
    </Suspense>
  );
}
