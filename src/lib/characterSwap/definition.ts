// The system workflow "Character swap" (CSW1, 2026-12-01 — the designer's handoff "Character swap as a model, in the old
// Studio", section 4): one picture and her three pictures → her in that picture, as one press. Its recipe is
// src/lib/recipes/characterSwap.ts (the code that runs); this file is the outline a run snapshots (the steps History and
// the Studio's try show, their kinds, retries and timeouts) and the inputs.
// Version 2 (CSW6, 2026-12-01): the owner's two templates as the pick-one "Match" (`match`), their words in
// templates.ts (docs/character-swap/*.md, byte for byte), her words from her look (`look` — look.ts: the character's
// settings.look; none = no look words):
//   Body (template B, the default): depth (Depth Anything V2) → mask (SAM 3, "woman") → room (the media node's room op:
//     the room-only depth map) → describe (Neon: the picture, her bust, her body) → paragraph → swapPrompt → swaps
//     (Seedream 5.5 Edit, [room-only depth, face, bust, body], one per try) → swapCheck
//   Pose (template A): the same without mask and room (skipped): Neon sees the picture alone, Seedream the depth map.
// "Swap again" (a changed step on a try) is a NEW run of the same workflow with what it reuses as inputs — the depth map
// (`depth`), the mask and the room-only map (`mask`, `room`), Neon's paragraph (`paragraph`) or the whole prompt
// (`prompt`): the steps they replace are skipped, so nothing already paid runs twice.
import { REEL_DEPTH, REEL_SWAP } from "@/lib/reels/definition";
import { MODELS } from "@/lib/llm-models";
import type { StepSpec, WorkflowDefinition } from "@/lib/workflows/types";

export const SWAP_SLUG = "character-swap";
/** the meta prompt's reader (PR1, 12-03: DeepSeek V4.1 Flash, was Gemini 4 Neon; the name SWAP_NEON stays for its many readers) */
export const SWAP_NEON = MODELS.pictureReader;
export const SWAP_DEPTH = REEL_DEPTH;
export const SWAP_MODEL = REEL_SWAP;
/** SAM 3 image segmentation (Body match: the woman's mask) */
export const SWAP_SAM = "meta/sam-3/image-segmentation";
/** tries per press (Seedream runs once per try; Neon, the depth map and the mask once) */
export const SWAP_MAX_TAKES = 4;
export const SWAP_VERSION = 2;

const RETRY = { on: "transient", times: 1 } as const;
const code = "// runs in src/lib/recipes/characterSwap.ts";
const script = (key: string, title: string, inputs: string[], outputs: string[]): StepSpec => ({
  key, kind: "script", title,
  with: {
    code,
    ports: {
      inputs: inputs.map((k) => ({ key: k, type: "any", optional: true })),
      outputs: outputs.map((k) => ({ key: k, type: "any" })),
    },
  },
});

export const definition: WorkflowDefinition = {
  name: "Character swap",
  slug: SWAP_SLUG,
  version: SWAP_VERSION,
  description: "One picture and her three pictures → her in that picture, by the owner's templates: Body match (SAM 3 and the room-only depth map; DeepSeek sees her body) or Pose match (the depth map). Swap again reuses the steps it is given.",
  inputs: [
    { key: "place", type: "image", widget: "upload", label: "The picture to reproduce", required: true },
    { key: "characterId", type: "character", widget: "character", label: "Character", required: false },
    { key: "face", type: "image", widget: "upload", label: "Face", required: true, note: "her face, the only face picture" },
    { key: "bodyRefs", type: "list", item: "image", widget: "refs-grid", maxItems: 2, label: "Bust and body", required: true, note: "clothes greyed, the body's face covered" },
    { key: "samPrompt", type: "text", widget: "text", label: "What SAM 3 cuts out", required: false, maxLength: 200, note: "Body match's mask; none = woman" },
    { key: "match", type: "select", widget: "select", options: ["body", "pose"], default: "pose", label: "Match", required: false, note: "body = template B (room-only depth) · pose = template A" },
    { key: "look", type: "json", widget: "json", label: "Her look", required: false, note: "her words in the prompt (characterSwap/look.ts); none = no look words" },
    { key: "size", type: "text", widget: "text", label: "Size", required: true, note: "Seedream's W*H" },
    { key: "params", type: "json", widget: "json", label: "Seedream's other settings", required: false, note: "CS3: its Atlas schema's rows as the bar set them (output format, background …)" },
    { key: "takes", type: "number", widget: "number", label: "Tries", min: 1, max: SWAP_MAX_TAKES, default: 1 },
    { key: "depth", type: "image", widget: "upload", label: "Depth map to reuse", required: false },
    { key: "mask", type: "image", widget: "upload", label: "Mask to reuse", required: false },
    { key: "room", type: "image", widget: "upload", label: "Room-only depth map to reuse", required: false, note: "only with the depth map it was made from" },
    { key: "paragraph", type: "text", widget: "textarea", label: "Meta prompt to reuse", required: false, maxLength: 8000 },
    { key: "prompt", type: "text", widget: "textarea", label: "The swap prompt, as written", required: false, maxLength: 12000 },
    { key: "refs", type: "list", item: "image", widget: "refs-grid", maxItems: 8, label: "Seedream's pictures, as changed", required: false, note: "SS1: given = sent as they are, in order (image 1, 2 …)" },
  ],
  steps: [
    { key: "depth", kind: "model", title: "Depth Anything V2", with: { model: SWAP_DEPTH }, retry: RETRY, timeoutS: 1800 },
    { key: "mask", kind: "model", title: "SAM 3 · the woman", with: { model: SWAP_SAM }, retry: RETRY, timeoutS: 1800 },
    { key: "room", kind: "media", title: "Room only", with: { op: "room" }, retry: RETRY, timeoutS: 300 },
    {
      key: "describe", kind: "llm", title: "DeepSeek describes the picture",
      with: {
        model: SWAP_NEON,
        system: "The template's system prompt (src/lib/characterSwap/templates.ts)",
        parts: [{ file: "$inputs.place", kind: "image" }, { text: "The template's user message" }],
        max_tokens: 12000,
      },
      retry: RETRY, timeoutS: 300,
    },
    script("paragraph", "Meta prompt", ["text", "given", "prompt"], ["paragraph", "from"]),
    script("swapPrompt", "Write the swap prompt", ["match", "look", "paragraph", "prompt", "takes"], ["prompt", "takes"]),
    // a refused or failed take is left out (null); the run fails only when every take did (swapCheck)
    { key: "swaps", kind: "model", title: "Seedream 5.5 Edit", map: "$steps.swapPrompt.outputs.takes", concurrency: SWAP_MAX_TAKES, with: { model: SWAP_MODEL }, retry: RETRY, timeoutS: 1800, onError: "skip" },
    script("swapCheck", "The tries that came back", ["urls", "errors"], ["urls", "count"]),
  ],
  outputs: [
    { key: "swaps", from: "$steps.swapCheck.outputs.urls" },
  ],
};
