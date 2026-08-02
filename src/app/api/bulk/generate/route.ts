import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { buildGenerationWorkflow, type GenBody } from "@/lib/workflow";
import { persistAndSubmit } from "@/lib/submit-generation";
import { HF_LORA_RE } from "@/lib/hf-lora";
import { normalizeBulkDenoise } from "@/lib/bulk-defaults";
import { KSAMPLER_SAMPLERS, KSAMPLER_SCHEDULERS } from "@/lib/options";
import { sanitizeDetailer } from "@/lib/detailer";

// Bulk per-image submit (Phase K §1/§5) — one call = one image, the client
// drives the loop AFTER every caption has settled. Everything about the
// workflow is hardcoded to the validated §1 settings; the only variables are
// the source image, its finished prompt, the dims, and the character LoRA.
// The submit itself goes through the exact studio flow (persistAndSubmit):
// deduct → generations row (with batch_id) → RunPod raw + webhook → refund on
// failure via applyTerminalStatus. Calling this for an item whose generation
// is already live or completed is a no-op — re-running a batch never
// double-bills.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// §1 — the calibrated recipe. Since Phase R, steps/cfg/sampler/scheduler/
// turboLoraStrength come from the batch's TEMPLATE snapshot with these values
// as fallbacks (pre-template batches rerun byte-identically). The LoRA chain
// and prompt prefix stay fixed. Denoise is per-run: chosen on /bulk (seeded by
// the template) and snapshotted at create — see src/lib/bulk-defaults.ts.
const BULK = {
  steps: 10,
  cfg: 1.0,
  sampler: "er_sde",
  scheduler: "linear_quadratic",
  turboLoraStrength: 0.85, // node 80: UNET → turbo LoRA is the chain base
  width34: 1288, // 3:4 at 2.2 MP
  height34: 1712,
  targetPixels: 2_200_000, // "preserve source aspect" target
  loras: [
    // Order is critical — appended after the turbo base, before the character:
    // UNET → turbo 0.85 → realism 0.25 → bypass 1.00 → character → KSampler.
    { name: "krea/realism.safetensors", strength: 0.25 },
    { name: "krea/bypass.safetensors", strength: 1.0 },
  ],
  // Style-anchor text removed 2026-08-02 (Daniel) — prompt is trigger + caption.
  promptPrefix: (trigger: string) => `${trigger}, `,
};

// Target MP at the source's aspect, both dims rounded to /8. The target is the
// batch's chosen MP (Phase O); §1's 2.2 MP is the fallback.
function preserveDims(
  w: number,
  h: number,
  targetPixels: number,
): { width: number; height: number } {
  const scale = Math.sqrt(targetPixels / (w * h));
  return {
    width: Math.max(8, Math.round((w * scale) / 8) * 8),
    height: Math.max(8, Math.round((h * scale) / 8) * 8),
  };
}

type BatchParams = {
  templateId?: string; // Phase R provenance
  templateName?: string;
  trigger?: string;
  features?: string;
  hfUrl?: string;
  strength?: number;
  steps?: number; // Phase R: template recipe (absent on pre-template batches)
  cfg?: number;
  sampler?: string;
  scheduler?: string;
  turboLoraStrength?: number;
  aspect?: string;
  width?: number; // Phase O: the run's chosen fixed-size resolution
  height?: number;
  mp?: number; // Phase O: preserve-source megapixel target
  denoise?: number;
  repeats?: number;
  detailer?: Record<string, unknown>; // Phase T2: face pass (validated at batch create)
};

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
      .select("id, batch_id, idx, source_url, width, height, prompt, generation_id")
      .eq("id", itemId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!item) return NextResponse.json({ error: "item not found" }, { status: 404 });

    // Phase ordering, enforced server-side: no caption → no GPU.
    if (!item.prompt?.trim()) {
      return NextResponse.json(
        { error: "item not captioned yet — captions must complete before generating" },
        { status: 400 },
      );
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

    const p = (batch.params ?? {}) as BatchParams;
    const trigger = p.trigger?.trim();
    const hfUrl = p.hfUrl?.trim();
    if (!trigger || !hfUrl || !HF_LORA_RE.test(hfUrl)) {
      return NextResponse.json({ error: "batch has no valid character snapshot" }, { status: 400 });
    }

    // Dims precedence: "Preserve source" (explicit batch choice, with the
    // run's MP target) > the run's chosen resolution > the §1 3:4 default.
    const targetPixels =
      Number.isFinite(p.mp) && p.mp! >= 0.25 && p.mp! <= 16
        ? p.mp! * 1_000_000
        : BULK.targetPixels;
    const dims =
      p.aspect === "source" && item.width && item.height
        ? preserveDims(item.width, item.height, targetPixels)
        : p.width && p.height
          ? { width: p.width, height: p.height }
          : { width: BULK.width34, height: BULK.height34 };

    // Per-run denoise: whatever this batch was created with; anything invalid
    // or absent (pre-feature batches) falls back to the calibrated default.
    const denoise = normalizeBulkDenoise(p.denoise);

    // Phase R recipe: the template snapshot, each field guarded with the §1
    // fallback so pre-template batches (and junk values) rerun identically.
    const steps =
      Number.isInteger(p.steps) && p.steps! >= 1 && p.steps! <= 30 ? p.steps! : BULK.steps;
    const cfg = Number.isFinite(p.cfg) && p.cfg! >= 0 && p.cfg! <= 30 ? p.cfg! : BULK.cfg;
    const sampler =
      p.sampler && KSAMPLER_SAMPLERS.includes(p.sampler) ? p.sampler : BULK.sampler;
    const scheduler =
      p.scheduler && KSAMPLER_SCHEDULERS.includes(p.scheduler) ? p.scheduler : BULK.scheduler;
    const turboLoraStrength =
      Number.isFinite(p.turboLoraStrength) && p.turboLoraStrength! >= 0 && p.turboLoraStrength! <= 1.5
        ? p.turboLoraStrength!
        : BULK.turboLoraStrength;

    // Final positive prompt — `${trigger}, ${grokOutput}` (§2; style-anchor
    // text removed 2026-08-02).
    const prompt = BULK.promptPrefix(trigger) + item.prompt.trim();

    // Phase T2: the snapshot's face-detailer block, re-sanitized defensively
    // (a junk block never kills the run — it just runs without the face pass,
    // §1 behavior preserved). Random detailer seed per image, like the
    // generation seed.
    let detailer;
    if (p.detailer != null) {
      const d = sanitizeDetailer(p.detailer);
      if (!("error" in d)) detailer = { ...d, seed: -1 };
    }

    const genBody: GenBody = {
      mode: "i2i",
      model: "raw",
      samplerBackend: "basic",
      prompt,
      seed: -1,
      steps,
      cfg,
      denoise,
      sampler,
      scheduler,
      turboLoraStrength,
      width: dims.width,
      height: dims.height,
      imageUrl: item.source_url,
      loras: BULK.loras,
      customLoraUrl: hfUrl,
      customLoraStrength: Number(p.strength) || 1,
      detailer,
    };

    const built = await buildGenerationWorkflow(genBody);
    if ("error" in built) {
      return NextResponse.json({ error: built.error }, { status: built.status });
    }

    // Same params shape the studio persists, so History/Reuse work unchanged.
    const params = {
      seed: built.seed,
      steps: genBody.steps,
      cfg: genBody.cfg,
      denoise,
      sampler: genBody.sampler,
      scheduler: genBody.scheduler,
      turboLoraStrength: genBody.turboLoraStrength,
      width: dims.width,
      height: dims.height,
      loras: genBody.loras,
      customLoraUrl: hfUrl,
      customLoraStrength: Number(p.strength) || 1,
      imageUrl: item.source_url,
      bulk: { batchId: batch.id, itemId: item.id, idx: item.idx },
      // Phase T2: effective face pass incl. the resolved per-image seed
      detailer: detailer ? { ...detailer, seed: built.detailerSeed } : undefined,
    };

    let outcome;
    try {
      outcome = await persistAndSubmit(admin, user.id, {
        model: "raw",
        mode: "i2i",
        samplerBackend: genBody.samplerBackend ?? "basic",
        prompt,
        workflow: built.workflow,
        params,
        customLoraUrl: built.customLoraUrls, // generation + (distinct) detailer LoRA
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
      seed: built.seed,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
