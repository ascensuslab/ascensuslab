// The Image Studio (SP1, 2026-11-27): the Studio page with the picture models only, its own page between
// visits and its own tries (src/components/studio/play/StudioPlay.tsx). ?open=<run> opens a try again, ?template=<id>
// picks a template. Shell + auth live in (app)/layout.tsx.

import StudioPlay from "@/components/studio/play/StudioPlay";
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
import "@/components/saved/saved.css"; // the Lightbox's and the tries' Save to… (the picker); without it a cold load draws it bare
import "@/components/trending/copy/copySheet.css"; // the Trending tab's lightbox: its Copy sheet and Recreate (TrendingHub embedded)

export default function ImagesStudio() {
  // which models are video ones (the catalog's kind), so every try and page lands in its own Studio
  const videoModels = listCatalog({ all: true }).filter((e) => e.kind === "video").map((e) => e.id);
  return <StudioPlay studio="image" videoModels={videoModels} />;
}
