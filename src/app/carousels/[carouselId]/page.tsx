"use client";

// Carousel composer — auto-starts the run on first arrival (create = generate).

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/client";
import RailShell from "@/components/rail/RailShell";
import CarouselNext from "@/components/carousel/CarouselNext";

export default function CarouselPage() {
  const router = useRouter();
  const { carouselId } = useParams<{ carouselId: string }>();

  useEffect(() => {
    createClient()
      .auth.getUser()
      .then(({ data }) => {
        if (!data.user) router.replace("/login");
      });
  }, [router]);

  return (
    <div className="rs-app">
      <RailShell active="carousel" />
      <Suspense fallback={null}>
        <CarouselNext carouselId={carouselId} />
      </Suspense>
    </div>
  );
}
