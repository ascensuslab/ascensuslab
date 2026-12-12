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
// SP-W5 1 (2026-12-12): NO route config of its own (it had maxDuration 60). Vercel builds one function per config, and
// this was the only GET the Library makes on arrival in the 60 s one, which little else warms: measured on www, 1.3–1.7 s
// after a few quiet minutes against 0.3–0.4 s warm (the database part is ≈ 4 ms). Without it the route sits in the
// project's default function with the Library's own list read (GET /api/wardrobe) and the shell's reads, at the project's
// default limit (300 s — the save after the answer stops at its own 50 s budget). Pinned: scripts/warm-routes-golden.mts.

const NO_STORE = { "Cache-Control": "no-store" };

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
