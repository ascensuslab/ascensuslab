import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { requireDevMode } from "@/lib/devModeServer";
import { captionForCharacter, openrouterKeySet } from "@/lib/openrouter";
import { isWanBatch } from "@/lib/bulkKind";

// Captioning (Phase K §2; Gemini via OpenRouter since 2026-09-24) — happens
// entirely OUTSIDE ComfyUI, one image per call so a 100-image batch can never
// hit the serverless time limit; the client drives the loop, one call per
// SOURCE image. Captioning is source-atomic: success writes the prompt onto
// ALL sibling rows sharing the source_url, failure marks them ALL failed —
// repeats can never split-brain ("1 failed, 2 running"). Every write is scoped
// `.is("prompt", null)`, so a concurrent caller (second tab) can't be
// clobbered: zero rows updated means the other tab won — return its persisted
// prompt instead. The call + system prompt live in src/lib/openrouter.ts
// (shared with the studio i2i describe). A failure here costs zero credits and
// zero GPU: nothing is submitted until every caption settled, and retries
// never re-bill. A model REFUSAL is a failure like any other — it is never
// written as a caption.

export const maxDuration = 120; // a vision call can think >1min under load

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET() {
  // Health probe — lets the bulk page fail fast before spending anything.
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

    // The batch is read up front (its checks below keep their order) so a Wan
    // clips batch is refused before the fast path: its items carry the composed
    // Wan prompt, which must never be copied onto a sibling as a caption.
    const { data: batch } = await admin
      .from("bulk_batches")
      .select("id, status, params")
      .eq("id", item.batch_id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (batch && isWanBatch(batch.params)) {
      return NextResponse.json({ error: "not an image batch" }, { status: 400 });
    }

    // Fast path — this image was already captioned (this row or any sibling
    // sharing the source_url). Fill every still-uncaptioned sibling from it
    // and never call the model twice for one image. This is also the heal for
    // split-brain rows left by the pre-atomic engine: a failed prompt-null
    // sibling picks up its luckier sibling's caption here, for free.
    const existing = item.prompt?.trim()
      ? item.prompt
      : (
          await admin
            .from("bulk_items")
            .select("prompt")
            .eq("batch_id", item.batch_id)
            .eq("source_url", item.source_url)
            .not("prompt", "is", null)
            .limit(1)
            .maybeSingle()
        ).data?.prompt;
    if (existing?.trim()) {
      await admin
        .from("bulk_items")
        .update({ prompt: existing, status: "captioned", error: null })
        .eq("batch_id", item.batch_id)
        .eq("user_id", user.id)
        .eq("source_url", item.source_url)
        .is("prompt", null);
      return NextResponse.json({ prompt: existing, cached: true });
    }

    if (!batch) return NextResponse.json({ error: "batch not found" }, { status: 404 });
    if (batch.status === "cancelled") {
      return NextResponse.json({ error: "batch cancelled" }, { status: 409 });
    }
    // Old video batches (the retired SKY pairs mode) have nothing to caption.
    if ((batch.params as { kind?: string } | null)?.kind === "video") {
      return NextResponse.json({ error: "video batches have nothing to caption" }, { status: 400 });
    }
    const features = (batch.params as { features?: string } | null)?.features?.trim();
    if (!features) {
      return NextResponse.json({ error: "batch has no character features" }, { status: 400 });
    }

    const result = await captionForCharacter(item.source_url, features);
    if (!result.ok) {
      // Atomic failure: every still-uncaptioned sibling of this image fails
      // together — a caption failure is a property of the IMAGE, so repeats
      // must never show "1 failed, 2 running".
      const { data: marked } = await admin
        .from("bulk_items")
        .update({ status: "failed", error: result.error })
        .eq("batch_id", item.batch_id)
        .eq("user_id", user.id)
        .eq("source_url", item.source_url)
        .is("prompt", null)
        .select("id");
      if (!marked?.length) {
        // Zero rows → a concurrent call captioned this source meanwhile;
        // converge on its success instead of reporting our failure.
        const { data: won } = await admin
          .from("bulk_items")
          .select("prompt")
          .eq("batch_id", item.batch_id)
          .eq("source_url", item.source_url)
          .not("prompt", "is", null)
          .limit(1)
          .maybeSingle();
        if (won?.prompt?.trim()) {
          return NextResponse.json({ prompt: won.prompt, cached: true });
        }
      }
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    // Atomic success: one call captions the IMAGE — every prompt-null
    // sibling gets it, including ones previously marked failed.
    const { data: updated } = await admin
      .from("bulk_items")
      .update({ prompt: result.caption, status: "captioned", error: null })
      .eq("batch_id", item.batch_id)
      .eq("user_id", user.id)
      .eq("source_url", item.source_url)
      .is("prompt", null)
      .select("id");
    if (!updated?.length) {
      // A concurrent winner already filled the source — return the persisted
      // prompt so both tabs converge on one caption per image.
      const { data: won } = await admin
        .from("bulk_items")
        .select("prompt")
        .eq("batch_id", item.batch_id)
        .eq("source_url", item.source_url)
        .not("prompt", "is", null)
        .limit(1)
        .maybeSingle();
      if (won?.prompt?.trim()) {
        return NextResponse.json({ prompt: won.prompt, cached: true });
      }
    }

    return NextResponse.json({ prompt: result.caption });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
