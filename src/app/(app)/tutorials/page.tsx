// /tutorials — TU3 (2026-12-15, Bartolic: "all tutorials should have a page"): the tutorial videos he records, played
// in a big player with the list beside it (TU3d, his "we need a better player"). Read here on the server (the agency's
// list, videosStore.ts) so the first paint has it; `?v=<id>` names the tutorial on show. The page changes nothing:
// tutorials are added internally. (The page TU1 drew was removed 2026-12-01; its carousel recipe stays in
// src/lib/tutorials/carouselSwap.ts for the Engine menu's example and the character-swap golden.)

import "@/components/tutorials/tutorials.css";
import TutorialsPage from "@/components/tutorials/TutorialsPage";
import { createAdminClient } from "@/lib/supabase/server";
import { readTutorials } from "@/lib/tutorials/videosStore";
import type { Tutorial } from "@/lib/tutorials/videos";

export default async function Tutorials({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [list, q] = await Promise.all([
    readTutorials(createAdminClient()).catch((e: unknown): Tutorial[] | null => {
      console.error("tutorials: the list could not be read:", e instanceof Error ? e.message : e);
      return null;
    }),
    searchParams,
  ]);
  const v = typeof q.v === "string" ? q.v : null;
  return <TutorialsPage list={list ?? []} readFailed={list === null} asked={v} />;
}
