import { NextResponse } from "next/server";
import { openrouterKeySet } from "@/lib/openrouter";

// The Prompt-enhance key probe: is OPENROUTER_API_KEY set on the server? Bulk › Clips reads it
// on mount — the bar's "Prompt enhance isn't set up on the server" line. Only the GET remains:
// the POST (per-image captions for image batches) was removed with the image pipeline on
// 2026-09-26 (archive/image-pipeline/README.md, tag image-pipeline-final). The path is kept so
// the probe did not move.

export async function GET() {
  return NextResponse.json({ keySet: openrouterKeySet() });
}
