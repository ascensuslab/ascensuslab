import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { buildGenerationWorkflow, type GenBody } from "@/lib/workflow";
import { persistAndSubmit } from "@/lib/submit-generation";
import { requireDevMode } from "@/lib/devModeServer";

// The studio generate endpoint. The validated workflow-patching logic lives in
// src/lib/workflow.ts and the deduct→insert→submit→refund flow in
// src/lib/submit-generation.ts (both factored out for Phase K bulk — same
// code, same behavior). This route parses the body, exposes ?dryRun=1, and
// assembles the params JSON that History/Reuse read back.

export async function POST(req: NextRequest) {
  try {
    // ---- auth + the dev-mode gate (2026-09-25c) — before everything, dryRun included ----
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "not signed in" }, { status: 401 });
    }
    const devGate = await requireDevMode(user);
    if (devGate) return devGate;

    const body = (await req.json()) as GenBody;

    const built = await buildGenerationWorkflow(body);
    if ("error" in built) {
      return NextResponse.json({ error: built.error }, { status: built.status });
    }
    const { workflow, seed, mode, model, backend, customLoraUrl, customLoraUrls } = built;

    // ?dryRun=1 returns the built workflow instead of submitting — used to test
    // the exact graph the app produces against a live ComfyUI without RunPod.
    // No credits are touched and nothing is persisted.
    if (req.nextUrl.searchParams.get("dryRun")) {
      return NextResponse.json({ workflow, seed, model });
    }

    // The product runs ONE engine (Daniel, 2026-07-28): raw + turbo-LoRA on the
    // basic sampler. Turbo, ClownsharK/dual and grid are removed — reject before
    // deduct so stale clients fail cleanly. (dryRun above skips this check — it
    // costs nothing and the parity tooling exercises the legacy graphs; since
    // 2026-09-25c it needs a signed-in dev-mode account like the submit.)
    if (model !== "raw" || mode === "grid" || backend !== "basic") {
      return NextResponse.json(
        { error: "this generation type has been removed — the studio runs raw + basic only" },
        { status: 400 },
      );
    }

    // ---- credits + persistence (the Phase B wrapper) ----
    const admin = createAdminClient();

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
