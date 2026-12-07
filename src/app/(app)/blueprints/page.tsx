// /blueprints — the Blueprints page was removed by BK1 (2026-12-01, the owner: "we should be able to remove blueprint
// entirely and just use that engine but in like bulk mode … we can just drop from the trending more videos and then it
// runs the char swap on all"): the video recipe on many reels is the Video Studio's Character swap, which takes several
// reels (one run per reel per try, each try with its steps; Continue all for the ones stopped at the swap). The address
// goes on (307): /blueprints → the Video Studio with Character swap picked; an old hand-off link's ?reels=<Trending ids>
// and ?for=<character> come along (the reels land in its place). Old batch runs (params.source "batch") still read in
// History and the Feed.

import { redirect } from "next/navigation";
import { studioHref } from "@/lib/studio/studioHref";

export default async function Blueprints({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams;
  // the Video Studio reads these (StudioPlay: ?engine=, ?reels=, ?for= — the same as lib/characterSwap/video.ts swapHandoffHref)
  const to = new URLSearchParams({ engine: "character-swap" });
  if (typeof q.reels === "string" && q.reels.trim()) to.set("reels", q.reels.trim());
  if (typeof q.for === "string" && /^[0-9a-f-]{36}$/i.test(q.for)) to.set("for", q.for.toLowerCase());
  redirect(studioHref("video", to));
}
