import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { readUuid } from "@/lib/charactersServer";
import { setSheetBuild } from "@/lib/sheetBuildsServer";

// SH1 (2026-12-13): one generation hidden from a character's Generations grid, or shown there again (lib/sheetBuilds.ts —
// her page's lightbox: Hide from her page / Show on her page). Only her settings.sheet_builds lists change: the
// generation itself, the Feed, the Library and storage are untouched.
//   POST { id: <character>, generation: <generations id>, hide: boolean } → { ok: true }  · 404 not the account's

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const body = (await req.json().catch(() => null)) as { id?: unknown; generation?: unknown; hide?: unknown } | null;
  const id = readUuid(body?.id);
  const generation = readUuid(body?.generation);
  if (!id || !generation || typeof body?.hide !== "boolean") return NextResponse.json({ error: "Send { id, generation, hide }." }, { status: 400 });
  try {
    const ok = await setSheetBuild(createAdminClient(), user.id, id, generation, body.hide);
    return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "not found" }, { status: 404 });
  } catch (e) {
    return failed(e);
  }
}
