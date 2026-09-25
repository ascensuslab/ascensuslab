// The generations row label of a Wan 3.0 video — ONE implementation for both sides:
// startWanJob (src/lib/wanStart.ts) writes it as the row's `prompt`, and the Studio's optimistic
// card shows the same text (useWanVideo's `label`). The "[video]" prefix is what isVideoJob and
// History key on. Pure and isomorphic.

import type { WanJob, WanResolution } from "./types";

/** "[video] wan3 · 10s · 480p — <the first 80 characters of the notes for Gemini, else of the
 *  extra instruction>". */
export function wanRowLabel(
  settings: { duration: number; resolution: WanResolution },
  job: Pick<WanJob, "goal" | "user">,
): string {
  return `[video] wan3 · ${settings.duration}s · ${settings.resolution} — ${(job.goal || job.user || "").slice(0, 80)}`;
}
