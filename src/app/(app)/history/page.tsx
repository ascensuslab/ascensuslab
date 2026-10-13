"use client";

// History `/history` (slice U2, 2026-10-12 — Hairline README §8: the Runs merged in; List / Board / Strips). The page is
// src/components/history/HistoryPage.tsx; its stylesheet is loaded here (the pure goldens import the components, tsx
// loads no CSS). Shell + auth live in (app)/layout.tsx. Suspense: the page reads `?status=` (the strip's "N running").

import { Suspense } from "react";
import HistoryPage from "@/components/history/HistoryPage";
import "@/components/history/history.css";
import "@/components/lightbox/lightbox.css";

export default function HistoryRoute() {
  return (
    <Suspense>
      <HistoryPage />
    </Suspense>
  );
}
