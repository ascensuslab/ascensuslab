"use client";

// The Trash (docs/TRASH.md): everything deleted, restorable until an owner deletes it for good; the page is src/components/trash/TrashPage.tsx.
// Shell + auth live in (app)/layout.tsx.

import TrashPage from "@/components/trash/TrashPage";
import "@/components/library/library.css"; // the tiles (.lib-grid / .lib-tile)
import "@/components/trash/trash.css";

export default function Trash() {
  return <TrashPage />;
}
