import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { persistAndSubmit } from "@/lib/submit-generation";
import { getVideoCost } from "@/lib/credits";
import { HF_LORA_RE } from "@/lib/hf-lora";
import {
  SKY_MAX_SECONDS,
  SKY_PRESET_SET,
  buildSkySubmit,
  checkPoseOverride,
  checkVideoPrompt,
} from "@/lib/video-submit";

// Bulk per-PAIR video submit (Phase Z6) — one call = one SKY generation, the
// client engine drives the loop. Output settings come from the ITEM row
// (per-pair width/height/fps/max_seconds — MotionBoard bundles carry their
// own); the batch params supply only the kind gate + the batch-global WAN
// LoRA. Submission goes through the exact studio video flow (persistAndSubmit
// with cost = video cost and batch_id set): deduct → generations row → RunPod
// sky + webhook → refund on failure. Idempotent like /api/bulk/generate —
// re-running a batch never double-bills.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function badUrl(u: unknown): boolean {
  return typeof u !== "string" || !/^https:\/\//.test(u) || u.length > 600;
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
      .select("id, batch_id, idx, source_url, pair_url, width, height, fps, max_seconds, prompt, generation_id")
      .eq("id", itemId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!item) return NextResponse.json({ error: "item not found" }, { status: 404 });

    const { data: batch } = await admin
      .from("bulk_batches")
      .select("id, status, params")
      .eq("id", item.batch_id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!batch) return NextResponse.json({ error: "batch not found" }, { status: 404 });
    const p = (batch.params ?? {}) as {
      kind?: string;
      wanLoraUrl?: string;
      wanLoraStrength?: number;
      poseStrength?: number;
      poseEnd?: number;
    };
    if (p.kind !== "video") {
      return NextResponse.json({ error: "not a video batch" }, { status: 400 });
    }
    if (batch.status === "cancelled") {
      return NextResponse.json({ error: "batch cancelled" }, { status: 409 });
    }

    // Idempotent re-run: an item whose generation is live or done is skipped.
    if (item.generation_id) {
      const { data: gen } = await admin
        .from("generations")
        .select("id, status")
        .eq("id", item.generation_id)
        .maybeSingle();
      if (gen && ["pending", "processing", "completed"].includes(gen.status)) {
        return NextResponse.json({ generationId: gen.id, skipped: gen.status });
      }
      // failed (already refunded) → fall through and resubmit
    }

    // Re-guard the row defensively — a junk row 400s instead of submitting.
    if (badUrl(item.source_url) || badUrl(item.pair_url)) {
      return NextResponse.json({ error: "item is missing a valid video/image URL pair" }, { status: 400 });
    }
    const width = Number(item.width);
    const height = Number(item.height);
    const fps = Number(item.fps);
    const maxSeconds = Number(item.max_seconds);
    if (
      !SKY_PRESET_SET.has(`${width}x${height}`) ||
      (fps !== 20 && fps !== 30) ||
      !Number.isInteger(maxSeconds) || maxSeconds < 1 || maxSeconds > SKY_MAX_SECONDS
    ) {
      return NextResponse.json({ error: "item has invalid video settings" }, { status: 400 });
    }
    const wanLoraUrl = p.wanLoraUrl?.trim() || undefined;
    let wanLoraStrength: number | undefined;
    if (wanLoraUrl) {
      // Re-guard the snapshot like /api/bulk/generate does its hfUrl — a
      // hand-edited row must die here with one 400, not as N cold-started
      // worker failures at real GPU cost.
      if (!HF_LORA_RE.test(wanLoraUrl)) {
        return NextResponse.json({ error: "batch has an invalid WAN LoRA URL" }, { status: 400 });
      }
      wanLoraStrength = Number(p.wanLoraStrength ?? 1);
      if (!Number.isFinite(wanLoraStrength) || wanLoraStrength < 0 || wanLoraStrength > 3) {
        return NextResponse.json({ error: "batch has an invalid WAN LoRA strength" }, { status: 400 });
      }
    }

    // Re-guard the snapshot like the WAN LoRA above — a hand-edited row
    // dies here with one 400, not as worker failures at GPU cost.
    const poseStrengthCheck = checkPoseOverride("poseStrength", p.poseStrength);
    const poseEndCheck = checkPoseOverride("poseEnd", p.poseEnd);
    if (!poseStrengthCheck.ok || !poseEndCheck.ok) {
      return NextResponse.json({ error: "batch has invalid pose overrides" }, { status: 400 });
    }
    // Per-pair prompt rides bulk_items.prompt (the caption column — video
    // batches never caption). Re-guard the snapshot like the pose overrides.
    const promptCheck = checkVideoPrompt(item.prompt);
    if (!promptCheck.ok) {
      return NextResponse.json({ error: "item has an invalid prompt" }, { status: 400 });
    }

    const seed = Math.floor(Math.random() * 0xffffffff);
    const { sky, params, prompt } = buildSkySubmit({
      videoUrl: item.source_url,
      imageUrl: item.pair_url as string,
      width,
      height,
      fps,
      maxSeconds,
      seed,
      wanLoraUrl,
      wanLoraStrength,
      poseStrength: poseStrengthCheck.value,
      poseEnd: poseEndCheck.value,
      prompt: promptCheck.value,
    });

    let outcome;
    try {
      outcome = await persistAndSubmit(admin, user.id, {
        model: "sky",
        mode: "video",
        samplerBackend: "sky",
        prompt,
        sky,
        params: { ...params, bulk: { batchId: batch.id, itemId: item.id, idx: item.idx } },
        cost: await getVideoCost(admin),
        batchId: batch.id,
      });
    } catch (e) {
      // Persist the submit failure on the item so a reopened tab can retry it.
      const message = e instanceof Error ? e.message : String(e);
      await admin.from("bulk_items").update({ error: message }).eq("id", item.id);
      throw e;
    }
    if (!outcome.ok) {
      await admin.from("bulk_items").update({ error: outcome.error }).eq("id", item.id);
      return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    }

    await admin
      .from("bulk_items")
      .update({ generation_id: outcome.generationId, error: null })
      .eq("id", item.id);

    // First submit flips the batch out of "preparing" (idempotent).
    await admin
      .from("bulk_batches")
      .update({ status: "running" })
      .eq("id", batch.id)
      .eq("status", "preparing");

    return NextResponse.json({
      generationId: outcome.generationId,
      jobRef: outcome.jobRef,
      seed,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
