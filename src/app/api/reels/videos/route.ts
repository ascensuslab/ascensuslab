import { requireActiveUser } from "@/lib/apiRoute";
import { checkMemberCap } from "@/lib/memberCap";
import { moneyWords } from "@/lib/reels/estimate";
import { makeVideos, readReels, readResolution, videoPlan } from "@/lib/reels/server";
import { createAdminClient } from "@/lib/supabase/server";
import { workerReady, WORKER_NOT_READY } from "@/lib/workflows/worker";
import { bodyOf, json, reelsFail } from "../_lib";

// Reels · Make videos (RP1, 2026-11-30): POST { batch, resolution: "480p" | "720p", runs?: [<reel run id>], dryRun? }
//   → { started, closed, failed, usd } (dryRun: { count, skip, usd } and nothing done).
// The batch's reels OK'd at the check (or those of `runs`) go on to Wan 3.0 Prime at that resolution, each with the
// swap kept (an outfit change put in); the skipped ones are closed (cancelled: nothing more is spent). The price = the
// clips' whole seconds × Wan's price a second; a member's daily cap counts it. Paid: the price is on the page's button.

export const maxDuration = 120;

export async function POST(req: Request) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const body = await bodyOf(req);
  const resolution = readResolution(body?.resolution);
  if (!body || typeof body.batch !== "string" || !resolution) return json({ error: "Send { batch, resolution: \"480p\" | \"720p\" }." }, 400);
  const ids = Array.isArray(body.runs) ? body.runs.filter((x): x is string => typeof x === "string").map((x) => x.toLowerCase()) : null;
  try {
    const admin = createAdminClient();
    const all = await readReels(admin, user.id);
    const batch = all.batches.find((b) => b.id === String(body.batch).toLowerCase());
    if (!batch) return json({ error: "No batch of reels with that id." }, 404);
    const plan = videoPlan(batch.cards, resolution, all.prices, ids);
    if (body.dryRun === true) return json({ count: plan.runs.length, skip: plan.skip.length, usd: plan.usd, resolution });
    if (!plan.runs.length && !plan.skip.length) return json({ error: "No reel is OK'd or skipped yet." }, 409);
    if (plan.runs.length && !workerReady()) return json({ error: WORKER_NOT_READY }, 503);
    const capped = await checkMemberCap(admin, user, plan.usd);
    if (capped) return json({ error: capped.error, ...(capped.code ? { code: capped.code } : {}) }, capped.status);
    const r = await makeVideos(admin, user.id, plan);
    return json({ ...r, usd: plan.usd, price: moneyWords(plan.usd) });
  } catch (err) {
    return reelsFail(err);
  }
}
