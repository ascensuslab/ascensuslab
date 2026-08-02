import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { buildGenerationWorkflow, type GenBody } from "@/lib/workflow";
import { persistAndSubmit } from "@/lib/submit-generation";
import { checkHfLora } from "@/lib/hf-lora";
import { validateDetailer } from "@/lib/detailer";

// The studio generate endpoint. The validated workflow-patching logic lives in
// src/lib/workflow.ts and the deduct→insert→submit→refund flow in
// src/lib/submit-generation.ts (both factored out for Phase K bulk — same
// code, same behavior). This route parses the body, exposes ?dryRun=1, and
// assembles the params JSON that History/Reuse read back.

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as GenBody;

    if (body.detailer) {
      const err = validateDetailer(body.detailer);
      if (err) return NextResponse.json({ error: err }, { status: 400 });
    }

    const built = await buildGenerationWorkflow(body);
    if ("error" in built) {
      return NextResponse.json({ error: built.error }, { status: built.status });
    }
    const { workflow, seed, mode, model, backend, customLoraUrl, customLoraUrls, detailerSeed } =
      built;

    // ?dryRun=1 returns the built workflow instead of submitting — used to test
    // the exact graph the app produces against a live ComfyUI without RunPod.
    // No credits are touched and nothing is persisted.
    if (req.nextUrl.searchParams.get("dryRun")) {
      return NextResponse.json({ workflow, seed, model });
    }

    // The product runs ONE engine (Daniel, 2026-07-28): raw + turbo-LoRA on the
    // basic sampler. Turbo, ClownsharK/dual and grid are removed — reject before
    // deduct so stale clients fail cleanly. (dryRun above stays open — it costs
    // nothing and the parity tooling exercises the legacy graphs.)
    if (model !== "raw" || mode === "grid" || backend !== "basic") {
      return NextResponse.json(
        { error: "this generation type has been removed — the studio runs raw + basic only" },
        { status: 400 },
      );
    }

    // ---- auth + credits + persistence (the Phase B wrapper) ----
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "not signed in" }, { status: 401 });
    }

    const admin = createAdminClient();

    // Fail-fast probe on a detailer HF LoRA (private/gated/oversized files
    // die here, before any deduct) — same guard bulk applies to its LoRA.
    if (body.detailer?.loraUrl) {
      const check = await checkHfLora(body.detailer.loraUrl.trim());
      if (!check.ok) {
        return NextResponse.json({ error: `detailer LoRA: ${check.error}` }, { status: 400 });
      }
    }

    const params = {
      negativePrompt: body.negativePrompt?.trim() || undefined,
      seed,
      steps: body.steps,
      cfg: body.cfg,
      denoise: body.denoise,
      sampler: body.sampler,
      scheduler: body.scheduler,
      sampler2: body.sampler2,
      scheduler2: body.scheduler2,
      cfg2: body.cfg2,
      stage1Steps: body.stage1Steps,
      turboLoraStrength: body.turboLoraStrength,
      width: body.width,
      height: body.height,
      loras: body.loras,
      customLoraUrl,
      customLoraStrength: customLoraUrl ? (body.customLoraStrength ?? 1) : undefined,
      // source inputs (Phase I) — what "Reuse" needs to reproduce i2i
      imageUrl: mode === "i2i" ? body.imageUrl : undefined,
      // face detailer (Phase T) — effective values incl. the resolved seed,
      // so Reuse reproduces the exact same face pass
      detailer: body.detailer ? { ...body.detailer, seed: detailerSeed } : undefined,
    };

    const outcome = await persistAndSubmit(admin, user.id, {
      model,
      mode,
      samplerBackend: backend,
      prompt: body.prompt?.trim() ?? "",
      workflow,
      params,
      customLoraUrl: customLoraUrls,
    });
    if (!outcome.ok) {
      return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    }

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
