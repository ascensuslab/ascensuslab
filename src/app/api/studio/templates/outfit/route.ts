import { NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { readOutfitTemplate } from "@/lib/studio/outfitTemplateServer";

// RD1j (2026-12-06, Adam): the Library's "Extract outfit in Studio" — which of the account's templates extracts an outfit,
// and the engine its last try used (src/lib/studio/libraryHandoff.ts pickExtractionTemplate).
//   GET → { template: { id, name } | null, model: string | null }
// Reads only: the account's templates (listTemplates), then — only when one extracts an outfit — the account's newest
// USES_MAX runs stamped with one of those templates (params->studio->template->>id). Session auth; never cached.
// RD2a (2026-12-07): the reads moved, unchanged, to src/lib/studio/outfitTemplateServer.ts readOutfitTemplate — the
// Library's "Clean outfits" (POST /api/wardrobe/clean-batch) picks its template with the same code.

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET() {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const got = await readOutfitTemplate(createAdminClient(), user.id);
    return NextResponse.json({ template: got ? { id: got.template.id, name: got.template.name } : null, model: got?.model ?? null }, { headers: NO_STORE });
  } catch (err) {
    return failed(err);
  }
}
