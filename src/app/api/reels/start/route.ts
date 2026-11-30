import { requireActiveUser } from "@/lib/apiRoute";
import { startSystemRun } from "@/app/api/workflows/_lib/handlers";
import { reelsBody, reelLabelOf, setupOf } from "@/lib/reels/server";
import { reelWorkflow } from "@/lib/reels/workflow";
import { reelClip } from "@/lib/studio/prepare";
import { createAdminClient } from "@/lib/supabase/server";
import { WORKFLOW_LIMITS } from "@/lib/workflows/types";
import { bodyOf, json, reelsFail } from "../_lib";

// Reels · Make cut-outs (RP1, 2026-11-30): POST { characterId, reels: [<feed item id>, …] } → the run route's answer
// ({ id, status, estimate, … }) + { left: [{ id, error }] } — ONE batch of the reel workflow, a child per reel, 8 at a
// time, one swap take (three Neon calls), each paused after its cut-out (nothing of Wan). Each reel is put on our storage
// first (the Studio's clip: the store's shared copy, else the account's; free); a reel that can't be is left out with
// its reason. The run goes through THE ORDER (the keys — 428 when one is missing —, a member's daily cap counted up to
// the cut-out, the worker). Paid: the price is on the page's button.

export const maxDuration = 300;
/** reels put on our storage at once */
const AT_ONCE = 6;

export async function POST(req: Request) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const body = await bodyOf(req);
  const characterId = typeof body?.characterId === "string" ? body.characterId.toLowerCase() : "";
  const ids = Array.isArray(body?.reels) ? [...new Set(body.reels.filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim()))] : [];
  if (!characterId || !ids.length) return json({ error: "Send { characterId, reels: [<reel id>, …] }." }, 400);
  if (ids.length > WORKFLOW_LIMITS.maxItems) return json({ error: `At most ${WORKFLOW_LIMITS.maxItems} reels at once.` }, 400);
  try {
    const setup = await setupOf(createAdminClient(), user.id, characterId);
    if (!setup) return json({ error: "Add her four reel pictures first." }, 400);
    const clips: ({ url: string; label: string } | null)[] = new Array(ids.length).fill(null);
    const left: { id: string; error: string }[] = [];
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(AT_ONCE, ids.length) }, async () => {
      for (let i = next++; i < ids.length; i = next++) {
        try {
          const c = await reelClip(user.id, ids[i]);
          clips[i] = { url: c.url, label: reelLabelOf(c.reel_id, c.handle) };
        } catch (e) {
          left.push({ id: ids[i], error: e instanceof Error ? e.message : String(e) });
        }
      }
    }));
    const ok = clips.filter((c): c is { url: string; label: string } => !!c);
    if (!ok.length) return json({ error: "None of these reels could be put on our storage.", left }, 502);
    const { body: runBody, itemMeta } = reelsBody(characterId, setup, ok);
    const res = await startSystemRun(reelWorkflow(), runBody, { source: "reels", itemMeta, capAtStop: true, params: { reels: { page: true } } });
    if (!left.length) return res;
    const answer = (await res.json()) as Record<string, unknown>;
    return json({ ...answer, left }, res.status);
  } catch (err) {
    return reelsFail(err);
  }
}
