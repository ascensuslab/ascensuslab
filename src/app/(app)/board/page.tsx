"use client";

import { Suspense } from "react";
import BoardPage from "@/components/board/BoardPage";

// Suspense: BoardPage reads ?b= via useSearchParams (same pattern as history).
export default function Board() {
  return (
    <Suspense>
      <BoardPage />
    </Suspense>
  );
}
