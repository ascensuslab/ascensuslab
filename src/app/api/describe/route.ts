import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { grokDescribe } from "@/lib/grok";

// Image → prompt, Grok-only (Phase A of the UX overhaul, 2026-08-02).
// Synchronous: one Grok call, insert a COMPLETED describes row for history,
// return the text. No credits (Grok cost is ours), no webhook, no pending
// state, no reconcile — the WaveSpeed multi-model machinery is gone.

export const maxDuration = 120; // grok-4.6 vision can think >1min under load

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

    const result = await grokDescribe(imageUrl, prompt ?? "");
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
        model: "grok",
        prompt: prompt?.trim() || "",
        result_text: text,
        credits_charged: 0,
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
