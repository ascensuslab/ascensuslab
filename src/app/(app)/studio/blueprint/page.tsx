// Create · Studio, Blueprint mode (2026-12-01, slice 4): src/components/studio/blueprint/BlueprintMode.tsx.
// ?blueprint=<id> picks the blueprint (the reel's by default); ?batch=<run id> opens a batch. Shell + auth: (app)/layout.tsx.

import { Suspense } from "react";
import "@/components/lightbox/lightbox.css";
import "@/components/trending/trending.css";
import "@/components/saved/saved.css";
import "@/components/blueprints/blueprints.css";
import "@/components/studio/play/play.css";
import "@/components/studio/create/create.css";
import "@/components/studio/create/helper/helper.css";
import "@/components/studio/blueprint/blueprint.css";
import BlueprintMode from "@/components/studio/blueprint/BlueprintMode";

export default function BlueprintStudio() {
  // Suspense: the page reads its blueprint and batch from the address (useSearchParams)
  return (
    <Suspense>
      <BlueprintMode />
    </Suspense>
  );
}
