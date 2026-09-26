import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { submitPrompt } from "@/lib/comfyui";
import { fetchCustomLora } from "@/lib/customLora";

// Stable client_id for the life of the server process.
const CLIENT_ID = randomUUID();

type Lora = { name: string; strength: number };
type GridCellSrc = { kind: "file" | "url"; value: string };
type Mode = "t2i" | "i2i" | "grid";
type Backend = "basic" | "clown" | "dual";

type GenBody = {
  mode?: Mode;
  model?: "turbo" | "raw"; // turbo = krea2_turbo_bf16; raw = krea2_raw_bf16 + turbo LoRA
  samplerBackend?: Backend; // KSampler | 1 ClownsharK | 2 chained ClownsharK
  prompt?: string;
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
  image?: string;
  imageUrl?: string;
  cells?: (GridCellSrc | null)[];
  gridRows?: number;
  gridCols?: number;
  gridMode?: string;
  gridRatio?: string;
  megapixels?: number;
  loras?: Lora[];
  // custom LoRA from a public HF URL — downloaded onto the box, stacked with `loras`
  customLoraUrl?: string;
  customLoraStrength?: number;
};

const MAX_LORAS = 10;
const RAW_LORA_NODE = "80"; // always-on turbo LoRA in krea2_raw.json

type NodeMap = {
  prompt: string;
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
  t2i: { prompt: "5", seed: "16", ksampler: "6", decode: "11", base: ["3", 0], latent: "13" },
  i2i: { prompt: "6", seed: "133", ksampler: "2", decode: "3", base: ["70", 0], resize: "271", image: "296", urlImage: "297" },
  grid: { prompt: "6", seed: "133", ksampler: "2", decode: "3", base: ["70", 0], gridNode: "298" },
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

    if (mode === "i2i" && !body.image && !body.imageUrl) {
      return NextResponse.json({ error: "no image provided" }, { status: 400 });
    }
    if (mode === "grid" && !body.cells?.some(Boolean)) {
      return NextResponse.json({ error: "no grid cells provided" }, { status: 400 });
    }

    const nm = NODES[mode];
    const file =
      model === "raw"
        ? mode === "i2i"
          ? "krea2_raw_i2i.json"
          : "krea2_raw.json"
        : { t2i: "krea2_default.json", i2i: "krea2_i2i.json", grid: "krea2_grid.json" }[mode];
    const workflow = JSON.parse(await readFile(path.join(process.cwd(), "workflows", file), "utf8"));

    const seed =
      body.seed != null && body.seed >= 0
        ? Math.floor(body.seed)
        : Math.floor(Math.random() * 4_294_967_295);

    if (body.prompt?.trim()) workflow[nm.prompt].inputs.text = body.prompt.trim();
    workflow[nm.seed].inputs.seed = seed;

    if (model === "raw" && body.turboLoraStrength != null) {
      workflow[RAW_LORA_NODE].inputs.strength_model = body.turboLoraStrength;
    }

    // Per-mode dims / source (before the sampler transform — same latent connections).
    if (mode === "grid") {
      const gsa = workflow[nm.gridNode!].inputs;
      if (body.gridRows != null) gsa.rows = body.gridRows;
      if (body.gridCols != null) gsa.cols = body.gridCols;
      if (body.gridMode) gsa.mode = body.gridMode;
      if (body.gridRatio) gsa.ratio = body.gridRatio;
      if (body.megapixels != null) gsa.megapixels = body.megapixels;
      (body.cells ?? []).forEach((cell, i) => {
        if (!cell) return;
        const id = String(400 + i);
        workflow[id] =
          cell.kind === "url"
            ? { inputs: { url: cell.value, timeout: 60 }, class_type: "LoadImageFromURL_DB", _meta: { title: `cell ${i + 1} (url)` } }
            : { inputs: { image: cell.value }, class_type: "LoadImage", _meta: { title: `cell ${i + 1}` } };
        gsa[`image_${i + 1}`] = [id, 0];
      });
    } else if (mode === "i2i") {
      const r = workflow[nm.resize!].inputs;
      if (body.width != null) r["resize_type.width"] = body.width;
      if (body.height != null) r["resize_type.height"] = body.height;
      if (body.imageUrl) {
        delete workflow[nm.image!];
        workflow[nm.urlImage!] = {
          inputs: { url: body.imageUrl, timeout: 60 },
          class_type: "LoadImageFromURL_DB",
          _meta: { title: "Load Image From URL" },
        };
        r.input = [nm.urlImage!, 0];
      } else {
        workflow[nm.image!].inputs.image = body.image;
        r.input = [nm.image!, 0];
      }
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
    if (body.customLoraUrl?.trim()) {
      try {
        const name = await fetchCustomLora(body.customLoraUrl.trim());
        allLoras.push({ name, strength: body.customLoraStrength ?? 1 });
      } catch (e) {
        return NextResponse.json(
          { error: e instanceof Error ? e.message : "custom LoRA failed" },
          { status: 400 },
        );
      }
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

    const promptId = await submitPrompt(workflow, CLIENT_ID);
    return NextResponse.json({ promptId, seed });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
