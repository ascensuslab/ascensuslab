import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { startCleanBatch } from "@/lib/wardrobeCleanBatchServer";

// RD2a (2026-12-07, Adam) · the Library's « Clean outfits (N) »: the account's OUTFIT EXTRACTION template run on each
// picked Raw photo on the server — exactly a Studio Generate per photo — and each result saved to the Library by the server
// itself once ready (src/lib/wardrobeCleanBatchServer.ts; the rules + the contract: src/lib/wardrobeCleanBatch.ts;
// docs/LIBRARY.md "Clean outfits").
//   POST { item_ids: string[] (1–100), model?, template_id?, destination?: { character_id, clean_path? } | null,
//          settings?, dry_run? } — OC1 (2026-12-07): model / template_id / settings accepted and ignored (each photo is
//          one « Clean outfit » run: the reader picks « Outfit · Front » or « Outfit · Front + back » and the bottom;
//          OC2: a micro bottom (micro shorts, micro skirt, mini dress) goes to GPT Image 2.6 first, any other to Seedream
//          5.5 Edit; one try; OC4: one retry on the SAME engine only when the body shows or a garment changed (or no
//          picture) — small flaws (shoes, an invented item, an accessory) are kept; when both tries still show the body
//          or a changed garment, the one with fewer issues is kept for review)
//        → dry_run: { template: { id, name } (Front + back, the start stamp), templates: { front, frontBack }, model
//          (Seedream 5.5 Edit, the start stamp), unit_usd (≈ the reader + one try at the dearer engine + the check),
//          unit_max_usd (the reader + two tries at the dearer engine + two checks: a possible retry), total_usd, count, skipped, missing?,
//          settings: {}, resolution: null } — nothing written
//        → { batch_id, count, skipped: [{ id, reason: "running" | "not_raw" | "not_found" }] } — ONE batch run started
//        · 400 a bad body / no photo left · 404 no extraction template, a destination that is not
//          the account's · 402 a member's daily cap · 428 a provider key missing (Atlas Cloud, or OpenRouter for the readers) · 503 the worker not configured (as the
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
