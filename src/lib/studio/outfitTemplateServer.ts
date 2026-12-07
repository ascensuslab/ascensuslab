// RD1j / RD2a · the account's OUTFIT EXTRACTION template and the engine its last try used — SERVER ONLY (reads only). One
// place for GET /api/studio/templates/outfit (the Library's "Extract outfit in Studio") and POST /api/wardrobe/clean-batch
// (the Library's "Clean outfits", RD2a).
//   readOutfitTemplate(admin, accountId, templateId?) → { template, model } | null
//     The account's templates (listTemplates) that extract an outfit (isOutfitExtraction on the name / prompt; not a video
//     one); `templateId` given → that one only (null when it is not one of them). Then — only when one is left — the
//     account's newest USES_MAX runs stamped with one of those templates (params->studio->template->>id) →
//     pickExtractionTemplate (libraryHandoff.ts): the most recently used or updated, and the picture engine of its newest
//     try (null = none). The uses failing leaves the templates' own times (one warning).

import type { SupabaseClient } from "@supabase/supabase-js";
import { listTemplates } from "@/lib/studio/templates";
import { isOutfitExtraction } from "@/lib/studio/outfitExtraction";
import { pickExtractionTemplate, type TemplateUse } from "@/lib/studio/libraryHandoff";
import type { StudioTemplate } from "@/lib/studio/play";

const USES_MAX = 50;

export async function readOutfitTemplate(admin: SupabaseClient, accountId: string, templateId?: string | null): Promise<{ template: StudioTemplate; model: string | null } | null> {
  const want = templateId ? templateId.toLowerCase() : null;
  const list = (await listTemplates(admin, accountId)).filter((t) => t.kind !== "video" && isOutfitExtraction(t.prompt, t.name) && (!want || t.id.toLowerCase() === want));
  if (!list.length) return null;
  const { data, error } = await admin
    .from("workflow_runs")
    .select("tpl:params->studio->template->>id, model:params->studio->>model, created_at")
    .eq("user_id", accountId)
    .in("params->studio->template->>id", list.map((t) => t.id))
    .order("created_at", { ascending: false })
    .limit(USES_MAX);
  if (error) console.warn("[templates/outfit] uses read skipped:", error.message);
  const uses: TemplateUse[] = ((error ? [] : (data ?? [])) as { tpl: unknown; model: unknown; created_at: unknown }[])
    .filter((r) => typeof r.tpl === "string")
    .map((r) => ({ template: String(r.tpl), model: typeof r.model === "string" ? r.model : null, at: typeof r.created_at === "string" ? r.created_at : "" }));
  return pickExtractionTemplate(list, uses);
}
