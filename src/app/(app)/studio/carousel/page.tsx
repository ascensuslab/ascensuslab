// /studio/carousel — the Carousels page (CR1, the one-photo pose maker) was removed on 2026-12-01; the Carousel is an
// engine of the Image Studio (CB2: the Nano Banana carousel — one picture of her → her positions). The address goes on
// (307): an old link's Trending post (?photo=trending:<id>[#n]) is Character swap's hand-off with the post's slides in
// order (swap first, then the Carousel); an upload of our own file (?photo=upload:<url>) lands in the Carousel's place;
// anything else opens the Carousel engine. ?for=<character> picks her (lib/studio/carouselEngine.ts carouselRedirectOf).

import { redirect } from "next/navigation";
import { carouselRedirectOf } from "@/lib/studio/carouselEngine";
import { isOwnStorageUrl } from "@/lib/media";

export default async function Carousel({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(carouselRedirectOf(await searchParams, isOwnStorageUrl));
}
