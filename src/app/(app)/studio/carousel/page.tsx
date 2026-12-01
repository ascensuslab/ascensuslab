// /studio/carousel — the Carousels page (CR1, the one-photo pose maker) was removed on 2026-12-01: the owner, "i think we
// should move the carousel to a engine inside image studio", then chose Drop it for the one-photo maker (12-01 15:15Z).
// The address goes on (307) to the Image Studio on its Carousel engine (CB1): an old link's Trending post
// (?photo=trending:<id>[#n]) comes along as the carousel whose slides land in the place, in order, and ?for=<character>
// picks her (lib/studio/carouselEngine.ts carouselRedirectOf). Old builtin:carousel runs still read in History.

import { redirect } from "next/navigation";
import { carouselRedirectOf } from "@/lib/studio/carouselEngine";

export default async function Carousel({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(carouselRedirectOf(await searchParams));
}
