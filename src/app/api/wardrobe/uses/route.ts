import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { listWardrobeUses } from "@/lib/wardrobeUses";
import { readWardrobeId } from "@/lib/wardrobeServer";

// The Library's "Used in" (docs/LIBRARY.md): the runs one of the account's pictures was used in.
//   GET ?id=<wardrobe item id> → { uses: [{ runId, at, name, status }] } newest first, ≤ 50 (`name` as History shows it)
// Recorded by the server when a run is created (createRun → src/lib/wardrobeUses.ts recordRunUses); the table missing →
// { uses: [] }. Service role, scoped by the account. 401 · 404 not one of the account's pictures · 500 on a database error.

const NOT_FOUND = { error: "wardrobe item not found" };

export async function GET(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const id = readWardrobeId(req.nextUrl.searchParams.get("id"));
  if (!id) return NextResponse.json(NOT_FOUND, { status: 404 });
  try {
    const uses = await listWardrobeUses(createAdminClient(), user.id, id);
    if (!uses) return NextResponse.json(NOT_FOUND, { status: 404 });
    return NextResponse.json({ uses });
  } catch (e) {
    return failed(e);
  }
}
