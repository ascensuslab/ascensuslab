"use client";
// OC1 · "Open in Carousel" on a picture of ours (the owner, 12-04: "when we open a picture in lightbox … we have the option
// to open in carousel"): the Image Studio's Carousel engine with this picture as her picture. Nothing is spent until
// Generate. Which pictures get it: lightboxModel carouselPhotoOf. The page may take it itself (`onCarousel`: the Image
// Studio switches its own engine in place); otherwise it is a link to the engine (carouselEngineHref).
import Link from "next/link";
import { LB_COPY } from "@/components/lightbox/lightboxModel";
import { carouselEngineHref } from "@/lib/studio/swapHref";

/** two cards fanned: the slides of a carousel */
const I_CAROUSEL = "M8 4.5h11v15H8z M5 7v12.5h9";

export default function OpenCarousel({ url, onCarousel, phone = false }: { url: string; onCarousel?: (url: string) => void; phone?: boolean }) {
  const size = phone ? 16 : 13;
  const glyph = (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={I_CAROUSEL} />
    </svg>
  );
  const cls = phone ? "ol big mk-man" : "dl ol mk-man";
  return onCarousel ? (
    <button type="button" className={cls} title={LB_COPY.carouselHint} onClick={() => onCarousel(url)} data-open-carousel="">
      {glyph}
      {LB_COPY.openCarousel}
    </button>
  ) : (
    <Link href={carouselEngineHref(url)} className={cls} title={LB_COPY.carouselHint} prefetch={false} data-open-carousel="">
      {glyph}
      {LB_COPY.openCarousel}
    </Link>
  );
}
