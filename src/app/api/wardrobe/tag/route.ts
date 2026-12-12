import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { TAG_BATCH_MAX } from "@/lib/outfitTags";
import { tagOutfits } from "@/lib/outfitTagsServer";

// OT1 (2026-12-08, Bartolic): the Library's « Write tags (N) » — the search tags of the account's untagged outfits, one
// picture-reader call each (src/lib/outfitTagsServer.ts). The browser sends the missing ones in parts.
//   POST { ids: string[] (1–TAG_BATCH_MAX) } → { tagged: id[], skipped: id[] (already tagged), failed: [{ id, error }], usd }
//        · 400 a bad body · 428 no OpenRouter key (nothing called)
// Session auth (any person of the account); service role, scoped by the account.

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  try {
    const body = (await req.json().catch(() => null)) as { ids?: unknown } | null;
    const ids = Array.isArray(body?.ids) ? body.ids.filter((x): x is string => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x)) : [];
    if (!ids.length || ids.length > TAG_BATCH_MAX) return NextResponse.json({ error: `send 1–${TAG_BATCH_MAX} outfit ids` }, { status: 400 });
    const out = await tagOutfits(createAdminClient(), user.id, ids);
    if (out.noKey) return NextResponse.json({ error: "Add an OpenRouter key in Settings to write tags", code: "no_openrouter_key" }, { status: 428 });
    return NextResponse.json(out);
  } catch (e) {
    return failed(e);
  }
}
