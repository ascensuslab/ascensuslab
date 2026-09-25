import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { requireDevMode } from "@/lib/devModeServer";
import { persistAndSubmit } from "@/lib/submit-generation";
import { buildFaceswapParams } from "@/lib/faceswap";
import { HF_LORA_RE, HF_LORA_URL_ERROR, checkHfLora } from "@/lib/hf-lora";
import { LORAS } from "@/lib/options";

// Extra-LoRA stack (Daniel, 2026-07-31). The worker's builder already accepts
// a full `loras` list (any count, HF URLs fetched per entry) — when extras are
// present we send the explicit chain turbo → extras → character instead of the
// single character_lora shorthand. Baked names must match the image.
const TURBO_LORA = "krea2_turbo_lora_rank_64_bf16.safetensors"; // graph default, strength 1.0
const MAX_EXTRA_LORAS = 6;

type ExtraLora = { name?: unknown; strength?: unknown };

function parseExtraLoras(
  raw: unknown,
): { ok: true; extras: { name: string; strength: number }[] } | { ok: false; error: string } {
  if (raw == null) return { ok: true, extras: [] };
  if (!Array.isArray(raw)) return { ok: false, error: "extraLoras must be an array" };
  if (raw.length > MAX_EXTRA_LORAS) {
    return { ok: false, error: `too many extra LoRAs (max ${MAX_EXTRA_LORAS})` };
  }
  const extras: { name: string; strength: number }[] = [];
  for (const [i, item] of (raw as ExtraLora[]).entries()) {
    const name = typeof item?.name === "string" ? item.name.trim() : "";
    if (!name) continue; // empty rows are just skipped
    const baked = (LORAS as readonly string[]).includes(name);
    if (!baked && !HF_LORA_RE.test(name)) {
      return {
        ok: false,
        error: `extraLoras[${i}]: not a baked LoRA name or a valid HF URL (${HF_LORA_URL_ERROR})`,
      };
    }
    const strength = Number(item?.strength);
    if (!Number.isFinite(strength) || Math.abs(strength) > 3) {
      return { ok: false, error: `extraLoras[${i}]: strength must be a number between -3 and 3` };
    }
    extras.push({ name, strength });
  }
  return { ok: true, extras };
}

// Faceswap submit (Phase N). Runs on the SAME raw endpoint as the studio —
// the unified krea image's handler accepts a `faceswap` params object and
// builds the validated graph worker-side (comfyui-test-bench). This route
// validates every override against the generated schema (unknown/blocked
// keys are hard errors), then goes through the exact studio persistence
// flow: deduct → generations row (mode "faceswap") → RunPod + webhook →
// refund on failure. The worker returns `images`, so the existing webhook,
// history, and Realtime paths need no changes at all.

type Body = {
  imageUrl?: string;
  characterLora?: string; // HF .safetensors URL, or "" for an explicit no-character run
  characterLoraStrength?: number;
  triggerWord?: string;
  extraLoras?: { name?: string; strength?: number }[]; // baked names or HF URLs, chained turbo → extras → character
  overrides?: Record<string, unknown>; // dotted editable params (sampler.denoise, mask.expand, prompt, seed, …)
};

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Body;

    const imageUrl = body.imageUrl?.trim() ?? "";
    if (!/^https:\/\//.test(imageUrl) || imageUrl.length > 600) {
      return NextResponse.json({ error: "imageUrl must be an https URL" }, { status: 400 });
    }

    const characterLora = body.characterLora?.trim() ?? "";
    if (characterLora && !HF_LORA_RE.test(characterLora)) {
      return NextResponse.json({ error: HF_LORA_URL_ERROR }, { status: 400 });
    }

    const overrides = body.overrides ?? {};
    const built = buildFaceswapParams(overrides);
    if (!built.ok) {
      return NextResponse.json({ error: built.error }, { status: 400 });
    }

    const parsedExtras = parseExtraLoras(body.extraLoras);
    if (!parsedExtras.ok) {
      return NextResponse.json({ error: parsedExtras.error }, { status: 400 });
    }
    const extras = parsedExtras.extras;

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "not signed in" }, { status: 401 });
    }
    const devGate = await requireDevMode(user);
    if (devGate) return devGate;

    // Fail fast, spend nothing: the LoRA must actually be fetchable (public,
    // ≤2GB) before any credit moves — same rule as bulk batch start.
    if (characterLora) {
      const check = await checkHfLora(characterLora);
      if (!check.ok) {
        return NextResponse.json({ error: `character LoRA: ${check.error}` }, { status: 400 });
      }
    }
    for (const url of new Set(
      extras.map((e) => e.name).filter((n) => n.startsWith("http") && n !== characterLora),
    )) {
      const check = await checkHfLora(url);
      if (!check.ok) {
        return NextResponse.json({ error: `extra LoRA: ${check.error}` }, { status: 400 });
      }
    }

    // Resolve the seed app-side (the worker would pick its own otherwise) so
    // the stored row reproduces the run — same contract as the studio.
    const rawSeed = Number(overrides.seed);
    const seed =
      Number.isFinite(rawSeed) && rawSeed >= 0
        ? Math.floor(rawSeed)
        : Math.floor(Math.random() * 0xffffffff);

    const triggerWord = body.triggerWord?.trim() ?? "";
    const strength = Number(body.characterLoraStrength);
    const promptOverride = typeof overrides.prompt === "string" ? overrides.prompt.trim() : "";

    const faceswap: Record<string, unknown> = {
      ...built.params,
      image: imageUrl,
      ...(triggerWord ? { trigger_word: triggerWord } : {}),
      // ALWAYS sent, even empty — absent would fall back to the graph's baked
      // "lillyof, young, neutral expression" leftover (Daniel, 2026-08-27:
      // no default prompts, ever). Empty + trigger ⇒ the trigger word alone.
      prompt: promptOverride,
      seed,
      ...(extras.length > 0
        ? {
            // Explicit chain replaces the graph's stack: turbo (baked default)
            // → extras → character last, mirroring the §1 ordering.
            loras: [
              { name: TURBO_LORA, strength: 1.0 },
              ...extras,
              ...(characterLora
                ? [{ name: characterLora, strength: Number.isFinite(strength) ? strength : 1 }]
                : []),
            ],
          }
        : {
            character_lora: characterLora, // "" = deliberate no-character run (handler contract)
            ...(Number.isFinite(strength) ? { character_lora_strength: strength } : {}),
          }),
    };

    const rowPrompt = promptOverride || (triggerWord ? `[faceswap] ${triggerWord}` : "[faceswap]");

    const params = {
      seed,
      imageUrl,
      characterLora,
      characterLoraStrength: Number.isFinite(strength) ? strength : undefined,
      triggerWord: triggerWord || undefined,
      ...(extras.length > 0 ? { extraLoras: extras } : {}),
      faceswap: { ...overrides, seed }, // flat overrides — what Reuse restores
    };

    const admin = createAdminClient();
    const outcome = await persistAndSubmit(admin, user.id, {
      model: "raw",
      mode: "faceswap",
      samplerBackend: "basic",
      prompt: rowPrompt,
      faceswap,
      params,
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
