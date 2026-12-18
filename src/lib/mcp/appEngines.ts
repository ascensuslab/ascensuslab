// AG1 (2026-12-16): the Studio's custom engines and tools as the connector names them — the Engine menu's own ids
// (components/studio/play/engineCustom.tsx customRows / toolRows), each with the workflow it runs (loaded only when
// asked: engine_info, run). `runs` = the connector's run tool starts it today (the SAM 3 cut-out; Qwen 2.1 since AO4); the others are listed with their inputs
// (engine_info) and start from the Studio until their slice lands (docs/MCP.md "What the connector runs"). The plain
// models are the catalog's (lib/models/catalog.ts) — every one of them runs.
// SERVER ONLY (the definitions pull their recipes' modules).

import type { WorkflowDefinition } from "@/lib/workflows/types";
import { CAROUSEL_ENGINE, CAROUSEL_NAME, CHARACTER_SWAP, SWAP_NAME } from "@/lib/studio/characterSwap";
import { DESCRIBE_ENGINE, DESCRIBE_NAME } from "@/lib/studio/describeEngine";
import { KREA2_ENGINE, KREA2_NAME } from "@/lib/studio/krea2Engine";
import { QWEN21_ENGINE } from "@/lib/studio/qwen21Engine";
import { QWEN21_NAME } from "@/lib/qwen21/constants";
import { HW_ENGINE, HW_NAME } from "@/lib/studio/happywanEngine";
import { SC_ENGINE, SC_NAME } from "@/lib/studio/seedanceCreative";
import { VOICE_ENGINE, VOICE_NAME } from "@/lib/studio/voiceEngine";
import { SAM_CUTOUT_MODEL } from "@/lib/studio/samCutout";

export type AppEngine = {
  id: string;
  name: string;
  studio: "image" | "video";
  /** "engine" = a custom engine of the Engine menu; "tool" = one of its tools */
  group: "engine" | "tool";
  what: string;
  /** the connector's run tool starts it (AG1: the SAM 3 cut-out; the engines follow in AG2) */
  runs: boolean;
  /** the id the run is stamped with (params.model) — the Studio route's own */
  stampModel: string;
  definition: () => Promise<WorkflowDefinition>;
  /** how the connector's run takes it (engine_info), when not just "engine + inputs" */
  how?: string;
};

export const APP_ENGINES: readonly AppEngine[] = [
  { id: CHARACTER_SWAP, name: SWAP_NAME, studio: "image", group: "engine", what: "Her, in your picture: a Control map of the picture (depth, skeleton or previs), Gemini writes the swap prompt, Seedream 5.5 Edit (or a picked model) makes her in it", runs: false, stampModel: CHARACTER_SWAP, definition: async () => (await import("@/lib/characterSwap/definition")).definition },
  { id: DESCRIBE_ENGINE, name: DESCRIBE_NAME, studio: "image", group: "engine", what: "A new picture of her from yours: a picture reader describes the original, Seedream 5.5 Edit (or a picked model) makes her from her references", runs: false, stampModel: DESCRIBE_ENGINE, definition: async () => (await import("@/lib/describeGenerate/definition")).definition },
  { id: KREA2_ENGINE, name: KREA2_NAME, studio: "image", group: "engine", what: "Self-hosted Krea 2 i2i with her LoRAs (RunPod RTX 5090); Qwen 3.8 Flash describes the photo first", runs: false, stampModel: KREA2_ENGINE, definition: async () => (await import("@/lib/krea2/definition")).definition },
  // AO4 (2026-12-18, Bartolic: "also has no access to qwen 2.1"): one GPU call, not a recipe of catalog models — the connector runs it
  { id: QWEN21_ENGINE, name: QWEN21_NAME, studio: "image", group: "engine", what: "Self-hosted Qwen 2.1 BFS head swap (RunPod): Gemini writes the swap prompt, the worker puts her in the photo", runs: true, stampModel: QWEN21_ENGINE, definition: async () => (await import("@/lib/qwen21/definition")).definition,
    how: 'run { engine: "custom:qwen21", pictures: [the photo], character: her name, inputs: { outfit?: a picture of clothes she wears instead of the photo\'s, steps?: 20 | 40 | 60 | 80 (default 80) }, prompt?: a finished swap prompt (skips the writer) }. Her pictures are her picks for Qwen 2.1 (face, knee-up body, expressions), as the Studio\'s bar. One picture per run. dry_run first, then confirm after the person\'s yes.' },
  { id: CAROUSEL_ENGINE, name: CAROUSEL_NAME, studio: "image", group: "engine", what: "One picture of her → the slides of a carousel (Nano Banana), from the picked positions and templates", runs: false, stampModel: CAROUSEL_ENGINE, definition: async () => (await import("@/lib/workflows/builtins")).BUILTINS.carousel },
  { id: HW_ENGINE, name: HW_NAME, studio: "video", group: "engine", what: "Her, moving like the reel: HappyWan from her pictures, driven by a skeleton, a depth map, a 3D previs or the reel itself", runs: false, stampModel: HW_ENGINE, definition: async () => (await import("@/lib/happywan/model")).hwDefinition },
  { id: SC_ENGINE, name: SC_NAME, studio: "video", group: "engine", what: "Gemini 4 Neon watches a clip and writes the Seedance 2.5 prompt from her references and labelled pictures, then Seedance 2.5 Reference-to-video", runs: false, stampModel: SC_ENGINE, definition: async () => (await import("@/lib/seedanceCreative/model")).scVideoDefinition },
  { id: VOICE_ENGINE, name: VOICE_NAME, studio: "video", group: "engine", what: "Her voice on a reel: a dub (ElevenLabs) and a mouth-only lip-sync", runs: false, stampModel: VOICE_ENGINE, definition: async () => (await import("@/lib/voiceEngine/model")).voiceDefinition },
  { id: "tool:cutout", name: "Cut-out · SAM 3", studio: "image", group: "tool", what: "The background off a picture (SAM 3's mask + the free mask cut): a transparent PNG", runs: true, stampModel: SAM_CUTOUT_MODEL, definition: async () => (await import("@/lib/studio/samCutout")).samCutoutDefinition },
];

export const appEngineOf = (id: string): AppEngine | null => APP_ENGINES.find((e) => e.id === id) ?? null;

/** the Studio's other tools: plain catalog models (they run as any model) or the browser's own (no run) */
export const TOOL_MODELS: readonly { name: string; model: string; studio: "image" | "video"; what: string }[] = [
  { name: "Cut-out · Bria RMBG 2.0", model: "bria/rmbg-2.0/remove-background", studio: "image", what: "the background off (a plain model run)" },
  { name: "Depth map · Depth Anything V2", model: "depth-anything/depth-anything-v2/depth-estimation", studio: "image", what: "how near each part is (a plain model run)" },
];
