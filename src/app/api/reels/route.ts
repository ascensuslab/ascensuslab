import { requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { readReels } from "@/lib/reels/server";
import { json, reelsFail } from "./_lib";

// Reels (RP1, 2026-11-30; the page /reels, src/lib/reels/pageModel.ts) — the page's whole state for the account.
//   GET → ReelsAnswer { setups: { <character id>: her reel pictures + origin }, batches: the last reel batches, a card
//         per reel (newest first), prices: { cutout, outfit, perSecond } }. Session auth; reads only. Never cached.

export const maxDuration = 30;

export async function GET() {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  try {
    return json(await readReels(createAdminClient(), user.id));
  } catch (err) {
    return reelsFail(err);
  }
}
