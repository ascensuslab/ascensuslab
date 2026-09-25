"use client";

// Carousel composer — auto-starts the run on first arrival (create =
// generate). Shell + auth live in (app)/layout.tsx.
// Dev mode (2026-09-25c): without dev mode the off state renders INSTEAD of
// the composer — a deep link never auto-starts a run.

import { Suspense } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import CarouselNext from "@/components/carousel/CarouselNext";
import { useDevMode } from "@/lib/useDevMode";

export default function CarouselPage() {
  const { carouselId } = useParams<{ carouselId: string }>();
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
  return (
    <Suspense fallback={null}>
      <CarouselNext carouselId={carouselId} />
    </Suspense>
  );
}
