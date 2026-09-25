import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireDevMode } from "@/lib/devModeServer";
import { captionForCharacter, openrouterKeySet } from "@/lib/openrouter";

// Studio i2i describe — the same character-aware caption bulk uses, but
// stateless and for one image: the studio sends the source image URL + the
// (per-run editable) features, gets back the scene prompt, and prepends its own
// prefix client-side. No DB, no credits — captions are free; the generation
// that follows goes through the normal /api/generate studio flow.

export const maxDuration = 120; // a vision call can think >1min under load

export async function GET() {
  return NextResponse.json({ keySet: openrouterKeySet() });
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
    const devGate = await requireDevMode(user);
    if (devGate) return devGate;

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

    const result = await captionForCharacter(imageUrl.trim(), features);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ prompt: result.caption });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
