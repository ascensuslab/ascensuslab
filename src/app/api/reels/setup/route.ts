import { requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { saveSetup, setupOf } from "@/lib/reels/server";
import { bodyOf, json, reelsFail } from "../_lib";

// Reels · a character's four reel pictures (RP1): PUT { characterId, face, expressions, bodyRefs: [1–4], look? } →
// { setup } (kept as her one "reels:setup" preset; every picture on our storage). 400 · 404 no such character. Free.
// GET ?character=<id> (CS1, 2026-11-30 — Image Studio's Character swap fills her pictures from it) → { setup } = her saved
// setup, else the pictures her last reel batch ran with, else null ({ face, expressions, bodyRefs }). Reads only.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: Request) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const id = (new URL(req.url).searchParams.get("character") ?? "").trim().toLowerCase();
  if (!UUID.test(id)) return json({ error: "Send ?character=<character id>." }, 400);
  try {
    const s = await setupOf(createAdminClient(), user.id, id);
    return json({ setup: s ? { face: s.face, expressions: s.expressions, bodyRefs: s.bodyRefs } : null });
  } catch (err) {
    return reelsFail(err);
  }
}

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
