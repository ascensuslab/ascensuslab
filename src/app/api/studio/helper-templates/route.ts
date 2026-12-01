import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { HelperTemplateRefusal, deleteHelperTemplate, hideBuiltin, listHelperTemplates, restoreBuiltin, saveHelperTemplate, type HelperTemplateInput } from "@/lib/studio/helperTemplates";
import { withTrashReceipt } from "@/lib/trash/receipt";

// The Studio helper's templates (Create · Studio slice 2; src/lib/studio/helperTemplates.ts). Session auth; the
// account's own (team mode: the data owner's, shared by the team); service-role writes scoped to it. Never cached. The
// built-in (CSW6: one, "Swap · Body match") is code (src/lib/studio/helper.ts BUILTINS) and is not listed here; a row with
// `builtin` replaces it.
//   GET                → { templates: HelperTemplate[] } (last edited first)
//   POST { id?, builtin?, name, line?, writes?, needs?, text, examples? } → { template } (no id = a new one, or the
//                        account's copy of `builtin`; id = that one updated)
//   DELETE ?id=<uuid>  → { id, deleted: true } | 404
//   DELETE ?builtin=<key> → { builtin, hidden: true } — a built-in deleted for the account (its copy kept, hidden)
//   PATCH { builtin, hidden: false } → { builtin, hidden: false } — a deleted built-in brought back

const NO_STORE = { "Cache-Control": "no-store" };
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: NO_STORE });

export async function GET() {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    return NextResponse.json({ templates: await listHelperTemplates(createAdminClient(), user.id) }, { headers: NO_STORE });
  } catch (err) {
    return failed(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const body = (await req.json().catch(() => null)) as HelperTemplateInput | null;
    if (!body || typeof body !== "object") return bad("Send { name, text } (and id to change one).");
    const { id, builtin, name, line, writes, needs, text, examples } = body;
    return NextResponse.json({ template: await saveHelperTemplate(createAdminClient(), user.id, { id, builtin, name, line, writes, needs, text, examples }) }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof HelperTemplateRefusal) return bad(err.message, err.status);
    return failed(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const builtin = req.nextUrl.searchParams.get("builtin");
    if (builtin !== null) return NextResponse.json({ builtin: await hideBuiltin(createAdminClient(), user.id, builtin.trim()), hidden: true }, { headers: NO_STORE });
    const id = (req.nextUrl.searchParams.get("id") ?? "").trim();
    const { value: gone, trash } = await withTrashReceipt(() => deleteHelperTemplate(createAdminClient(), user.id, id));
    if (!gone) return bad("No such template.", 404);
    return NextResponse.json({ id: id.toLowerCase(), deleted: true, trash }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof HelperTemplateRefusal) return bad(err.message, err.status);
    return failed(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const body = (await req.json().catch(() => null)) as { builtin?: unknown; hidden?: unknown } | null;
    if (!body || body.hidden !== false) return bad("Send { builtin, hidden: false } to bring a built-in back.");
    return NextResponse.json({ builtin: await restoreBuiltin(createAdminClient(), user.id, body.builtin), hidden: false }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof HelperTemplateRefusal) return bad(err.message, err.status);
    return failed(err);
  }
}
