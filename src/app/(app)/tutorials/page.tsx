// /tutorials — TU3 (2026-12-15, Bartolic: "all tutorials should have a page"): one slot per video he records
// (src/lib/tutorials/videos.ts), a tick on each, the owners paste a link into a slot. Read here on the server — the
// videos (the agency's, videosStore.ts) and whether this person may set them (an agency owner) — so the first paint
// has them. (The page TU1 drew was removed 2026-12-01; its carousel recipe stays in src/lib/tutorials/carouselSwap.ts
// for the Engine menu's example and the character-swap golden.)

import "@/components/tutorials/tutorials.css";
import TutorialsPage from "@/components/tutorials/TutorialsPage";
import { requireUser } from "@/lib/apiRoute";
import { storageBase } from "@/lib/brand";
import { createAdminClient } from "@/lib/supabase/server";
import { readTutorialVideos } from "@/lib/tutorials/videosStore";
import type { TutorialVideos } from "@/lib/tutorials/videos";
import { agencyOwner } from "@/lib/voice/ownerGate";

export default async function Tutorials() {
  const [videos, canEdit] = await Promise.all([
    readTutorialVideos(createAdminClient()).catch((e: unknown): TutorialVideos | null => {
      console.error("tutorials: the videos could not be read:", e instanceof Error ? e.message : e);
      return null;
    }),
    requireUser()
      .then((u) => (u ? agencyOwner(u.actorId) : false))
      .catch(() => false),
  ]);
  return <TutorialsPage initial={videos ?? {}} readFailed={videos === null} canEdit={canEdit} storage={storageBase()} />;
}
