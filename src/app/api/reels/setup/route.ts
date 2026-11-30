import { requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { saveSetup } from "@/lib/reels/server";
import { bodyOf, json, reelsFail } from "../_lib";

// Reels · a character's four reel pictures (RP1): PUT { characterId, face, expressions, bodyRefs: [1–4], look? } →
// { setup } (kept as her one "reels:setup" preset; every picture on our storage). 400 · 404 no such character. Free.

export async function PUT(req: Request) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const body = await bodyOf(req);
  if (!body) return json({ error: "Send { characterId, face, expressions, bodyRefs }." }, 400);
  try {
    const setup = await saveSetup(createAdminClient(), user.id, String(body.characterId ?? "").toLowerCase(), body);
    return json({ setup });
  } catch (err) {
    return reelsFail(err);
  }
}
