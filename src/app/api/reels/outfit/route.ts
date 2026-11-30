import { requireActiveUser } from "@/lib/apiRoute";
import { startSystemRun } from "@/app/api/workflows/_lib/handlers";
import { outfitBody } from "@/lib/reels/server";
import { reelOutfitWorkflow } from "@/lib/reels/workflow";
import { createAdminClient } from "@/lib/supabase/server";
import { bodyOf, json, reelsFail } from "../_lib";

// Reels · Change outfit (RP1, 2026-11-30 — Bartolic: at the check "he must also be able to switch clothes only if he
// wants to"): POST { run, outfit, picture? } → the run route's answer ({ id, status, estimate, … }). A run of "Reel ·
// change outfit": one Seedream 5.5 swap on the reel's own depth map, face and body pictures with its swap prompt + the
// outfit (+ the outfit's picture as Image 5), then Bria's cut-out — a real generation, nothing painted on. Paid (≈ 5¢:
// the price is on the page's button). The reel's run is untouched until its video takes the outfit (check `use`).

export const maxDuration = 30;

export async function POST(req: Request) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const body = await bodyOf(req);
  if (!body || typeof body.run !== "string") return json({ error: "Send { run, outfit, picture? }." }, 400);
  try {
    const picture = typeof body.picture === "string" && body.picture.trim() ? body.picture.trim() : null;
    const { body: runBody, params } = await outfitBody(createAdminClient(), user.id, body.run.toLowerCase(), String(body.outfit ?? ""), picture);
    return await startSystemRun(reelOutfitWorkflow(), runBody, { source: "reels", params });
  } catch (err) {
    return reelsFail(err);
  }
}
