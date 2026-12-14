import { NextRequest, NextResponse } from "next/server";
import { failed } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { actorOf } from "@/lib/team";
import { CT_PHOTOS_WORDS, readCtPhotosAdd } from "@/lib/ctExport/photos";
import { addCtPhotos, ctPhotosDeps, type CtPhotosRefusal } from "@/lib/ctExport/photosServer";
import { badBody, requireCtUser } from "@/lib/ctExport/route";

// CA2 (2026-12-14) — From Content Tracker: the photos picked there (lib/ctExport/photoPick.ts) → her candid photos. The
// export's gate (requireCtUser: the person connected in Settings › Trend Hub, else 403 { error: "not_connected" }); the CRM
// is asked as that person, so their Content Tracker rights decide. The rules: lib/ctExport/photosServer.ts.
//   POST { character_id, ids: 1–30 } → { results: [{ id, ok, error? }] } — the originals copied byte for byte
//   refusals { error (words), code }: 404 not the account's character · 428 the connection ended · 403 · 502

const refusal = (r: CtPhotosRefusal): NextResponse =>
  r.code === "no_character"
    ? NextResponse.json({ error: "character not found" }, { status: 404 })
    : NextResponse.json({ error: CT_PHOTOS_WORDS[r.code], code: r.code }, { status: r.status });

export async function POST(req: NextRequest) {
  const gate = await requireCtUser();
  if (!gate.user) return gate.refusal;
  const b = readCtPhotosAdd(await req.json().catch(() => null));
  if ("error" in b) return badBody(b.error);
  const { user } = gate;
  try {
    const r = await addCtPhotos(ctPhotosDeps(createAdminClient()), { accountId: user.id, ownerIds: user.ownerIds, personId: user.actorId, addedBy: actorOf(user) }, b.ok);
    return r.ok ? NextResponse.json({ results: r.results }) : refusal(r);
  } catch (err) {
    return failed(err);
  }
}
