// Blueprints (CSW5, 2026-12-01 — the character-swap handoff, README 13): the video recipe on many reels — a new batch
// from Trending or Saved, the run with its bands and ticks at the cut-outs, the magnifying glass. ?batch=<id> opens a
// batch. components/blueprints/BlueprintsPage.tsx; the logic is lib/blueprintMode/.
import { Suspense } from "react";
import "@/components/lightbox/lightbox.css";
import "@/components/blueprints/blueprints.css";
import "@/components/studio/play/play.css";
import "@/components/studio/play/enginePicker.css";
import "@/components/blueprints/bpage.css";
import BlueprintsPage from "@/components/blueprints/BlueprintsPage";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <BlueprintsPage />
    </Suspense>
  );
}
