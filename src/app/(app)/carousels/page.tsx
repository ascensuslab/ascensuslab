"use client";

// Carousels — one photo in, four slides out (design drop 11 / Addendum-11).
// Shell + auth live in (app)/layout.tsx.
// Dev mode (2026-09-25c): Carousels are an image feature — without dev mode
// the page is an off state (the server refuses the carousel routes too).

import Link from "next/link";
import CarouselsNext from "@/components/carousel/CarouselsNext";
import { useDevMode } from "@/lib/useDevMode";

export default function CarouselsPage() {
  const { images } = useDevMode();
  if (!images) {
    return (
      <main className="rs-main">
        <div className="rs-empty page">
          <div className="t">Carousels are switched off</div>
          <div className="d">
            dev mode only · <Link href="/">Back to Studio</Link>
          </div>
        </div>
      </main>
    );
  }
  return <CarouselsNext />;
}
