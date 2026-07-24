import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";

// Grok captioning (Phase K §2) — happens entirely OUTSIDE ComfyUI, one image
// per call so a 100-image batch can never hit the serverless time limit; the
// client drives the loop 4–8 in flight. The result persists onto the
// bulk_items row as it lands, and a row that already has a prompt returns it
// without calling xAI — exactly one Grok call per source image, retries never
// re-bill. The key (GROK_API) is server-only. A failure here costs zero
// credits and zero GPU: nothing is submitted until every caption settled.

export const maxDuration = 60; // Grok vision runs ~5–10s; default fn limit is tighter

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const XAI_URL = "https://api.x.ai/v1/chat/completions";
const MODEL = "grok-4.3-latest";

// Verbatim from PHASE_K_BULK_GENERATION.md §2 — [INPUT CHARACTER FEATURES]
// is substituted with the batch's `features` snapshot.
const SYSTEM_PROMPT = `You are a prompt generator for image-to-image generation using a trained character LoRA. Given a reference image, your job is to write a text-to-image prompt that recreates the SCENE — pose, setting, lighting, clothing, composition, camera style — while describing the subject only with a fixed set of core traits, since the character LoRA supplies the actual likeness.

Core Principles

Scene Is the Priority
Describe in detail: body pose and position, camera angle/distance and framing, environment/background, lighting, clothing (or lack of it), any props or objects, composition, and overall mood/style. This is where your effort goes — be precise and vivid.

Minimal Fixed Subject Description
For the subject, use ONLY this fixed description — do not expand on it or add anything else about her appearance:
[INPUT CHARACTER FEATURES], That's it. No further physical detail is needed — the LoRA handles everything else about how she looks.

Ignore the Actual Subject's Features
Do not describe or reference anything specific to the person in the reference image: her face, tattoos, piercings, scars, hairstyle, hair color/length/texture, ethnicity, age, or any other distinguishing feature. None of this should appear in your output — it would only fight against the LoRA.

Output Format
Output a single continuous prompt: a short block of comma-separated tags (pose, setting, lighting, clothing, camera/style, mood) followed by one flowing natural-language sentence describing the full scene, with the fixed subject description worked in naturally. No labels, no headers — just the prompt, ready to paste into generation.`;

export async function GET() {
  // Health probe — lets the bulk page fail fast before spending anything.
  return NextResponse.json({ keySet: Boolean(process.env.GROK_API) });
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

    const key = process.env.GROK_API;
    if (!key) return NextResponse.json({ error: "GROK_API not set" }, { status: 500 });

    const fail = async (message: string, status: number) => {
      await admin
        .from("bulk_items")
        .update({ status: "failed", error: message })
        .eq("id", item.id);
      return NextResponse.json({ error: message }, { status });
    };

    let res: Response;
    try {
      res = await fetch(XAI_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(55_000),
        body: JSON.stringify({
          model: MODEL,
          max_tokens: 4096,
          temperature: 0.7,
          messages: [
            {
              role: "system",
              content: SYSTEM_PROMPT.replace("[INPUT CHARACTER FEATURES]", features),
            },
            {
              role: "user",
              content: [
                {
                  type: "image_url",
                  // The source is already public on R2 — pass the URL, no base64.
                  image_url: { url: item.source_url, detail: "high" },
                },
              ],
            },
          ],
        }),
      });
    } catch (e) {
      return fail(`xAI unreachable: ${e instanceof Error ? e.message : String(e)}`, 502);
    }
    if (!res.ok) {
      const detail = await res.text();
      return fail(`xAI ${res.status}: ${detail.slice(0, 300)}`, 502);
    }
    const data = await res.json();
    const caption: string | undefined = data?.choices?.[0]?.message?.content?.trim();
    if (!caption) return fail("empty caption from xAI", 502);

    await admin
      .from("bulk_items")
      .update({ prompt: caption, status: "captioned", error: null })
      .eq("id", item.id);

    return NextResponse.json({ prompt: caption });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
