// POST /api/media/ids { urls: [file URL, ≤ MEDIA_IDS_MAX] } (MI1, 2026-12-14) — each file's id: the id of the database row
// that stores it, so a picture or video has ONE id wherever the Lightbox opens it (the rule: lib/mediaIds.ts; the reads:
// lib/mediaIdsServer.ts). → { ids: { <file URL>: <id> } } — every file asked gets one (a file no row stores: its key).
// A read only (POST because the URLs are too long for a query; not logged — accountEvents NOT_LOGGED). Service role,
// scoped by the acting account. 400 a malformed body · 401 · 500.

import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { readMediaIdsBody } from "@/lib/mediaIds";
import { resolveMediaIds } from "@/lib/mediaIdsServer";

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const urls = readMediaIdsBody(await req.json().catch(() => null));
  if (!urls) return NextResponse.json({ error: "Send { urls: [...] } with 1 to 100 https file URLs." }, { status: 400 });
  try {
    return NextResponse.json({ ids: await resolveMediaIds(createAdminClient(), user.id, urls) }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return failed(err);
  }
}
