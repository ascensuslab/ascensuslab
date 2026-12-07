import { NextResponse, after } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { readCleanActive, saveDueCleanRuns } from "@/lib/wardrobeCleanBatchServer";

// RD2a (2026-12-07) · the Library's « Clean outfits » in progress (src/lib/wardrobeCleanBatch.ts cleanActiveOf).
//   GET → { items: [{ item_id, state: "queued" | "running" | "saving" | "done" | "failed", run_id, batch_id, error?,
//           clean_item_ids?, view?: "front" | "back", engine?: "seedream" | "gpt", attempt?: 1 | 2, checked? }],
//           batches: [{ batch_id, total, done, failed, created_at }] }
// OC1 (2026-12-07): each item's trace from its run's steps (one more read; withCleanTrace) — a failed run's error is its
// verdict's words (« Not clean after a retry with … »).
// The account's clean runs of the last 7 days (one read); per photo its newest run; "done" only 10 minutes after its save.
// Once answered, a photo shown "saving" is saved now (saveDueCleanRuns for this account, no wait — the minute tick does the
// same for every account a minute later, so a closed browser changes nothing). Session auth; never cached.

const NO_STORE = { "Cache-Control": "no-store" };
export const maxDuration = 60;

export async function GET() {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  try {
    const admin = createAdminClient();
    const out = await readCleanActive(admin, user.id, { trace: true });
    if (out.items.some((i) => i.state === "saving")) after(() => saveDueCleanRuns(admin, { accountId: user.id, minAgeMs: 0, limit: 8, budgetMs: 50_000 }).then(() => undefined));
    return NextResponse.json(out, { headers: NO_STORE });
  } catch (e) {
    return failed(e);
  }
}
