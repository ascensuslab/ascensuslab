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
// Version 3 (PC1, 2026-12-14 — the engine is named "Pose control" in the Studio): two more Controls as `match`:
//   Skeleton (PC4: "Blurred depth map + skeleton"): depth → mask (SAM 3, "woman") → skeleton (the media node's still op:
//     lib/happywan/driver.py still — PC5: her area of the depth map blurred, her DWPose skeleton drawn on it; the room
//     step skipped) → describe (the picture alone) → … → swaps with [skeleton, face, bust, body] and skeletonHeader.
//   Previs: previs (Seedream 5.5 Edit with the picture alone and PREVIS_PROMPT: grey clay, true to it, no face
//     identity) → describe (A's) → … → swaps with [previs, face, bust, body] and previsHeader.
//   The steps a Control does not use are skipped. `depth` given = the Control's map to reuse (Skeleton's, Previs's too).
//   Every Control's prompt is Pose control's (templates.ts pcPromptFor); the writer is Gemini 3.8 Flash (POSE_WRITER),
//   told the bar's Note (`note`); an outfit from her Library (`outfit`, its words `outfitWords`) is Seedream's last
//   picture. The bar offers Depth map · Blurred depth map (`body`: Room only's map, back since PC7 with Pose control's
//   opening) · Blurred depth map + skeleton · Previs.
// "Swap again" (a changed step on a try) is a NEW run of the same workflow with what it reuses as inputs — the depth map
// (`depth`), the mask and the room-only map (`mask`, `room`), Neon's paragraph (`paragraph`) or the whole prompt
// (`prompt`): the steps they replace are skipped, so nothing already paid runs twice.
import { REEL_DEPTH, REEL_SWAP } from "@/lib/reels/definition";
import { MODELS } from "@/lib/llm-models";
import type { StepSpec, WorkflowDefinition } from "@/lib/workflows/types";

export const SWAP_SLUG = "character-swap";
/** the meta prompt's reader (PR1, 12-03: DeepSeek V4.1 Flash, was Gemini 4 Neon; the name SWAP_NEON stays for its many readers) */
export const SWAP_NEON = MODELS.pictureReader;
/** PC1 (2026-12-14, the owner: "the writer is Gemini 3.8, right?"): Pose control's prompt writer (Motion control's model) */
export const POSE_WRITER = MODELS.poseWriter;
export const SWAP_DEPTH = REEL_DEPTH;
export const SWAP_MODEL = REEL_SWAP;
/** SAM 3 image segmentation (Body match: the woman's mask) */
export const SWAP_SAM = "meta/sam-3/image-segmentation";
/** tries per press (Seedream runs once per try; Neon, the depth map and the mask once) */
export const SWAP_MAX_TAKES = 4;
export const SWAP_VERSION = 3;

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
  name: "Pose control",
  slug: SWAP_SLUG,
  version: SWAP_VERSION,
  description: "Pose control (was Character swap): one picture and her three pictures → her in that picture, by the Control picked: Depth map (Depth Anything V2), Blurred depth map (Room only's map: SAM 3 takes her out and her place is filled from the room), Blurred depth map + skeleton (the depth map with her body blurred and her DWPose skeleton drawn on it) or Previs (Seedream 5.5 Edit's grey clay render of the picture). Gemini 3.8 Flash writes the prompt, told the Note; an outfit from her Library is Seedream's last picture. Swap again reuses the steps it is given.",
  inputs: [
    { key: "place", type: "image", widget: "upload", label: "The picture to reproduce", required: true },
    { key: "characterId", type: "character", widget: "character", label: "Character", required: false },
    { key: "face", type: "image", widget: "upload", label: "Face", required: true, note: "her face, the only face picture" },
    { key: "bodyRefs", type: "list", item: "image", widget: "refs-grid", maxItems: 2, label: "Bust and body", required: true, note: "NG1: her bust-up 06 and (KU1) her knee-up 07, else body front 08, by default; her grey pair only when picked" },
    { key: "circle", type: "boolean", widget: "checkbox", label: "Her body picture has the white circle", required: false, default: true, note: "NG1: false = the prompt says nothing of a circle (her knee-up or body front); true = her grey body picture" },
    { key: "samPrompt", type: "text", widget: "text", label: "What SAM 3 cuts out", required: false, maxLength: 200, note: "Body match's mask; none = woman" },
    { key: "match", type: "select", widget: "select", options: ["body", "pose", "skeleton", "previs"], default: "pose", label: "Control", required: false, note: "pose = Depth map · skeleton = Blurred depth map + skeleton · previs = Previs (1K) · body = Blurred depth map" },
    { key: "look", type: "json", widget: "json", label: "Her look", required: false, note: "her words in the prompt (characterSwap/look.ts); none = no look words" },
    { key: "size", type: "text", widget: "text", label: "Size", required: true, note: "Seedream's W*H; PM1: another model's W*H or aspect ratio" },
    { key: "params", type: "json", widget: "json", label: "Seedream's other settings", required: false, note: "CS3: its Atlas schema's rows as the bar set them (output format, background …); PM1: the picked model's rows" },
    { key: "maker", type: "text", widget: "text", label: "Generation model", required: false, maxLength: 160, note: "PM1: a picture model that takes her pictures; empty = Seedream 5.5 Edit" },
    { key: "makerName", type: "text", widget: "text", label: "Its name", required: false, maxLength: 120, note: "PM1: the model's own name, for the try's lines" },
    { key: "makerSpec", type: "text", widget: "text", label: "Its fields", required: false, maxLength: 80, note: "PM1: images field|max|wh, ratio or none, read from its schema (Describe & generate's)" },
    { key: "outfit", type: "image", widget: "upload", label: "Her outfit", required: false, note: "PC1: a Library outfit, Seedream's last picture" },
    { key: "outfitWords", type: "text", widget: "text", label: "The outfit's words", required: false, maxLength: 300, note: "its Library name, said in the prompt" },
    { key: "note", type: "text", widget: "textarea", label: "Note to the writer", required: false, maxLength: 600, note: "PC1: told to Gemini as it writes the prompt" },
    { key: "takes", type: "number", widget: "number", label: "Tries", min: 1, max: SWAP_MAX_TAKES, default: 1 },
    { key: "depth", type: "image", widget: "upload", label: "The Control's map to reuse", required: false, note: "the depth map; PC1: Skeleton's or Previs's map with those Controls" },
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
    { key: "skeleton", kind: "media", title: "Skeleton · DWPose on the blurred depth map", with: { op: "still" }, retry: RETRY, timeoutS: 600 },
    { key: "previs", kind: "model", title: "Previs · Seedream 5.5 Edit", with: { model: SWAP_MODEL }, retry: RETRY, timeoutS: 1800 },
    {
      key: "describe", kind: "llm", title: "Gemini writes the prompt",
      with: {
        model: POSE_WRITER,
        system: "The template's system prompt (src/lib/characterSwap/templates.ts)",
        parts: [{ file: "$inputs.place", kind: "image" }, { text: "The template's user message" }],
        max_tokens: 12000,
      },
      retry: RETRY, timeoutS: 300,
    },
    script("paragraph", "Meta prompt", ["text", "given", "prompt"], ["paragraph", "from"]),
    script("swapPrompt", "Write the swap prompt", ["match", "look", "paragraph", "prompt", "takes", "pc", "outfit", "outfitAt", "circle"], ["prompt", "takes"]),
    // a refused or failed take is left out (null); the run fails only when every take did (swapCheck)
    { key: "swaps", kind: "model", title: "Seedream 5.5 Edit", map: "$steps.swapPrompt.outputs.takes", concurrency: SWAP_MAX_TAKES, with: { model: SWAP_MODEL }, retry: RETRY, timeoutS: 1800, onError: "skip" },
    script("swapCheck", "The tries that came back", ["urls", "errors"], ["urls", "count"]),
  ],
  outputs: [
    { key: "swaps", from: "$steps.swapCheck.outputs.urls" },
  ],
};
