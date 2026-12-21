// The unified Studio (US1, 2026-12-05 — merged Image Studio and Video Studio into /studio): one Studio page for both
// image and video models, switching between Image and Video inside the engine picker, with unified sessions and tries
// (src/components/studio/play/StudioPlay.tsx; docs/STUDIO.md). /studio/images and /studio/videos redirect here with
// query parameters preserved; legacy /studio?mode=video|image|carousel|seedance|wan links still forward via
// studioView.legacyStudioHref. Shell + auth live in (app)/layout.tsx.

import { redirect } from "next/navigation";
import StudioPlay from "@/components/studio/play/StudioPlay";
import { legacyStudioHref } from "@/components/studio/studioView";
import { listCatalog } from "@/lib/models/catalog";
import "@/components/playground/playground.css";
import "@/components/lightbox/lightbox.css";
import "@/components/videoEditor/retouch.css"; // the lightbox's video retouch (LE2)
import "@/components/blueprints/blueprints.css";
import "@/components/studio/play/play.css";
import "@/components/studio/play/enginePicker.css";
import "@/components/studio/play/composer/composer.css";
import "@/components/studio/play/tools/tools.css";
import "@/components/studio/play/swap/swap.css";
// the tick box (TickBox: Character swap's Stop before the swap, Describe & generate's Stop before generating)
import "@/components/studio/play/swapVideo/swapVideo.css";
// CB2: the Carousel engine (the Nano Banana carousel)
import "@/components/studio/play/carousel/carousel.css";
// DT1: the Draw tool's surface
import "@/components/studio/play/draw/draw.css";
// ED1: the Edit tool (the Lightbox editor's panel in the bar, its stage on the Output side)
import "@/components/studio/play/edit/edit.css";
import "@/components/voice/voice.css"; // RV1c: Her voice (the switch, the text box, the Place menu)
import "@/components/studio/play/herVoice/herVoice.css";
import "@/components/ui/hoverTip.css"; // RV1c: Her voice's hover explanations (ui/HoverTips, mounted by StudioPlay)
import "@/components/saved/saved.css"; // the Lightbox's and the tries' Save to… (the picker); without it a cold load draws it bare
import "@/components/trending/copy/copySheet.css"; // the Trending tab's Recreate sheet (TrendingHub embedded; CR1: no Copy sheet in the Lightbox)

export default async function Studio({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) {
    if (typeof v === "string") qs.set(k, v);
    else if (Array.isArray(v) && typeof v[0] === "string") qs.set(k, v[0]);
  }
  // Legacy /studio?mode=... (or bare ?reel= without modern engine/kind/from) still forwards to its legacy route
  if (qs.has("mode") || (qs.has("reel") && !qs.has("engine") && !qs.has("kind") && !qs.has("from"))) {
    const to = legacyStudioHref(qs);
    if (to) redirect(to);
  }
  // which models are video ones (the catalog's kind), so every engine and try knows whether it is image or video
  const videoModels = listCatalog({ all: true }).filter((e) => e.kind === "video").map((e) => e.id);
  return <StudioPlay videoModels={videoModels} />;
}
