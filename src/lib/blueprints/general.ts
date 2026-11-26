// "General" (2026-11-26, Bartolic: "we should have a 'general' blueprint"): the walking-reels method for any character,
// nothing of Anna in it. Swap her into a frame of the reel, dress her (optional), animate it with the reel's motion. The
// prompts are Anna walking reels' words with her hair and tattoos taken from the picked character's own lines
// (Characters › her settings: Hair, Tattoos; an empty one leaves its line out — look.ts). The pictures are her own:
// her face (slot 1), her body with the face blanked (slot 12), her Faces template.

import { OUTFIT_PROMPT, SWAP_PROMPT_ANY, VIDEO_PROMPT_ANY } from "./annaWalking";
import type { Blueprint } from "./types";

export const GENERAL: Blueprint = {
  id: "general",
  name: "General",
  description: "Any character: swap her into a frame of the reel, dress her, then animate it with the reel's motion.",
  steps: [
    {
      key: "swap",
      label: "Swap",
      hint: "Her face, hair and body into the frame; the reel girl's clothes stay.",
      kind: "image",
      model: "bytedance/seedream-v5.5/edit",
      pictures: ["frame", "label:Face shot|slot:1", "label:Body, face blanked|slot:12", "template:faces"],
      prompt: SWAP_PROMPT_ANY,
      settings: { size: "1584*2816" },
    },
    {
      key: "outfit",
      label: "Outfit",
      hint: "Her own outfit from the Library. Skip it when the reel's clothes are fine.",
      kind: "image",
      model: "bytedance/seedream-v5.5/edit",
      pictures: ["step:swap", "outfit", "label:Face shot|slot:1", "template:faces"],
      prompt: OUTFIT_PROMPT,
      settings: { size: "1584*2816" },
      optional: true,
      outfit: true,
    },
    {
      key: "video",
      label: "Video",
      hint: "Her picture moves like the reel. To restyle the place, add lines like “- the wall is light oak”.",
      kind: "video",
      model: "alibaba/wan-3.0-prime/reference-to-video",
      pictures: ["latest", "label:Face shot|slot:1", "template:faces", "label:Body, face blanked|slot:12", "reel"],
      prompt: VIDEO_PROMPT_ANY,
      settings: { resolution: "720p", duration: "reel" },
    },
  ],
};
