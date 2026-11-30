"use client";

// Reels (RP1, 2026-11-30): the reel recipe on one page for the managers. The page is src/components/reels/ReelsPage.tsx.
// Shell + auth live in (app)/layout.tsx.

import ReelsPage from "@/components/reels/ReelsPage";
import "@/components/reels/reels.css";

export default function Reels() {
  return <ReelsPage />;
}
