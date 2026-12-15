// /tutorials — TU3 (2026-12-15, Bartolic: "all tutorials should have a page"; TU3b "flexible how many videos"): the
// tutorials in sections (src/lib/tutorials/videos.ts), a tick on each; the owners add, edit and remove them and give each
// a video (a link, or a file uploaded to our storage). Read here on the server — the list (the agency's,
// videosStore.ts) and whether this person may change it (an agency owner) — so the first paint has it. (The page TU1 drew was removed 2026-12-01; its carousel recipe stays in src/lib/tutorials/carouselSwap.ts
// for the Engine menu's example and the character-swap golden.)

import "@/components/tutorials/tutorials.css";
import TutorialsPage from "@/components/tutorials/TutorialsPage";
import { requireUser } from "@/lib/apiRoute";
import { storageBase } from "@/lib/brand";
import { createAdminClient } from "@/lib/supabase/server";
import { readTutorials } from "@/lib/tutorials/videosStore";
import type { Tutorial } from "@/lib/tutorials/videos";
import { agencyOwner } from "@/lib/voice/ownerGate";

export default async function Tutorials() {
  const [list, canEdit] = await Promise.all([
    readTutorials(createAdminClient()).catch((e: unknown): Tutorial[] | null => {
      console.error("tutorials: the list could not be read:", e instanceof Error ? e.message : e);
      return null;
    }),
    requireUser()
      .then((u) => (u ? agencyOwner(u.actorId) : false))
      .catch(() => false),
  ]);
  return <TutorialsPage initial={list ?? []} readFailed={list === null} canEdit={canEdit} storage={storageBase()} />;
}
