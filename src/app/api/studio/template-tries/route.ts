import { NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { readTemplateRuns } from "@/lib/studio/templateTriesServer";
import { packRuns } from "@/lib/studio/templateTriesRead";

// TT1 (2026-12-15): the Templates page's tries (/studio/templates) — every Studio run stamped with a template, and the
// runs with no template whose prompt is a saved template's text, whatever their age (lib/studio/templateTriesRead.ts).
// Session auth; the account's own (team mode: the data owner's, like /api/studio/templates); service-role reads scoped
// to it. Read only, never cached.
//   GET → { prompts: [text…], runs: [{ id, at, model, template, basedOn, edited, p }] }  (p = its prompt's index; newest
//         first). The page applies the reading rules (templateTries) itself.

export async function GET() {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    return NextResponse.json(packRuns(await readTemplateRuns(createAdminClient(), user.id)), { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return failed(err);
  }
}
