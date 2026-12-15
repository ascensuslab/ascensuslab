// TU3 (2026-12-15): the Tutorials page's videos — SERVER ONLY. One `workflow_presets` row per slot (workflow_slug
// TUTORIAL_VIDEO_SLUG, name = the slot's id, values { url, by }) on the AGENCY's team account (agencyAccountId): the
// tutorials are the app's, the same for every signed-in person. Read with the service role; written only by the
// agency's owners (agencyOwner, read fresh), so no migration and no RLS change. A slot's link is replaced, never
// deleted (a wrong video is fixed with Change link).

import type { SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { storageBase } from "@/lib/brand";
import { embedOf, recordableSlot, TUTORIALS_COPY, type TutorialId, type TutorialVideo, type TutorialVideos } from "@/lib/tutorials/videos";
import { agencyAccountId } from "@/lib/voice/ownerGate";

export const TUTORIAL_VIDEO_SLUG = "tutorials:video";

type Row = { id: string; name: string; values: Record<string, unknown> | null; updated_at: string };

export class TutorialRefusal extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

const videoOf = (r: Row): TutorialVideo | null => {
  const url = r.values?.url;
  if (typeof url !== "string" || !embedOf(url, storageBase())) return null;
  const by = r.values?.by;
  return { url, at: r.updated_at, by: typeof by === "string" && by ? by : null };
};

/** every slot's video (a slot without a row, or with a link that no longer plays, has none) */
export async function readTutorialVideos(admin: SupabaseClient): Promise<TutorialVideos> {
  const { data, error } = await admin
    .from("workflow_presets")
    .select("id, name, values, updated_at")
    .eq("user_id", agencyAccountId())
    .eq("workflow_slug", TUTORIAL_VIDEO_SLUG)
    .limit(50);
  if (error) throw new Error(`tutorial videos read: ${error.message}`);
  const out: TutorialVideos = {};
  for (const r of (data ?? []) as Row[]) {
    const slot = recordableSlot(r.name);
    const v = slot ? videoOf(r) : null;
    if (slot && v) out[slot.id] = v;
  }
  return out;
}

/** one slot's link set (the row made the first time, updated after). Refuses an unknown slot or a link that plays nowhere. */
export async function saveTutorialVideo(admin: SupabaseClient, id: unknown, link: unknown, by: string | null): Promise<{ id: TutorialId; video: TutorialVideo }> {
  const slot = recordableSlot(id);
  if (!slot) throw new TutorialRefusal("No such tutorial.", 404);
  const url = typeof link === "string" ? link.trim() : "";
  if (!embedOf(url, storageBase())) throw new TutorialRefusal(TUTORIALS_COPY.badLink);
  const account = agencyAccountId();
  const updated_at = new Date().toISOString();
  const values = { url, by };
  const scoped = () => admin.from("workflow_presets").select("id").eq("user_id", account).eq("workflow_slug", TUTORIAL_VIDEO_SLUG).eq("name", slot.id);
  const { data: found, error: readError } = await scoped().limit(1);
  if (readError) throw new Error(`tutorial video read: ${readError.message}`);
  const rowId = ((found ?? []) as { id: string }[])[0]?.id;
  const write = rowId
    ? admin.from("workflow_presets").update({ values, updated_at }).eq("id", rowId).eq("user_id", account).select("id, name, values, updated_at").single()
    : admin
        .from("workflow_presets")
        .insert({ id: randomUUID(), user_id: account, workflow_id: null, workflow_slug: TUTORIAL_VIDEO_SLUG, character_id: null, name: slot.id, values, created_at: updated_at, updated_at })
        .select("id, name, values, updated_at")
        .single();
  const { data, error } = await write;
  if (error || !data) throw new Error(`tutorial video write: ${error?.message ?? "no answer"}`);
  const video = videoOf(data as Row);
  if (!video) throw new Error("tutorial video write: the row read back without its link");
  return { id: slot.id, video };
}
