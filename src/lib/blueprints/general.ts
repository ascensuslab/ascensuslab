// "General" (2026-11-26, Bartolic: "we should have a 'general' blueprint"): the walking-reels method for any character,
// nothing of Anna in it. Swap her into a frame of the reel, dress her (optional), animate it with the reel's motion. The
// prompts are Anna walking reels' words with Anna's hair and tattoos taken out (her tattoos come from her body picture);
// what is in a step's prompt box is sent exactly as it stands. The pictures are her own: her face (slot 1), her body
// with the face blanked (slot 12), her Faces template.

import { OUTFIT_PROMPT, SWAP_PROMPT, VIDEO_PROMPT } from "./annaWalking";

const SWAP_GENERAL = SWAP_PROMPT.replace(", her long wavy dark-brown hair,", ", her hair as in images 2 and 4,").replace(
  "same designs and places (sleeve on her left arm, script on her right thigh);",
  "same designs and places;",
);
const VIDEO_GENERAL = VIDEO_PROMPT.replace(
  "shown in @Image4: the floral sleeve on her left arm and the few lines of script on the front of her right thigh; the script shows whenever her right thigh is visible.",
  "shown in @Image4, in the same designs and places.",
);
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
      prompt: SWAP_GENERAL,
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
      prompt: VIDEO_GENERAL,
      settings: { resolution: "720p", duration: "reel" },
    },
  ],
};
