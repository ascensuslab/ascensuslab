import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { describeImage } from "@/lib/openrouter";

// Image → prompt (Phase A of the UX overhaul, 2026-08-02; Gemini via
// OpenRouter since 2026-09-24). Synchronous: one vision call, insert a
// COMPLETED describes row for history (with the model slug and the real
// per-call cost in `usage`), return the text. No credits (the LLM cost is
// ours), no webhook, no pending state, no reconcile.

export const maxDuration = 120; // a vision call can think >1min under load

export async function POST(req: NextRequest) {
  try {
    const { imageUrl, prompt } = (await req.json()) as {
      imageUrl?: string;
      prompt?: string;
    };
    if (!imageUrl || !/^https:\/\//.test(imageUrl)) {
      return NextResponse.json({ error: "imageUrl (https) required" }, { status: 400 });
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "not signed in" }, { status: 401 });
    }

    const result = await describeImage(imageUrl, prompt ?? "");
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    const text = result.caption;

    const admin = createAdminClient();
    const { data: row } = await admin
      .from("describes")
      .insert({
        user_id: user.id,
        status: "completed",
        image_url: imageUrl,
        model: result.model,
        prompt: prompt?.trim() || "",
        result_text: text,
        credits_charged: 0,
        usage: { usd: result.usd },
      })
      .select("id, created_at")
      .single();

    return NextResponse.json({
      describeId: row?.id ?? null,
      text,
      creditsCharged: 0,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
