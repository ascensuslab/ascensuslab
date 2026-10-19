"use client";

// Saved (slice SV1, 2026-10-19 — docs/SAVED.md): the user's own folders of agency reels; the page is
// src/components/saved/SavedPage.tsx. Shell + auth live in (app)/layout.tsx.

import { Suspense } from "react";
import SavedPage from "@/components/saved/SavedPage";
import "@/components/trending/copy/copySheet.css"; // the Copy sheet + the lightbox's making part (as Trending)

// Suspense: SavedPage reads its folder and filters from the URL via useSearchParams (Trending's pattern).
export default function Saved() {
  return (
    <Suspense>
      <SavedPage />
    </Suspense>
  );
}
