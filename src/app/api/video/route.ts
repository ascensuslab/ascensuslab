import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { persistAndSubmit } from "@/lib/submit-generation";
import { getVideoCost } from "@/lib/credits";
import { checkHfLora } from "@/lib/hf-lora";
import {
  SKY_MAX_SECONDS,
  SKY_PRESET_SET,
  buildSkySubmit,
  checkPoseOverride,
  checkVideoPrompt,
} from "@/lib/video-submit";

// SKY character-transfer video (Phase S). One driving video + one character
// reference image → the sky-api RunPod endpoint regenerates the subject as the
// reference character and returns an mp4 (lands in generations.image_urls via
// the shared webhook/reconcile path — mapRunPodStatus reads output.videos).
//
// Resolutions are a fixed 9:16 ladder — the graph was tuned at 920×1800-class
// sizes and the endpoint validates 64–4096, but the product exposes exactly
// three /32-divisible presets. Runtime is minutes-to-an-hour (segments of ~81
// frames, ~6–9 min each on the 5090 at the high preset, ~2.4× faster at 704p).

// Preset whitelist + payload construction live in src/lib/video-submit.ts,
// shared with /api/bulk/generate-video so studio and bulk can never drift.

type Body = {
  videoUrl?: string; // driving video (its audio carries into the output)
  imageUrl?: string; // character reference — exactly one image
  width?: number;
  height?: number;
  maxSeconds?: number;
  seed?: number;
  fps?: number; // 20 or 30 — output is always fps×2 after interpolation
  // Phase X: character WAN LoRA — worker downloads it (public HF only) and
  // injects a LoraLoaderModelOnly after the motion LoRA in the sky graph.
  wanLoraUrl?: string;
  wanLoraStrength?: number;
  // Advanced source-identity controls (raw_overrides on the SCAIL samplers);
  // absent/1 = the tuned graph, byte-identical payload to before.
  poseStrength?: number;
  poseEnd?: number;
  // Optional generation prompt (node 283); absent/blank = the graph's empty default.
  prompt?: string;
};

function badUrl(u: unknown): boolean {
  return typeof u !== "string" || !/^https:\/\//.test(u) || u.length > 600;
}

export async function GET() {
  // The video tab reads the tunable cost from here.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  const cost = await getVideoCost(createAdminClient());
  return NextResponse.json({ cost });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Body;

    if (badUrl(body.videoUrl)) {
      return NextResponse.json({ error: "videoUrl must be an https URL" }, { status: 400 });
    }
    if (badUrl(body.imageUrl)) {
      return NextResponse.json({ error: "imageUrl must be an https URL" }, { status: 400 });
    }
    const width = Number(body.width);
    const height = Number(body.height);
    if (!SKY_PRESET_SET.has(`${width}x${height}`)) {
      return NextResponse.json(
        { error: "resolution must be one of 576×1024, 704×1280, 864×1536, 960×1696" },
        { status: 400 },
      );
    }
    const maxSeconds = Number(body.maxSeconds ?? 7);
    if (!Number.isInteger(maxSeconds) || maxSeconds < 1 || maxSeconds > SKY_MAX_SECONDS) {
      return NextResponse.json(
        { error: `maxSeconds must be an integer between 1 and ${SKY_MAX_SECONDS}` },
        { status: 400 },
      );
    }
    // Generation fps — the worker samples the driving video at this rate and
    // VFI always doubles it for output. 20→40 is the original workflow's
    // tuning (~33% less diffusion work than 30→60).
    const fps = Number(body.fps ?? 30);
    if (fps !== 20 && fps !== 30) {
      return NextResponse.json({ error: "fps must be 20 or 30" }, { status: 400 });
    }
    const rawSeed = Number(body.seed);
    const seed =
      Number.isFinite(rawSeed) && rawSeed >= 0
        ? Math.floor(rawSeed)
        : Math.floor(Math.random() * 0xffffffff);

    const poseStrengthCheck = checkPoseOverride("poseStrength", body.poseStrength);
    if (!poseStrengthCheck.ok) {
      return NextResponse.json({ error: poseStrengthCheck.error }, { status: 400 });
    }
    const poseEndCheck = checkPoseOverride("poseEnd", body.poseEnd);
    if (!poseEndCheck.ok) {
      return NextResponse.json({ error: poseEndCheck.error }, { status: 400 });
    }
    const promptCheck = checkVideoPrompt(body.prompt);
    if (!promptCheck.ok) {
      return NextResponse.json({ error: promptCheck.error }, { status: 400 });
    }

    const wanLoraUrl = body.wanLoraUrl?.trim() || undefined;
    let wanLoraStrength: number | undefined;
    if (wanLoraUrl) {
      wanLoraStrength = Number(body.wanLoraStrength ?? 1);
      if (!Number.isFinite(wanLoraStrength) || wanLoraStrength < 0 || wanLoraStrength > 3) {
        return NextResponse.json(
          { error: "wanLoraStrength must be between 0 and 3" },
          { status: 400 },
        );
      }
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

    // Fail fast, spend nothing: the WAN LoRA must be fetchable (public HF,
    // ≤2GB) before any credit moves — same rule as bulk.
    if (wanLoraUrl) {
      const check = await checkHfLora(wanLoraUrl);
      if (!check.ok) {
        return NextResponse.json({ error: `WAN LoRA: ${check.error}` }, { status: 400 });
      }
    }

    const admin = createAdminClient();
    const cost = await getVideoCost(admin);

    const { sky, params, prompt } = buildSkySubmit({
      videoUrl: body.videoUrl as string,
      imageUrl: body.imageUrl as string,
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

    const outcome = await persistAndSubmit(admin, user.id, {
      model: "sky",
      mode: "video",
      samplerBackend: "sky",
      prompt,
      sky,
      params,
      cost,
    });
    if (!outcome.ok) {
      return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    }
    return NextResponse.json({
      generationId: outcome.generationId,
      jobRef: outcome.jobRef,
      seed,
      cost,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
