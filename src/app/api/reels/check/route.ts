import { requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { setCheck } from "@/lib/reels/server";
import { bodyOf, json, reelsFail } from "../_lib";

// Reels · the check (RP1): POST { run, verdict: "ok" | "skip" | null } → { ok: true }. `run` = the reel's run (paused
// at its cut-out). 404 · 409 not at the check. Free.

export async function POST(req: Request) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const body = await bodyOf(req);
  const verdict = body?.verdict === "ok" || body?.verdict === "skip" ? body.verdict : body?.verdict === null ? null : undefined;
  if (!body || typeof body.run !== "string" || verdict === undefined) return json({ error: "Send { run, verdict: \"ok\" | \"skip\" | null }." }, 400);
  try {
    await setCheck(createAdminClient(), user.id, body.run.toLowerCase(), verdict, user.actorName ?? null);
    return json({ ok: true });
  } catch (err) {
    return reelsFail(err);
  }
}
