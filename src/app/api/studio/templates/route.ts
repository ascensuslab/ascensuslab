import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { TemplateRefusal, deleteTemplate, listTemplates, removeFromTemplate, saveTemplate } from "@/lib/studio/templates";
import { withTrashReceipt } from "@/lib/trash/receipt";

// The Studio's prompt templates (ST2; src/lib/studio/templates.ts). Session auth; the account's own (team mode: the
// data owner's, shared by the team); service-role writes scoped to it. Never cached.
//   GET                          → { templates: [{ id, name, prompt, updatedAt }] } (last edited first)
//   POST { id?, name, prompt, characters?, engines?, kind? } → { template }  (no id = a new one; id = that one updated;
//                                  characters = the character tags, ST2c; engines = the engine families, TE1; kind =
//                                  "image" | "video" | null, the Studio it belongs in, TE2 — each left out on an update = kept;
//                                  TV1: an update with a different prompt → 409, unless rewrite: true — TPR1, Adam
//                                  2026-12-06: Edit prompt; the old text is kept in values.prompts); TN1: note = the
//                                  team's words about it (≤ 2,000; left out = kept, "" = removed; never in the prompt);
//                                  TM2: model = the exact model id it is made for (picking it switches the Studio to
//                                  it; left out = kept, "" or null = removed)
//   PATCH { id, out: [key…] }    → { template } | 404 | 400  (TPR1: those tries no longer count for it — merged into
//                                  values.out, deduped, the last 1000; the runs stay in History / All generations)
//   DELETE ?id=<uuid>            → { id, deleted: true } | 404

const NO_STORE = { "Cache-Control": "no-store" };
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: NO_STORE });

export async function GET() {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    return NextResponse.json({ templates: await listTemplates(createAdminClient(), user.id) }, { headers: NO_STORE });
  } catch (err) {
    return failed(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const body = (await req.json().catch(() => null)) as { id?: unknown; name?: unknown; prompt?: unknown; characters?: unknown; engines?: unknown; kind?: unknown; rewrite?: unknown; note?: unknown; model?: unknown } | null;
    if (!body || typeof body !== "object") return bad("Send { name, prompt } (and id to change one).");
    return NextResponse.json({ template: await saveTemplate(createAdminClient(), user.id, { id: body.id, name: body.name, prompt: body.prompt, characters: body.characters, engines: body.engines, kind: body.kind, rewrite: body.rewrite, note: body.note, model: body.model }) }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof TemplateRefusal) return bad(err.message, err.status);
    return failed(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const body = (await req.json().catch(() => null)) as { id?: unknown; out?: unknown } | null;
    if (!body || typeof body !== "object" || body.out === undefined) return bad("Send { id, out: [try ids] }.");
    const template = await removeFromTemplate(createAdminClient(), user.id, body.id, body.out);
    if (!template) return bad("No such template.", 404);
    return NextResponse.json({ template }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof TemplateRefusal) return bad(err.message, err.status);
    return failed(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const id = (req.nextUrl.searchParams.get("id") ?? "").trim();
    const { value: gone, trash } = await withTrashReceipt(() => deleteTemplate(createAdminClient(), user.id, id));
    if (!gone) return bad("No such template.", 404);
    return NextResponse.json({ id: id.toLowerCase(), deleted: true, trash }, { headers: NO_STORE });
  } catch (err) {
    return failed(err);
  }
}
