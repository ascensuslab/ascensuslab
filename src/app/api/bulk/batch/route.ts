import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { checkHfLora } from "@/lib/hf-lora";
import { getGenerationCost } from "@/lib/credits";
import { normalizeBulkDenoise } from "@/lib/bulk-defaults";
import { KSAMPLER_SAMPLERS, KSAMPLER_SCHEDULERS } from "@/lib/options";
import { sanitizeDetailer, type StoredDetailer } from "@/lib/detailer";

// Bulk batch lifecycle (Phase K §4/§5; Phase R: template-driven).
//
// POST creates the batch AFTER the client has staged every source image to R2
// (phase 1a). This is the fail-fast gate — nothing is spent yet, so it
// re-validates the template's HF LoRA (HEAD) + settings and refuses to start
// unless the balance covers the WHOLE batch. It snapshots the ENTIRE template
// (LoRA, trigger, features, steps/cfg/sampler/scheduler/turbo) into
// bulk_batches.params, and every later per-image call reads only the snapshot —
// so editing or deleting a template can never skew a running batch.
//
// PATCH moves batch status (running → done, or → cancelled). Cancel stops
// further submissions server-side: caption + generate both refuse cancelled
// batches; already-submitted jobs finish via webhook as usual.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_ITEMS = 500; // raised from 120 (Daniel, 2026-07-28)
const MAX_EXPANDED = 3000; // images × repeats — the credit pre-flight is the real gate
const MAX_REPEATS = 6;

type ItemInput = { sourceUrl?: string; width?: number; height?: number };
type CreateBody = {
  templateId?: string;
  name?: string;
  aspect?: string; // "3:4" (fixed size) | "source"
  width?: number; // Phase O: chosen fixed-size resolution (ratio × MP on /bulk)
  height?: number;
  mp?: number; // Phase O: megapixel target for preserve-source runs
  denoise?: number; // per-run §1 override; invalid/absent falls back to the calibrated default
  repeats?: number; // Phase O: each image generated N times (fresh seed each)
  items?: ItemInput[];
  // Phase V (bulk redesign): optional per-batch overrides. Each replaces the
  // template's value in the snapshot; absent = inherit. Validated with the
  // same rules as template settings — downstream (caption/generate) reads only
  // the snapshot, so no other route changes.
  features?: string;
  steps?: number;
  cfg?: number;
  sampler?: string;
  scheduler?: string;
  turboLoraStrength?: number;
  // frames mode: captured-frame url → original video url (provenance for
  // Send-to-Board rows). Cosmetic — sanitized, never fails the batch.
  frameOrigins?: Record<string, string>;
};

// Fixed-size resolution: explicit body dims, else the §1 3:4 default.
function resolveFixedDims(
  body: CreateBody,
): { width: number; height: number } | { error: string } {
  const w = Number(body.width);
  const h = Number(body.height);
  if (body.width != null || body.height != null) {
    if (!Number.isFinite(w) || !Number.isFinite(h) || w < 64 || h < 64 || w > 2560 || h > 2560) {
      return { error: "width/height must both be 64–2560" };
    }
    return { width: Math.round(w / 8) * 8, height: Math.round(h / 8) * 8 };
  }
  return { width: 1288, height: 1712 };
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

    const body = (await req.json()) as CreateBody;
    const aspect = body.aspect === "source" ? "source" : "3:4";
    const denoise = normalizeBulkDenoise(body.denoise);
    const items = Array.isArray(body.items) ? body.items : [];

    if (!body.templateId || !UUID_RE.test(body.templateId)) {
      return NextResponse.json({ error: "templateId required" }, { status: 400 });
    }
    if (items.length === 0) {
      return NextResponse.json({ error: "no images in the batch" }, { status: 400 });
    }
    if (items.length > MAX_ITEMS) {
      return NextResponse.json({ error: `too many images (max ${MAX_ITEMS})` }, { status: 400 });
    }
    const repeatsNum = Number(body.repeats);
    const repeats =
      Number.isInteger(repeatsNum) && repeatsNum >= 1 && repeatsNum <= MAX_REPEATS
        ? repeatsNum
        : 1;
    if (items.length * repeats > MAX_EXPANDED) {
      return NextResponse.json(
        { error: `too many generations (${items.length} images × ${repeats} = ${items.length * repeats}, max ${MAX_EXPANDED})` },
        { status: 400 },
      );
    }
    for (const it of items) {
      const url = it.sourceUrl?.trim() ?? "";
      if (!/^https:\/\//.test(url) || url.length > 600) {
        return NextResponse.json({ error: "every item needs an https sourceUrl" }, { status: 400 });
      }
    }

    const admin = createAdminClient();

    const { data: template, error: tplErr } = await admin
      .from("templates")
      .select(
        "id, name, hf_url, strength, trigger, features, steps, cfg, denoise, sampler, scheduler, turbo_lora_strength, detailer",
      )
      .eq("id", body.templateId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (tplErr && ["42P01", "PGRST205", "42703", "PGRST204"].includes(tplErr.code)) {
      return NextResponse.json(
        {
          error:
            "templates migration not applied — run supabase/phase-r-templates.sql, phase-r2-template-mp.sql and phase-t2-template-detailer.sql",
        },
        { status: 400 },
      );
    }
    if (!template) {
      return NextResponse.json({ error: "template not found" }, { status: 404 });
    }

    // Validate the LoRA again at batch start — fail fast, spend nothing.
    const check = await checkHfLora(template.hf_url);
    if (!check.ok) {
      return NextResponse.json({ error: `template LoRA: ${check.error}` }, { status: 400 });
    }
    // Defensive settings check (hand-edited rows, sampler-list drift): a bad
    // template must die here, not 20 images into the run.
    const tplSteps = Number(template.steps);
    const tplCfg = Number(template.cfg);
    const tplTurbo = Number(template.turbo_lora_strength);
    if (
      !template.trigger?.trim() ||
      !template.features?.trim() ||
      !Number.isInteger(tplSteps) || tplSteps < 1 || tplSteps > 30 ||
      !Number.isFinite(tplCfg) || tplCfg < 0 || tplCfg > 30 ||
      !Number.isFinite(tplTurbo) || tplTurbo < 0 || tplTurbo > 1.5 ||
      !KSAMPLER_SAMPLERS.includes(template.sampler) ||
      !KSAMPLER_SCHEDULERS.includes(template.scheduler)
    ) {
      return NextResponse.json(
        { error: "template has invalid settings — re-save it in the studio" },
        { status: 400 },
      );
    }

    // Phase T2: the template's face-detailer block. Sanitize + validate here
    // so the snapshot only ever carries a runnable block; a bad hand-edited
    // one dies at batch create, not mid-run. Its LoRA gets the same fail-fast
    // HEAD probe as the character LoRA (skip when it's the same URL).
    let detailer: StoredDetailer | null = null;
    if (template.detailer != null) {
      const d = sanitizeDetailer(template.detailer);
      if ("error" in d) {
        return NextResponse.json(
          { error: `template ${d.error} — re-save it in the studio` },
          { status: 400 },
        );
      }
      detailer = d;
      if (d.loraUrl && d.loraUrl !== template.hf_url) {
        const dCheck = await checkHfLora(d.loraUrl);
        if (!dCheck.ok) {
          return NextResponse.json(
            { error: `template detailer LoRA: ${dCheck.error}` },
            { status: 400 },
          );
        }
      }
    }

    // Phase V: fold per-batch overrides into the effective values. Same
    // validation as the template check above — a bad override dies here, not
    // 20 images into the run.
    let effSteps = tplSteps;
    if (body.steps != null) {
      const n = Number(body.steps);
      if (!Number.isInteger(n) || n < 1 || n > 30) {
        return NextResponse.json({ error: "steps override must be an integer 1–30" }, { status: 400 });
      }
      effSteps = n;
    }
    let effCfg = tplCfg;
    if (body.cfg != null) {
      const n = Number(body.cfg);
      if (!Number.isFinite(n) || n < 0 || n > 30) {
        return NextResponse.json({ error: "cfg override must be 0–30" }, { status: 400 });
      }
      effCfg = n;
    }
    let effTurbo = tplTurbo;
    if (body.turboLoraStrength != null) {
      const n = Number(body.turboLoraStrength);
      if (!Number.isFinite(n) || n < 0 || n > 1.5) {
        return NextResponse.json({ error: "turbo LoRA override must be 0–1.5" }, { status: 400 });
      }
      effTurbo = n;
    }
    let effSampler = template.sampler;
    if (body.sampler != null) {
      if (!KSAMPLER_SAMPLERS.includes(body.sampler)) {
        return NextResponse.json({ error: "unknown sampler override" }, { status: 400 });
      }
      effSampler = body.sampler;
    }
    let effScheduler = template.scheduler;
    if (body.scheduler != null) {
      if (!KSAMPLER_SCHEDULERS.includes(body.scheduler)) {
        return NextResponse.json({ error: "unknown scheduler override" }, { status: 400 });
      }
      effScheduler = body.scheduler;
    }
    // Features feed the Grok captioner; an empty/whitespace override inherits.
    let effFeatures = template.features.trim();
    if (typeof body.features === "string" && body.features.trim()) {
      if (body.features.length > 2000) {
        return NextResponse.json({ error: "features override too long (max 2000 chars)" }, { status: 400 });
      }
      effFeatures = body.features.trim();
    }

    const fixed = resolveFixedDims(body);
    if ("error" in fixed) {
      return NextResponse.json({ error: fixed.error }, { status: 400 });
    }
    // Frames provenance map — cosmetic metadata, so bad entries drop silently
    // rather than failing a batch the user is about to pay for.
    const frameOrigins: Record<string, string> = {};
    if (body.frameOrigins && typeof body.frameOrigins === "object" && !Array.isArray(body.frameOrigins)) {
      for (const [k, v] of Object.entries(body.frameOrigins).slice(0, MAX_ITEMS)) {
        if (
          typeof v === "string" &&
          /^https:\/\//.test(k) &&
          k.length <= 600 &&
          /^https:\/\//.test(v) &&
          v.length <= 600
        ) {
          frameOrigins[k] = v;
        }
      }
    }
    // Preserve-source MP target — invalid/absent falls back to the §1 2.2 MP.
    const mpNum = Number(body.mp);
    const mp = Number.isFinite(mpNum) && mpNum >= 0.25 && mpNum <= 16 ? mpNum : 2.2;

    // Pre-flight: the balance must cover the WHOLE batch (§4) — repeats included.
    const cost = (await getGenerationCost(admin)) * items.length * repeats;
    const { data: profile } = await admin
      .from("profiles")
      .select("credits")
      .eq("id", user.id)
      .single();
    const balance = profile?.credits ?? 0;
    if (balance < cost) {
      return NextResponse.json(
        {
          error: `insufficient credits: this batch costs ${cost}, you have ${balance}`,
          cost,
          balance,
        },
        { status: 402 },
      );
    }

    const { data: batch, error: batchErr } = await admin
      .from("bulk_batches")
      .insert({
        user_id: user.id,
        name: body.name?.trim() || null,
        total: items.length * repeats,
        status: "preparing",
        params: {
          templateId: template.id,
          templateName: template.name,
          trigger: template.trigger.trim(),
          features: effFeatures,
          hfUrl: template.hf_url,
          strength: Number(template.strength) || 1,
          steps: effSteps,
          cfg: effCfg,
          sampler: effSampler,
          scheduler: effScheduler,
          turboLoraStrength: effTurbo,
          aspect,
          width: fixed.width,
          height: fixed.height,
          mp,
          denoise, // the slider value (seeded by the template, per-run adjustable)
          repeats,
          ...(detailer ? { detailer } : {}), // Phase T2: face pass per image
          ...(Object.keys(frameOrigins).length ? { frameOrigins } : {}),
        },
      })
      .select("id")
      .single();
    if (batchErr || !batch) {
      throw new Error(`bulk_batches insert: ${batchErr?.message ?? "no row"}`);
    }

    // Phase O repeats: expand each image into N item rows. Repeats of one image
    // share a source_url, so the caption route Grok-captions the first and
    // COPIES onto siblings — one caption per image, N generations, N seeds.
    const expanded = items.flatMap((it) => Array(repeats).fill(it) as ItemInput[]);
    const { error: itemsErr } = await admin.from("bulk_items").insert(
      expanded.map((it, i) => ({
        batch_id: batch.id,
        user_id: user.id,
        idx: i,
        source_url: it.sourceUrl!.trim(),
        width: Number.isFinite(it.width) && it.width! > 0 ? Math.round(it.width!) : null,
        height: Number.isFinite(it.height) && it.height! > 0 ? Math.round(it.height!) : null,
      })),
    );
    if (itemsErr) {
      await admin.from("bulk_batches").delete().eq("id", batch.id);
      throw new Error(`bulk_items insert: ${itemsErr.message}`);
    }

    return NextResponse.json({ batchId: batch.id, total: items.length * repeats, cost, balance });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

const TRANSITIONS: Record<string, string[]> = {
  // done → running: the engine re-opens a settled batch when a retry finds
  // real work (failed captions/gens), so the drawer pill and the second
  // settle stay truthful.
  running: ["preparing", "done"],
  done: ["preparing", "running"],
  cancelled: ["preparing", "running"],
};

export async function PATCH(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

    const { batchId, status } = (await req.json()) as { batchId?: string; status?: string };
    if (!batchId || !UUID_RE.test(batchId)) {
      return NextResponse.json({ error: "bad batchId" }, { status: 400 });
    }
    const from = TRANSITIONS[status ?? ""];
    if (!from) return NextResponse.json({ error: "bad status" }, { status: 400 });

    const admin = createAdminClient();
    await admin
      .from("bulk_batches")
      .update({ status })
      .eq("id", batchId)
      .eq("user_id", user.id)
      .in("status", from);

    const { data: row } = await admin
      .from("bulk_batches")
      .select("id, status")
      .eq("id", batchId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!row) return NextResponse.json({ error: "batch not found" }, { status: 404 });
    return NextResponse.json({ batchId: row.id, status: row.status });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
