// GET /api/media/open?id= — FI1: the row a copied id names (Copy ID's text: a row's uuid, "<uuid>#<n>", a Trending post or
// highlight id), in the shape the opener draws in the Lightbox (lib/findById.ts MediaHit). Session auth; service-role reads
// scoped to the caller's account (lib/findByIdServer.ts). Nothing is written or spent.
//   → 200 { hit } · 400 not an id · 404 no row of this account (or of Trending) has it
import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { readMediaRef } from "@/lib/findById";
import { findMediaById } from "@/lib/findByIdServer";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const ref = readMediaRef(req.nextUrl.searchParams.get("id") ?? "");
  if (!ref) return NextResponse.json({ error: "Send ?id= with the id Copy ID gave." }, { status: 400, headers: NO_STORE });
  try {
    const hit = await findMediaById(createAdminClient(), user.id, ref);
    if (!hit) return NextResponse.json({ error: "Nothing in this account has that id." }, { status: 404, headers: NO_STORE });
    return NextResponse.json({ hit }, { headers: NO_STORE });
  } catch (err) {
    return failed(err);
  }
}
