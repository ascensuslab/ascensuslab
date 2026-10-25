import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { TrendingSourceError } from "@/lib/trending/errors";
import { ITEM_ID_RE } from "@/lib/trending/shape";
import { PickRefusal, pickOutfit } from "@/lib/trending/outfitPick";
import { CS_COPY } from "@/components/trending/copy/copyModel";

// The outfit pick (slice H2, 2026-10-14 — src/lib/trending/outfitPick.ts is the work; CHANGES §4 "Outfit · Auto").
//   POST { reel_id, character_id, again?: boolean, exclude?: uuid[] }
//     → { pick_id, outfit_id, outfit: { id, name, url }, reason, frames, cost_usd, reused? }
//     → { pick_id, outfit_id: null, reason } (200 — a failed pick: the reason says why, in the user's words (H4: the
//       copy's own words · the frames · no outfits · the model call failed · Haiku picked none); its outfit_picks row is
//       written; the sheet shows the line + Try again)
// 400 a bad body · 401 not signed in · 403 an inactive account · 404 the character / the reel · 429 today's outfit-pick budget
// used up (the cap's words) · 500 anything else, in words (the cause in the log, never in the answer). Session auth. The one call in the Copy sheet that spends before Queue (Claude Haiku
// 5.5, a fraction of a cent).

export const maxDuration = 120;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const b = (await req.json().catch(() => null)) as { reel_id?: unknown; character_id?: unknown; again?: unknown; exclude?: unknown } | null;
  const reelId = typeof b?.reel_id === "string" ? b.reel_id : "";
  const characterId = typeof b?.character_id === "string" ? b.character_id.toLowerCase() : "";
  if (!ITEM_ID_RE.test(reelId) || !UUID_RE.test(characterId)) return NextResponse.json({ error: "Send { reel_id, character_id }." }, { status: 400 });
  const exclude = Array.isArray(b?.exclude) ? b.exclude.filter((x): x is string => typeof x === "string" && UUID_RE.test(x)).slice(0, 200) : undefined;
  try {
    const out = await pickOutfit(createAdminClient(), user.id, { reelId, characterId, again: b?.again === true, ...(exclude ? { exclude } : {}) });
    return NextResponse.json(out);
  } catch (err) {
    if (err instanceof PickRefusal || err instanceof TrendingSourceError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error(`outfit pick ${reelId} · server: ${err instanceof Error ? err.message : String(err)}`);
    return NextResponse.json({ error: CS_COPY.pickServer }, { status: 500 });
  }
}
