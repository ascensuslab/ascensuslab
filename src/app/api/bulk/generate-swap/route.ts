import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireUser, unauthorized } from "@/lib/apiRoute";
import { submitSwapItem } from "@/lib/bulkSwapServer";

// Bulk › Photos — POST /api/bulk/generate-swap { itemId } submits ONE photo of a photos batch as
// one swap (docs/BULK_SWAP.md), through startSwapJob's one-click path: the row goes in first, Gemini
// writes the prompt from the batch's Notes on the server (≈ 20 s), then RunPod. generate-wan's
// structure and its server-side CLAIM (one submitter per item, 2026-09-26):
//   → { generationId, jobRef, seed, usd }            submitted (seed = what ran)
//   → { generationId, skipped: true }                a live / finished generation for this photo
//   → { skipped: true, claimed: true }               another request holds this photo's claim
//   → 400 / 404 / 409 (batch cancelled) / 422 (Gemini refused, { refused: true }) / 500 (swap not
//     configured: { notConfigured: true }; a database read) / 502 — { error, generationId? }; after
//     the claim the item records "submit: <error>".
// The checks, the claim and the writes live in src/lib/bulkSwapServer.ts (submitSwapItem).

export const maxDuration = 300; // = GENERATE_SWAP_MAX_DURATION_S (the claim's lifetime)
/** what the whole request may take before the answer: maxDuration less a margin */
const BUDGET_MS = 285_000;

export async function POST(req: NextRequest) {
  const began = Date.now();
  try {
    const user = await requireUser();
    if (!user) return unauthorized();
    const body = await req.json().catch(() => null);
    const a = await submitSwapItem(createAdminClient(), user.id, body, { budgetMs: BUDGET_MS - (Date.now() - began) });
    return NextResponse.json(a.body, { status: a.status });
  } catch (err) {
    // a CharactersDbError lands here: "run supabase/phase-ab-characters.sql" when the characters
    // tables are missing
    return failed(err);
  }
}
