import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { grokCaption, grokKeySet } from "@/lib/grok";

// Studio i2i describe — the same character-aware Grok caption bulk uses, but
// stateless and for one image: the studio sends the source image URL + the
// (per-run editable) features, gets back the scene prompt, and prepends its own
// prefix client-side. No DB, no credits — captions are free; the generation
// that follows goes through the normal /api/generate studio flow. Grok only.

export const maxDuration = 120; // grok-4.6 vision can think >1min under load

export async function GET() {
  return NextResponse.json({ keySet: grokKeySet() });
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

    const { imageUrl, features } = (await req.json()) as {
      imageUrl?: string;
      features?: string;
    };
    if (!imageUrl?.trim()) {
      return NextResponse.json({ error: "imageUrl required" }, { status: 400 });
    }
    if (!features?.trim()) {
      return NextResponse.json({ error: "features required" }, { status: 400 });
    }

    const result = await grokCaption(imageUrl.trim(), features);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ prompt: result.caption });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
