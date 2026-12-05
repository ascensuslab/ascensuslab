// The Video Studio (SP1, 2026-11-27): the Studio page with the video models only, its own page between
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
import "@/components/studio/play/swapVideo/swapVideo.css";
import "@/components/voice/voice.css"; // RV1c: Her voice (the switch, the text box, the Place menu)
import "@/components/studio/play/herVoice/herVoice.css";
import "@/components/ui/hoverTip.css"; // RV1c: Her voice's hover explanations (ui/HoverTips, mounted by StudioPlay)
import "@/components/saved/saved.css"; // the Lightbox's and the tries' Save to… (the picker); without it a cold load draws it bare
import "@/components/trending/copy/copySheet.css"; // the Trending tab's lightbox: its Copy sheet and Recreate (TrendingHub embedded)

export default function VideosStudio() {
  // which models are video ones (the catalog's kind), so every try and page lands in its own Studio
  const videoModels = listCatalog({ all: true }).filter((e) => e.kind === "video").map((e) => e.id);
  return <StudioPlay studio="video" videoModels={videoModels} />;
}
