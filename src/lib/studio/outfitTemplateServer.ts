// RD1j / RD2a · the account's OUTFIT EXTRACTION template and the engine its last try used — SERVER ONLY (reads only). One
// place for GET /api/studio/templates/outfit (the Library's "Extract outfit in Studio") and POST /api/wardrobe/clean-batch
// (the Library's "Clean outfits", RD2a).
//   readOutfitTemplate(admin, accountId, templateId?) → { template, model } | null
//     The account's templates (listTemplates) that extract an outfit (isOutfitExtraction on the name / prompt; not a video
//     one); `templateId` given → that one only (null when it is not one of them). Then — only when one is left — the
//     account's newest USES_MAX runs stamped with one of those templates (params->studio->template->>id) →
//     pickExtractionTemplate (libraryHandoff.ts): the most recently used or updated, and the picture engine of its newest
//     try (null = none). The uses failing leaves the templates' own times (one warning).
//   readOutfitPair(admin, accountId) → { front, frontBack, prompts } | null
//     OC1 (2026-12-07, Adam): the Library's Clean outfits picks the template per photo — « Outfit · Front » or « Outfit ·
//     Front + back » (outfitClean/decide.ts pickOutfitPair, by normalised name, among the account's picture templates).
//     One of the pair missing → the account's single extraction template (readOutfitTemplate's pick) serves both; none →
//     null. `prompts` = outfitPromptsOf: each template's text × each engine (Seedream 5.5 Edit, GPT Image 2.6), as the
//     Studio's Generate sends it (normalizeTags, then toModelPrompt for that model).

import type { SupabaseClient } from "@supabase/supabase-js";
import { listTemplates } from "@/lib/studio/templates";
import { isOutfitExtraction } from "@/lib/studio/outfitExtraction";
import { pickExtractionTemplate, type TemplateUse } from "@/lib/studio/libraryHandoff";
import type { StudioTemplate } from "@/lib/studio/play";
import { normalizeTags, toModelPrompt } from "@/lib/studio/tags";
import { OUTFIT_ENGINES, OUTFIT_ENGINE_KEYS, OUTFIT_TEMPLATE_KEYS, type OutfitPrompts, type OutfitTemplate } from "@/lib/outfitClean/definition";
import { pickOutfitPair } from "@/lib/outfitClean/decide";

const USES_MAX = 50;

export async function readOutfitTemplate(admin: SupabaseClient, accountId: string, templateId?: string | null): Promise<{ template: StudioTemplate; model: string | null } | null> {
  return pickOf(admin, accountId, await listTemplates(admin, accountId), templateId);
}

/** readOutfitTemplate on a list already read */
async function pickOf(admin: SupabaseClient, accountId: string, all: readonly StudioTemplate[], templateId?: string | null): Promise<{ template: StudioTemplate; model: string | null } | null> {
  const want = templateId ? templateId.toLowerCase() : null;
  const list = all.filter((t) => t.kind !== "video" && isOutfitExtraction(t.prompt, t.name) && (!want || t.id.toLowerCase() === want));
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

/** the pair the Clean outfits press runs with: each template (the same one twice when the account has one extraction
 *  template only), and the four prompts */
export type OutfitPair = Record<OutfitTemplate, StudioTemplate> & { prompts: OutfitPrompts };

/** The four prompts: each template's text as the Studio's box holds it (normalizeTags), converted for each engine
 *  (toModelPrompt — the Studio's Generate). Pure. */
export function outfitPromptsOf(pair: Record<OutfitTemplate, Pick<StudioTemplate, "prompt">>): OutfitPrompts {
  return Object.fromEntries(
    OUTFIT_TEMPLATE_KEYS.map((t) => [t, Object.fromEntries(OUTFIT_ENGINE_KEYS.map((e) => [e, toModelPrompt(normalizeTags(pair[t].prompt), OUTFIT_ENGINES[e].id, "image")]))]),
  ) as OutfitPrompts;
}

/** OC1: « Outfit · Front » + « Outfit · Front + back » (see the header); one missing → the single extraction template for
 *  both; none → null. Reads only. */
export async function readOutfitPair(admin: SupabaseClient, accountId: string): Promise<OutfitPair | null> {
  const all = await listTemplates(admin, accountId);
  const found = pickOutfitPair(all.filter((t) => t.kind !== "video"));
  let pair: Record<OutfitTemplate, StudioTemplate>;
  if (found.front && found.frontBack) pair = { front: found.front, frontBack: found.frontBack };
  else {
    const one = await pickOf(admin, accountId, all);
    if (!one) return null;
    pair = { front: one.template, frontBack: one.template };
  }
  return { ...pair, prompts: outfitPromptsOf(pair) };
}
