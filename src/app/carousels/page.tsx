"use client";

// Carousels — one photo in, four slides out (design drop 11 / Addendum-11).

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import RailShell from "@/components/rail/RailShell";
import CarouselsNext from "@/components/carousel/CarouselsNext";

export default function CarouselsPage() {
  const router = useRouter();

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
      <CarouselsNext />
    </div>
  );
}
