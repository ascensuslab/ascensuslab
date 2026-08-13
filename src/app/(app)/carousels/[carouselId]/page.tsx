"use client";

// Carousel composer — auto-starts the run on first arrival (create =
// generate). Shell + auth live in (app)/layout.tsx.

import { Suspense } from "react";
import { useParams } from "next/navigation";
import CarouselNext from "@/components/carousel/CarouselNext";

export default function CarouselPage() {
  const { carouselId } = useParams<{ carouselId: string }>();
  return (
    <Suspense fallback={null}>
      <CarouselNext carouselId={carouselId} />
    </Suspense>
  );
}
