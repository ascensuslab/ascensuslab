"use client";

import { Suspense } from "react";
import BoardPage from "@/components/board/BoardPage";
import { PhoneGate } from "@/components/ui/DesktopOnly";

// Suspense: BoardPage reads ?b= via useSearchParams (same pattern as history).
export default function Board() {
  return (
    // desktop only at phone width (2026-09-27): the title + "Open this on a desktop"
    <PhoneGate title="Board">
      <Suspense>
        <BoardPage />
      </Suspense>
    </PhoneGate>
  );
}
