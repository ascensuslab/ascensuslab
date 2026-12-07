import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { startCleanBatch } from "@/lib/wardrobeCleanBatchServer";

// RD2a (2026-12-07, Adam) · the Library's « Clean outfits (N) »: the account's OUTFIT EXTRACTION template run on each
// picked Raw photo on the server — exactly a Studio Generate per photo — and each result saved to the Library by the server
// itself once ready (src/lib/wardrobeCleanBatchServer.ts; the rules + the contract: src/lib/wardrobeCleanBatch.ts;
// docs/LIBRARY.md "Clean outfits").
//   POST { item_ids: string[] (1–100), model?, template_id?, destination?: { character_id, clean_path? } | null,
//          settings?: { <the engine's setting>: value } (RD2c: each one of the engine's own, else 400), dry_run? }
//        → dry_run: { template: { id, name }, model, unit_usd, total_usd, count, skipped, missing?, settings (the
//          resolution at 2K unless set), resolution: { field, value, options: [{ value, label, title, unit_usd }] } | null }
//          — nothing written
//        → { batch_id, count, skipped: [{ id, reason: "running" | "not_raw" | "not_found" }] } — ONE batch run started
//        · 400 a bad body / no photo left / not a picture engine · 404 no extraction template, a destination that is not
//          the account's · 402 a member's daily cap · 428 a provider key missing · 503 the worker not configured (as the
//          run route answers them — nothing written)
// Session auth (any person of the account); service role, scoped by the account.

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  try {
    const out = await startCleanBatch(createAdminClient(), user, await req.json().catch(() => null));
    return NextResponse.json(out.body, { status: out.status });
  } catch (e) {
    return failed(e);
  }
}
