import { NextResponse } from "next/server";
import { getCatalog } from "@/lib/describe-catalog";
import { createAdminClient } from "@/lib/supabase/server";
import {
  describeCredits,
  getCreditValueUsd,
  getDescribeMargin,
} from "@/lib/credits";

// Vision catalog with live prices AND the credit price per describe call,
// computed from the same DB-tunable knobs the charge path uses.
export async function GET() {
  const [{ models, source }, creditValueUsd, margin] = await Promise.all([
    getCatalog(),
    getCreditValueUsd(createAdminClient()),
    getDescribeMargin(createAdminClient()),
  ]);
  return NextResponse.json({
    source,
    models: models.map((m) => ({
      ...m,
      credits: describeCredits(m.priceIn, m.priceOut, creditValueUsd, margin),
    })),
  });
}
