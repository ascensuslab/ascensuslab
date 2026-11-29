// The Carousel (CR1, 2026-11-29): one photo post made again with her, slide by slide — the Image Studio's page look
// (src/components/studio/CarouselMode.tsx). The hand-off rides in the address: ?photo={source}:{id}[&for=<character>]
// (studioView.readStudioParams). Shell + auth live in (app)/layout.tsx.

import { Suspense } from "react";
import { CarouselPage } from "@/components/studio/CarouselMode";
import "@/components/studio/studio.css"; // the photo picker, the spinner
import "@/components/blueprints/blueprints.css";
import "@/components/studio/play/play.css";
import "@/components/studio/play/enginePicker.css";
import "@/components/studio/carousel.css";
import "@/components/lightbox/lightbox.css";

export default function Carousel() {
  // Suspense: the page reads its hand-off from the URL (useSearchParams)
  return (
    <Suspense>
      <CarouselPage />
    </Suspense>
  );
}
