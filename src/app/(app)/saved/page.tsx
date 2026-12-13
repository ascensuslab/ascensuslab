"use client";

// Saved (docs/SAVED.md): the user's own folders of agency reels; the page is src/components/saved/SavedPage.tsx. Shell +
// auth live in (app)/layout.tsx.

import { Suspense } from "react";
import SavedPage from "@/components/saved/SavedPage";
import "@/components/trending/copy/copySheet.css"; // Recreate's sheet, as Trending (CR1: the Copy sheet itself left the Lightbox)
import "@/components/blueprints/blueprints.css"; // CTM1: the Native Export panel's dropdowns (bits.tsx Menu)
import "@/components/ctExport/ctExport.css"; // CT2a: Send to Content Tracker (the dialogs, a tile's mark, the lightbox's button)
import "@/components/ui/hoverTip.css"; // CT4: every tool explains itself on hover (ui/HoverTips)

// Suspense: SavedPage reads its folder and filters from the URL via useSearchParams (Trending's pattern).
export default function Saved() {
  return (
    <Suspense>
      <SavedPage />
    </Suspense>
  );
}
