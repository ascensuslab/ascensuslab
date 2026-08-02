import { readFile } from "node:fs/promises";
import path from "node:path";
import { HF_LORA_RE, HF_LORA_URL_ERROR } from "@/lib/hf-lora";

// The validated ComfyUI workflow builder — ported from the proven bench route
// (reference/bench-generate-route.ts, 15/15 matrix) and factored out of
// /api/generate for Phase K so bulk reuses the exact same patching. The logic
// is validated — do not change its behavior. Callers: the studio generate
// route (full parameter surface) and /api/bulk/generate (fixed §1 settings).

export type Lora = { name: string; strength: number };
export type GridCellSrc = { kind: "file" | "url"; value: string };
export type Mode = "t2i" | "i2i" | "grid";
export type Backend = "basic" | "clown" | "dual";

export type GenBody = {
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
  // optional face-detailer pass (raw + i2i + basic only)
  detailer?: DetailerBody;
};

// Face detailer (Phase T): a second masked KSampler pass over the detected
// face, with its OWN LoRA (that's the point — a different LoRA than the
// generation), composited back onto the full image. Absent fields keep the
// template defaults (Daniel's calibrated graph).
export type DetailerBody = {
  prompt?: string; // node 290; falls back to the main prompt
  loraName?: string; // a baked LoRA filename (e.g. krea/realism.safetensors)
  loraUrl?: string; // OR a public HF URL (downloaded via custom_lora_url)
  loraStrength?: number;
  noLora?: boolean; // explicitly run the face pass with NO LoRA (turbo only)
  seed?: number; // -1/omitted = random (independent of the main seed)
  steps?: number;
  cfg?: number;
  denoise?: number;
  sampler?: string;
  scheduler?: string;
  expand?: number; // mask grow (px)
  blurRadius?: number; // mask feather
  threshold?: number; // face detector confidence
  megapixels?: number; // resolution the face pass runs at
};

const MAX_LORAS = 10;
const RAW_LORA_NODE = "80"; // always-on turbo LoRA in krea2_raw.json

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

export type BuiltWorkflow = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  workflow: any;
  seed: number;
  mode: Mode;
  model: "turbo" | "raw";
  backend: Backend;
  customLoraUrl?: string;
  // every distinct custom HF URL the graph needs downloaded (generation +
  // detailer) — the handler accepts custom_lora_url as string | string[]
  customLoraUrls: string[];
  detailerSeed?: number;
  preserving: boolean;
  preserveCells: number[];
};

export type BuildError = { error: string; status: number };

// NOTE: mutates `body` exactly like the pre-refactor route did (the masked-grid
// branch routes gridDenoise through body.denoise) — callers persisting
// body-derived params rely on seeing the effective values.
export async function buildGenerationWorkflow(
  body: GenBody,
): Promise<BuiltWorkflow | BuildError> {
  let mode: Mode = body.mode === "i2i" ? "i2i" : body.mode === "grid" ? "grid" : "t2i";
  const model = body.model === "raw" ? "raw" : "turbo";
  const backend: Backend =
    body.samplerBackend === "clown" ? "clown" : body.samplerBackend === "dual" ? "dual" : "basic";

  if (model === "raw" && mode === "grid") mode = "t2i"; // raw: t2i + i2i, not grid

  if (mode === "i2i" && !body.imageUrl) {
    return { error: "i2i needs imageUrl (a public image URL)", status: 400 };
  }
  if (mode === "grid" && !body.cells?.some(Boolean)) {
    return { error: "no grid cells provided", status: 400 };
  }
  const detailer = body.detailer;
  if (detailer && !(model === "raw" && mode === "i2i" && backend === "basic")) {
    return { error: "face detailer is only available for raw i2i (basic sampler)", status: 400 };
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
        ? detailer
          ? "krea2_raw_i2i_detailer.json"
          : "krea2_raw_i2i.json"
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
        return {
          error: "all cells are locked — unlock at least one to generate",
          status: 400,
        };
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
      return { error: HF_LORA_URL_ERROR, status: 400 };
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

  // --- face detailer pass (only present in the detailer template) ---
  const customLoraUrls = customLoraUrl ? [customLoraUrl] : [];
  let detailerSeed: number | undefined;
  if (detailer) {
    detailerSeed =
      detailer.seed != null && detailer.seed >= 0
        ? Math.floor(detailer.seed)
        : Math.floor(Math.random() * 4_294_967_295);
    workflow["287"].inputs.seed = detailerSeed;
    workflow["290"].inputs.text = detailer.prompt?.trim() || body.prompt?.trim() || "clean face";
    const dk = workflow["287"].inputs;
    if (detailer.steps != null) dk.steps = detailer.steps;
    if (detailer.cfg != null) dk.cfg = detailer.cfg;
    if (detailer.denoise != null) dk.denoise = detailer.denoise;
    if (detailer.sampler) dk.sampler_name = detailer.sampler;
    if (detailer.scheduler) dk.scheduler = detailer.scheduler;
    if (detailer.expand != null) workflow["282"].inputs.expand = detailer.expand;
    if (detailer.blurRadius != null) workflow["282"].inputs.blur_radius = detailer.blurRadius;
    if (detailer.threshold != null) workflow["281"].inputs.threshold = detailer.threshold;
    if (detailer.megapixels != null) workflow["278"].inputs.megapixels = detailer.megapixels;
    // The detailer's own LoRA (node 288, chained off the turbo base): an HF
    // URL, a baked filename, the generation's custom LoRA as the default, or
    // none at all (node removed, sampler runs straight off the turbo LoRA).
    const detailerUrl = detailer.noLora ? undefined : detailer.loraUrl?.trim();
    let loraName: string | undefined;
    if (detailer.noLora) {
      // fall through with no name — node 288 gets removed below
    } else if (detailerUrl) {
      if (!HF_LORA_RE.test(detailerUrl)) {
        return { error: `detailer LoRA: ${HF_LORA_URL_ERROR}`, status: 400 };
      }
      loraName = `_custom/${detailerUrl.slice(detailerUrl.lastIndexOf("/") + 1)}`;
      if (!customLoraUrls.includes(detailerUrl)) customLoraUrls.push(detailerUrl);
    } else if (detailer.loraName?.trim()) {
      loraName = detailer.loraName.trim();
    } else if (customLoraUrl) {
      loraName = `_custom/${customLoraUrl.slice(customLoraUrl.lastIndexOf("/") + 1)}`;
    }
    if (loraName) {
      workflow["288"].inputs.lora_name = loraName;
      workflow["288"].inputs.strength_model = Number.isFinite(detailer.loraStrength)
        ? detailer.loraStrength
        : 1;
    } else {
      delete workflow["288"];
      workflow["287"].inputs.model = [RAW_LORA_NODE, 0];
    }
  }

  return {
    workflow,
    seed,
    mode,
    model,
    backend,
    customLoraUrl,
    customLoraUrls,
    detailerSeed,
    preserving,
    preserveCells,
  };
}
