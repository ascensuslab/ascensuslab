// TU3 (2026-12-15): the Tutorials page's list — SERVER ONLY, read only. One `workflow_presets` row per tutorial
// (workflow_slug TUTORIAL_SLUG, name = its title, values { section, url, order, seconds?, chapters?, subtitles?, plan?, hidden? }) on the
// AGENCY's team account (agencyAccountId): the tutorials are the app's, the same for every signed-in person. Read with
// the service role. TU3d (12-15, Bartolic: "it should be added internally"): the page changes nothing; tutorials are
// added by us (a row, its video file on our storage). No row yet = the page shows TUTORIAL_PLAN. A row with `hidden`
// is left out, as is one whose section the page no longer has or whose video is not on our storage. TU3e: `subtitles`
// = [{ lang, url }], one WebVTT file per language on our storage next to the video (subtitlesOf).

import type { SupabaseClient } from "@supabase/supabase-js";
import { storageBase } from "@/lib/brand";
import { chaptersOf, fileOf, isSectionKey, subtitlesOf, TUTORIAL_PLAN, type Tutorial } from "@/lib/tutorials/videos";
import { agencyAccountId } from "@/lib/voice/ownerGate";

export const TUTORIAL_SLUG = "tutorials:item";
/** the most rows read (the page shows a few dozen at most) */
const MAX_ROWS = 200;

type Values = { section?: unknown; url?: unknown; order?: unknown; seconds?: unknown; chapters?: unknown; subtitles?: unknown; hidden?: unknown };
type Row = { id: string; name: string; values: Values | null };

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);

/** a row as the page shows it; null = hidden, or a section the page does not have */
export function tutorialOfRow(r: Row, storage: string): Tutorial | null {
  const v = r.values ?? {};
  if (v.hidden === true || !isSectionKey(v.section)) return null;
  const url = fileOf(v.url, storage);
  return {
    id: r.id,
    section: v.section,
    title: r.name,
    url,
    order: num(v.order),
    seconds: num(v.seconds),
    chapters: url ? chaptersOf(v.chapters) : [],
    subtitles: url ? subtitlesOf(v.subtitles, storage) : [],
  };
}

/** the page's list: the rows, or the plan while there are none */
export async function readTutorials(admin: SupabaseClient): Promise<Tutorial[]> {
  const { data, error } = await admin
    .from("workflow_presets")
    .select("id, name, values")
    .eq("user_id", agencyAccountId())
    .eq("workflow_slug", TUTORIAL_SLUG)
    .limit(MAX_ROWS);
  if (error) throw new Error(`tutorials read: ${error.message}`);
  const rows = (data ?? []) as Row[];
  if (!rows.length) return TUTORIAL_PLAN.map((t) => ({ ...t }));
  const storage = storageBase();
  return rows.map((r) => tutorialOfRow(r, storage)).filter((t): t is Tutorial => !!t);
}
