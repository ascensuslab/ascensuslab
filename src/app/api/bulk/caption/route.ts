import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { grokCaption, grokKeySet } from "@/lib/grok";

// Grok captioning (Phase K §2) — happens entirely OUTSIDE ComfyUI, one image
// per call so a 100-image batch can never hit the serverless time limit; the
// client drives the loop 4–8 in flight. The result persists onto the
// bulk_items row as it lands, and a row that already has a prompt returns it
// without calling xAI — exactly one Grok call per source image, retries never
// re-bill. The Grok call + system prompt live in src/lib/grok.ts (shared with
// the studio i2i describe). A failure here costs zero credits and zero GPU:
// nothing is submitted until every caption settled.

export const maxDuration = 60; // Grok vision runs ~5–10s; default fn limit is tighter

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET() {
  // Health probe — lets the bulk page fail fast before spending anything.
  return NextResponse.json({ keySet: grokKeySet() });
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

    const { itemId } = (await req.json()) as { itemId?: string };
    if (!itemId || !UUID_RE.test(itemId)) {
      return NextResponse.json({ error: "bad itemId" }, { status: 400 });
    }

    const admin = createAdminClient();
    const { data: item } = await admin
      .from("bulk_items")
      .select("id, batch_id, source_url, prompt")
      .eq("id", itemId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!item) return NextResponse.json({ error: "item not found" }, { status: 404 });

    // Cached — this image was already captioned; never call Grok twice for it.
    if (item.prompt?.trim()) {
      return NextResponse.json({ prompt: item.prompt, cached: true });
    }

    // Phase O repeats: sibling rows share a source_url (one image → N item
    // rows). If any sibling already got its Grok caption, copy it — one
    // caption per IMAGE stays true no matter how many repeats.
    const { data: sibling } = await admin
      .from("bulk_items")
      .select("prompt")
      .eq("batch_id", item.batch_id)
      .eq("source_url", item.source_url)
      .not("prompt", "is", null)
      .neq("id", item.id)
      .limit(1)
      .maybeSingle();
    if (sibling?.prompt?.trim()) {
      await admin
        .from("bulk_items")
        .update({ prompt: sibling.prompt, status: "captioned", error: null })
        .eq("id", item.id);
      return NextResponse.json({ prompt: sibling.prompt, cached: true });
    }

    const { data: batch } = await admin
      .from("bulk_batches")
      .select("id, status, params")
      .eq("id", item.batch_id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!batch) return NextResponse.json({ error: "batch not found" }, { status: 404 });
    if (batch.status === "cancelled") {
      return NextResponse.json({ error: "batch cancelled" }, { status: 409 });
    }
    const features = (batch.params as { features?: string } | null)?.features?.trim();
    if (!features) {
      return NextResponse.json({ error: "batch has no character features" }, { status: 400 });
    }

    const result = await grokCaption(item.source_url, features);
    if (!result.ok) {
      // Persist the failure on the item so the batch page can mark + retry it.
      await admin
        .from("bulk_items")
        .update({ status: "failed", error: result.error })
        .eq("id", item.id);
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    await admin
      .from("bulk_items")
      .update({ prompt: result.caption, status: "captioned", error: null })
      .eq("id", item.id);

    return NextResponse.json({ prompt: result.caption });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
