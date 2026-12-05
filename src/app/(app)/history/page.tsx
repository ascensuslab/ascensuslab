"use client";

// History `/history` (List / Board / Strips). The page is src/components/history/HistoryPage.tsx; its stylesheet is
// loaded here (the pure goldens import the components, tsx loads no CSS). Shell + auth live in (app)/layout.tsx.
// Suspense: the page reads `?status=` (the strip's "N running").

import { Suspense } from "react";
import HistoryPage from "@/components/history/HistoryPage";
import "@/components/history/history.css";
import "@/components/lightbox/lightbox.css";
import "@/components/videoEditor/retouch.css"; // the lightbox's video retouch (LE2)
import "@/components/saved/saved.css"; // the Lightbox's and the tries' Save to… (the picker); without it a cold load draws it bare

export default function HistoryRoute() {
  return (
    <Suspense>
      <HistoryPage />
    </Suspense>
  );
}
