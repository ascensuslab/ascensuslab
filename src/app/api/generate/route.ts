import { NextRequest, NextResponse } from "next/server";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { submitJob } from "@/lib/runpod";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { getGenerationCost } from "@/lib/credits";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Ported from the proven bench route (reference/bench-generate-route.ts, 15/15 matrix).
// The workflow-patching logic is validated — do not change its behavior.
// Deltas vs the bench: transport is RunPod (submitJob) instead of local ComfyUI;
// custom LoRAs are downloaded BY the handler (we pass custom_lora_url and reference
// _custom/<file> in the graph); i2i takes imageUrl only (no local upload folder).

type Lora = { name: string; strength: number };
type GridCellSrc = { kind: "file" | "url"; value: string };
type Mode = "t2i" | "i2i" | "grid";
type Backend = "basic" | "clown" | "dual";

type GenBody = {
  mode?: Mode;
  model?: "turbo" | "raw"; // turbo = krea2_turbo_bf16; raw = krea2_raw_bf16 + turbo LoRA
  samplerBackend?: Backend; // KSampler | 1 ClownsharK | 2 chained ClownsharK
  prompt?: string;
  negativePrompt?: string; // encoded by the negative CLIPTextEncode; only bites at cfg > 1
  seed?: number; // -1 (or omitted) = random
  steps?: number; // total steps (distributed across stages for dual)
  cfg?: number;
  denoise?: number;
  sampler?: string; // stage-1 (or single) sampler_name
  scheduler?: string;
  // dual stage-2
  stage1Steps?: number; // steps_to_run for stage 1; stage 2 = remainder (-1)
  sampler2?: string;
  scheduler2?: string;
  cfg2?: number;
  // raw
  turboLoraStrength?: number;
  // dims / source
  width?: number;
  height?: number;
  imageUrl?: string;
  cells?: (GridCellSrc | null)[];
  gridRows?: number;
  gridCols?: number;
  gridMode?: string;
  gridRatio?: string;
  megapixels?: number;
  // grid partial denoise (Phase J): cells to KEEP (row-major, 1-indexed) +
  // how much the unprotected cells change
  preserveCells?: number[];
  gridDenoise?: number;
  loras?: Lora[];
  // custom LoRA from a public HF URL — the handler downloads it into _custom/
  customLoraUrl?: string;
  customLoraStrength?: number;
};

const MAX_LORAS = 10;
const RAW_LORA_NODE = "80"; // always-on turbo LoRA in krea2_raw.json

// Same guard the handler enforces server-side (public HF /resolve/ .safetensors only).
const HF_LORA_RE =
  /^https:\/\/huggingface\.co\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+\/resolve\/[A-Za-z0-9._-]+\/[A-Za-z0-9._/-]+\.safetensors$/;

type NodeMap = {
  prompt: string;
  negative: string; // negative CLIPTextEncode (was ConditioningZeroOut)
  seed: string;
  ksampler: string; // the sampler node we transform (KSampler in the base template)
  decode: string; // node that consumes the sampler's LATENT (VAEDecode)
  base: [string, number];
  latent?: string; // t2i EmptyLatentImage
  resize?: string; // i2i
  image?: string;
  urlImage?: string;
  gridNode?: string; // grid GridStitchAdvanced
};

const NODES: Record<Mode, NodeMap> = {
  t2i: { prompt: "5", negative: "1", seed: "16", ksampler: "6", decode: "11", base: ["3", 0], latent: "13" },
  i2i: { prompt: "6", negative: "60", seed: "133", ksampler: "2", decode: "3", base: ["70", 0], resize: "271", image: "296", urlImage: "297" },
  grid: { prompt: "6", negative: "60", seed: "133", ksampler: "2", decode: "3", base: ["70", 0], gridNode: "298" },
};

type Conns = {
  model: unknown;
  positive: unknown;
  negative: unknown;
  latent: unknown;
  seed: unknown;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function clownNode(latent: unknown, seed: unknown, o: any) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const inputs: any = {
    eta: 0.5,
    sampler_name: o.sampler,
    scheduler: o.scheduler,
    steps: o.steps,
    steps_to_run: o.stepsToRun,
    denoise: o.denoise,
    cfg: o.cfg,
    seed,
    sampler_mode: o.mode,
    bongmath: true,
    latent_image: latent,
  };
  if (o.model !== undefined) {
    inputs.model = o.model;
    inputs.positive = o.positive;
    inputs.negative = o.negative;
  }
  return { inputs, class_type: "ClownsharKSampler_Beta", _meta: { title: o.title } };
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as GenBody;

    let mode: Mode = body.mode === "i2i" ? "i2i" : body.mode === "grid" ? "grid" : "t2i";
    const model = body.model === "raw" ? "raw" : "turbo";
    const backend: Backend =
      body.samplerBackend === "clown" ? "clown" : body.samplerBackend === "dual" ? "dual" : "basic";

    if (model === "raw" && mode === "grid") mode = "t2i"; // raw: t2i + i2i, not grid

    if (mode === "i2i" && !body.imageUrl) {
      return NextResponse.json({ error: "i2i needs imageUrl (a public image URL)" }, { status: 400 });
    }
    if (mode === "grid" && !body.cells?.some(Boolean)) {
      return NextResponse.json({ error: "no grid cells provided" }, { status: 400 });
    }

    // Grid partial denoise (Phase J): the masked template is used ONLY when
    // the user locked ≥1 cell — the default grid path stays byte-identical.
    const preserveCells = [
      ...new Set(
        (body.preserveCells ?? []).filter((k) => Number.isInteger(k) && k >= 1),
      ),
    ];
    const preserving = mode === "grid" && preserveCells.length > 0;

    const nm = NODES[mode];
    const file =
      model === "raw"
        ? mode === "i2i"
          ? "krea2_raw_i2i.json"
          : "krea2_raw.json"
        : {
            t2i: "krea2_default.json",
            i2i: "krea2_i2i.json",
            grid: preserving ? "krea2_grid_masked.json" : "krea2_grid.json",
          }[mode];
    const workflow = JSON.parse(await readFile(path.join(process.cwd(), "workflows", file), "utf8"));

    const seed =
      body.seed != null && body.seed >= 0
        ? Math.floor(body.seed)
        : Math.floor(Math.random() * 4_294_967_295);

    if (body.prompt?.trim()) workflow[nm.prompt].inputs.text = body.prompt.trim();
    if (body.negativePrompt?.trim()) workflow[nm.negative].inputs.text = body.negativePrompt.trim();
    workflow[nm.seed].inputs.seed = seed;

    if (model === "raw" && body.turboLoraStrength != null) {
      workflow[RAW_LORA_NODE].inputs.strength_model = body.turboLoraStrength;
    }

    // Per-mode dims / source (before the sampler transform — same latent connections).
    if (mode === "grid") {
      const gsa = workflow[nm.gridNode!].inputs;
      if (preserving) {
        // The masked template ships with an editor-leftover LoadImage (296)
        // wired as image_1 — normalize it away so cell injection below works
        // exactly like the plain template (absent inputs for empty cells).
        delete workflow["296"];
        delete gsa.image_1;
      }
      if (body.gridRows != null) gsa.rows = body.gridRows;
      if (body.gridCols != null) gsa.cols = body.gridCols;
      if (body.gridMode) gsa.mode = body.gridMode;
      if (body.gridRatio) gsa.ratio = body.gridRatio;
      if (body.megapixels != null) gsa.megapixels = body.megapixels;
      (body.cells ?? []).forEach((cell, i) => {
        if (!cell) return;
        if (cell.kind !== "url") return; // no local upload folder on serverless
        const id = String(400 + i);
        workflow[id] = {
          inputs: { url: cell.value, timeout: 60 },
          class_type: "LoadImageFromURL_DB",
          _meta: { title: `cell ${i + 1} (url)` },
        };
        gsa[`image_${i + 1}`] = [id, 0];
      });
      if (preserving) {
        // Node semantics: mask_cells lists the cells to DENOISE — the
        // complement of the locked ones. All-locked would invert to "" which
        // the node treats as denoise-everything; reject it upstream.
        const total = (gsa.rows ?? 2) * (gsa.cols ?? 2);
        const keep = new Set(preserveCells);
        const denoiseCells = Array.from({ length: total }, (_, i) => i + 1).filter(
          (k) => !keep.has(k),
        );
        if (denoiseCells.length === 0) {
          return NextResponse.json(
            { error: "all cells are locked — unlock at least one to generate" },
            { status: 400 },
          );
        }
        gsa.mask_cells = denoiseCells.join(",");
        // Unprotected cells transform by the slider amount. Routed through
        // body.denoise so the sampler transform below applies it uniformly
        // across basic/clown/dual (they all read body.denoise).
        body.denoise = body.gridDenoise ?? body.denoise ?? 0.85;
      } else {
        // The :mask AutoGrid build registers mask_cells as REQUIRED (the node
        // doc promised an optional default ""). Empty string is the node's
        // documented no-op — "denoise everything" — and the plain template
        // never wires the mask output, so this is behaviorally inert.
        gsa.mask_cells = "";
      }
    } else if (mode === "i2i") {
      const r = workflow[nm.resize!].inputs;
      if (body.width != null) r["resize_type.width"] = body.width;
      if (body.height != null) r["resize_type.height"] = body.height;
      delete workflow[nm.image!];
      workflow[nm.urlImage!] = {
        inputs: { url: body.imageUrl, timeout: 60 },
        class_type: "LoadImageFromURL_DB",
        _meta: { title: "Load Image From URL" },
      };
      r.input = [nm.urlImage!, 0];
    } else {
      if (body.width != null) workflow[nm.latent!].inputs.width = body.width;
      if (body.height != null) workflow[nm.latent!].inputs.height = body.height;
    }

    // --- build the sampler (basic KSampler | 1 ClownsharK | 2 chained ClownsharK) ---
    const ks = workflow[nm.ksampler].inputs;
    const conns: Conns = {
      model: ks.model,
      positive: ks.positive,
      negative: ks.negative,
      latent: ks.latent_image,
      seed: ks.seed,
    };
    const total = body.steps ?? 12;
    const denoise = body.denoise ?? 1;
    const cfg = body.cfg ?? 1;

    if (backend === "basic") {
      if (body.steps != null) ks.steps = body.steps;
      if (body.cfg != null) ks.cfg = body.cfg;
      if (body.denoise != null) ks.denoise = body.denoise;
      if (body.sampler) ks.sampler_name = body.sampler;
      if (body.scheduler) ks.scheduler = body.scheduler;
    } else if (backend === "clown") {
      workflow[nm.ksampler] = clownNode(conns.latent, conns.seed, {
        sampler: body.sampler ?? "exponential/res_2s",
        scheduler: body.scheduler ?? "beta57",
        steps: total,
        stepsToRun: -1,
        denoise,
        cfg,
        mode: "standard",
        model: conns.model,
        positive: conns.positive,
        negative: conns.negative,
        title: "ClownsharKSampler",
      });
    } else {
      // dual — total steps distributed: stage 1 runs `split`, stage 2 the remainder (-1)
      const split = Math.max(1, Math.min(total - 1, body.stage1Steps ?? Math.round(total / 2)));
      workflow[nm.ksampler] = clownNode(conns.latent, conns.seed, {
        sampler: body.sampler ?? "exponential/res_2s",
        scheduler: body.scheduler ?? "beta57",
        steps: total,
        stepsToRun: split,
        denoise,
        cfg,
        mode: "standard",
        model: conns.model,
        positive: conns.positive,
        negative: conns.negative,
        title: "ClownsharK stage 1",
      });
      const s2 = `${nm.ksampler}90`;
      workflow[s2] = clownNode([nm.ksampler, 0], conns.seed, {
        sampler: body.sampler2 ?? "exponential/res_3s",
        scheduler: body.scheduler2 ?? "beta57",
        steps: total,
        stepsToRun: -1,
        denoise: 1,
        cfg: body.cfg2 ?? cfg,
        mode: "resample",
        title: "ClownsharK stage 2 (resample)",
      });
      workflow[nm.decode].inputs.samples = [s2, 0];
    }

    // LoRA chain: base → user loras → stage-1 sampler. For raw, base is the turbo LoRA.
    const base: [string, number] = model === "raw" ? [RAW_LORA_NODE, 0] : nm.base;
    const allLoras: Lora[] = [...(body.loras ?? [])];
    let customLoraUrl: string | undefined;
    if (body.customLoraUrl?.trim()) {
      customLoraUrl = body.customLoraUrl.trim();
      if (!HF_LORA_RE.test(customLoraUrl)) {
        return NextResponse.json(
          { error: "custom LoRA must be a public huggingface.co /resolve/ .safetensors URL" },
          { status: 400 },
        );
      }
      const fname = customLoraUrl.slice(customLoraUrl.lastIndexOf("/") + 1);
      allLoras.push({ name: `_custom/${fname}`, strength: body.customLoraStrength ?? 1 });
    }
    const loras = allLoras.filter((l) => l?.name).slice(0, MAX_LORAS);
    let prevModel: [string, number] = base;
    loras.forEach((lora, i) => {
      const id = String(100 + i);
      workflow[id] = {
        inputs: {
          lora_name: lora.name,
          strength_model: Number.isFinite(lora.strength) ? lora.strength : 1,
          model: prevModel,
        },
        class_type: "LoraLoaderModelOnly",
        _meta: { title: `LoRA ${i + 1}` },
      };
      prevModel = [id, 0];
    });
    workflow[nm.ksampler].inputs.model = prevModel;

    // ?dryRun=1 returns the built workflow instead of submitting — used to test
    // the exact graph the app produces against a live ComfyUI without RunPod.
    // No credits are touched and nothing is persisted.
    if (req.nextUrl.searchParams.get("dryRun")) {
      return NextResponse.json({ workflow, seed, model });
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
    const cost = await getGenerationCost(admin);
    const { data: ok, error: deductErr } = await admin.rpc("deduct_credits", {
      p_user: user.id,
      p_amount: cost,
    });
    if (deductErr) throw new Error(`credits: ${deductErr.message}`);
    if (!ok) {
      return NextResponse.json({ error: "out of credits" }, { status: 402 });
    }

    const refund = () =>
      admin
        .rpc("refund_credits", { p_user: user.id, p_amount: cost })
        .then(({ error: e }) => {
          if (e) console.error("refund failed:", e.message);
        });

    const params = {
      // what was actually deducted — a later refund returns exactly this even
      // if the tunable cost changes while the job is in flight
      creditCost: cost,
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
      // source inputs (Phase I) — what "Reuse" needs to reproduce i2i/grid
      imageUrl: mode === "i2i" ? body.imageUrl : undefined,
      grid:
        mode === "grid"
          ? {
              rows: body.gridRows,
              cols: body.gridCols,
              mode: body.gridMode,
              ratio: body.gridRatio,
              megapixels: body.megapixels,
              cells: body.cells,
              preserveCells: preserving ? preserveCells : undefined,
              denoise: body.gridDenoise,
            }
          : undefined,
    };

    const { data: row, error: insertErr } = await admin
      .from("generations")
      .insert({
        user_id: user.id,
        status: "pending",
        endpoint: model,
        model,
        mode,
        sampler_backend: backend,
        prompt: body.prompt?.trim() ?? "",
        params,
      })
      .select("id")
      .single();
    if (insertErr || !row) {
      await refund();
      throw new Error(`generations insert: ${insertErr?.message ?? "no row"}`);
    }

    // Per-user R2 path. Both ids are server-issued UUIDs; the guard enforces the
    // no-path-traversal rule even if that ever changes.
    if (!UUID_RE.test(user.id) || !UUID_RE.test(row.id)) {
      await refund();
      throw new Error("unexpected non-UUID id");
    }
    const r2_prefix = `generations/${user.id}/${row.id}`;

    // Webhook push (Phase E): only when RunPod can actually reach us — both
    // the shared token and a public APP_URL must exist. Local dev has
    // neither reachable, so reconcile/polling covers it there.
    const webhookToken = process.env.RUNPOD_WEBHOOK_TOKEN;
    const appUrl = process.env.APP_URL?.replace(/\/$/, "");
    const webhook =
      webhookToken && appUrl
        ? `${appUrl}/api/webhooks/runpod?token=${encodeURIComponent(webhookToken)}&gen=${row.id}`
        : undefined;

    let jobRef: string;
    try {
      jobRef = await submitJob(
        model,
        {
          workflow,
          r2_prefix,
          ...(customLoraUrl ? { custom_lora_url: customLoraUrl } : {}),
        },
        { webhook },
      );
    } catch (e) {
      await refund();
      await admin
        .from("generations")
        .update({
          status: "failed",
          error: e instanceof Error ? e.message : String(e),
          completed_at: new Date().toISOString(),
        })
        .eq("id", row.id);
      throw e;
    }

    await admin
      .from("generations")
      .update({ provider_job_id: jobRef, status: "processing", r2_prefix })
      .eq("id", row.id);

    return NextResponse.json({ generationId: row.id, jobRef, seed });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
