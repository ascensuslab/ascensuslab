import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import {
  CarouselTemplateRefusal, deleteCarouselTemplate, hideCarouselBuiltin, listCarouselTemplates, restoreCarouselBuiltin, saveCarouselTemplate, setOwnCarouselHidden,
  type CarouselTemplateInput,
} from "@/lib/studio/carouselTemplatesStore";
import { withTrashReceipt } from "@/lib/trash/receipt";

// The Carousel templates (CB5b, 2026-12-02; src/lib/studio/carouselTemplates.ts + carouselTemplatesStore.ts) — the
// helper-templates route's shape. Session auth; the account's own (team mode: the data owner's, shared by the team);
// service-role writes scoped to it. Never cached. The built-ins (Now, Big, Moment, Pro, Grid) are code
// (CAROUSEL_BUILTINS) and are not listed here; a row with `builtin` replaces one.
//   GET                → { templates: CarouselTemplate[] } (last edited first)
//   POST { id?, builtin?, name, line?, ask, prompt, promptNoFace?, model? } → { template } (no id = a new position of the
//                        account's own, or its copy of `builtin`; id = that one updated)
//   DELETE ?id=<uuid>  → { id, deleted: true } | 404 (a built-in's copy going = back to the original)
//   DELETE ?builtin=<key> → { builtin, hidden: true } — a built-in deleted for the account (its copy kept, hidden)
//   PATCH { builtin, hidden: false } → { builtin, hidden: false } — a deleted built-in brought back
//   PATCH { id, hidden: boolean } → { id, hidden } — CM1: one of the account's own kept out of the bar / back

const NO_STORE = { "Cache-Control": "no-store" };
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: NO_STORE });

export async function GET() {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    return NextResponse.json({ templates: await listCarouselTemplates(createAdminClient(), user.id) }, { headers: NO_STORE });
  } catch (err) {
    return failed(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const body = (await req.json().catch(() => null)) as CarouselTemplateInput | null;
    if (!body || typeof body !== "object") return bad("Send { name, ask, prompt, promptNoFace } (and id to change one).");
    // CT1: `model` = the template's model { id, name, quality } (absent = the one it had)
    const { id, builtin, name, line, ask, prompt, promptNoFace, model } = body;
    return NextResponse.json({ template: await saveCarouselTemplate(createAdminClient(), user.id, { id, builtin, name, line, ask, prompt, promptNoFace, model }) }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof CarouselTemplateRefusal) return bad(err.message, err.status);
    return failed(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const builtin = req.nextUrl.searchParams.get("builtin");
    if (builtin !== null) return NextResponse.json({ builtin: await hideCarouselBuiltin(createAdminClient(), user.id, builtin.trim()), hidden: true }, { headers: NO_STORE });
    const id = (req.nextUrl.searchParams.get("id") ?? "").trim();
    const { value: gone, trash } = await withTrashReceipt(() => deleteCarouselTemplate(createAdminClient(), user.id, id));
    if (!gone) return bad("No such template.", 404);
    return NextResponse.json({ id: id.toLowerCase(), deleted: true, trash }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof CarouselTemplateRefusal) return bad(err.message, err.status);
    return failed(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const body = (await req.json().catch(() => null)) as { id?: unknown; builtin?: unknown; hidden?: unknown } | null;
    if (body && body.id !== undefined && typeof body.hidden === "boolean") {
      return NextResponse.json({ id: await setOwnCarouselHidden(createAdminClient(), user.id, body.id, body.hidden), hidden: body.hidden }, { headers: NO_STORE });
    }
    if (!body || body.hidden !== false) return bad("Send { builtin, hidden: false } to bring a built-in back, or { id, hidden } for one of your own.");
    return NextResponse.json({ builtin: await restoreCarouselBuiltin(createAdminClient(), user.id, body.builtin), hidden: false }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof CarouselTemplateRefusal) return bad(err.message, err.status);
    return failed(err);
  }
}
