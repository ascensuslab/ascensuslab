import { NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { listTemplates } from "@/lib/studio/templates";
import { isOutfitExtraction } from "@/lib/studio/outfitExtraction";
import { pickExtractionTemplate, type TemplateUse } from "@/lib/studio/libraryHandoff";

// RD1j (2026-12-06, Adam): the Library's "Extract outfit in Studio" — which of the account's templates extracts an outfit,
// and the engine its last try used (src/lib/studio/libraryHandoff.ts pickExtractionTemplate).
//   GET → { template: { id, name } | null, model: string | null }
// Reads only: the account's templates (listTemplates), then — only when one extracts an outfit — the account's newest
// USES_MAX runs stamped with one of those templates (params->studio->template->>id). Session auth; never cached.

const NO_STORE = { "Cache-Control": "no-store" };
const USES_MAX = 50;

export async function GET() {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const admin = createAdminClient();
    const list = (await listTemplates(admin, user.id)).filter((t) => t.kind !== "video" && isOutfitExtraction(t.prompt, t.name));
    if (!list.length) return NextResponse.json({ template: null, model: null }, { headers: NO_STORE });
    const { data, error } = await admin
      .from("workflow_runs")
      .select("tpl:params->studio->template->>id, model:params->studio->>model, created_at")
      .eq("user_id", user.id)
      .in("params->studio->template->>id", list.map((t) => t.id))
      .order("created_at", { ascending: false })
      .limit(USES_MAX);
    // the uses failing leaves the templates' own times (one warning) — the button still answers
    if (error) console.warn("[templates/outfit] uses read skipped:", error.message);
    const uses: TemplateUse[] = ((error ? [] : (data ?? [])) as { tpl: unknown; model: unknown; created_at: unknown }[])
      .filter((r) => typeof r.tpl === "string")
      .map((r) => ({ template: String(r.tpl), model: typeof r.model === "string" ? r.model : null, at: typeof r.created_at === "string" ? r.created_at : "" }));
    const got = pickExtractionTemplate(list, uses);
    return NextResponse.json({ template: got ? { id: got.template.id, name: got.template.name } : null, model: got?.model ?? null }, { headers: NO_STORE });
  } catch (err) {
    return failed(err);
  }
}
