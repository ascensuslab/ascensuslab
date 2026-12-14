"use client";

// The Library (docs/LIBRARY.md): the wardrobe — Clothing, Backgrounds, Misc — as a page; the page is
// src/components/library/LibraryPage.tsx (built from the pick window's parts). Shell + auth live in (app)/layout.tsx.

import { Suspense } from "react";
import LibraryPage from "@/components/library/LibraryPage";
import "@/components/trending/trending.css"; // the bands Saved's shape is built on (.tr-heads / .tr-h1 / .tr-h2 / .tr-scroll / .tr-sub)
import "@/components/library/library.css";
import "@/components/ui/dragGhost.css"; // the stack under the cursor of a drag of several pictures
import "@/components/ui/filters/filters.css"; // FL2: the Filters button and its sections
import "@/components/ui/hoverTip.css"; // RD1: Mark as done / Move back to Raw explain themselves on hover (ui/HoverTips)

// Suspense: the page reads its folder and search from the URL via useSearchParams (Saved's pattern).
export default function Library() {
  return (
    <Suspense>
      <LibraryPage />
    </Suspense>
  );
}
