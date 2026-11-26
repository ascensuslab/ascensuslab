// "Anna walking reels": the method of the 90 approved Anna walking videos (Nov 20–22): swap her into one frame of the
// reel, dress her in her own outfit, then animate the picture with the reel as the motion reference. The prompts are
// the ones those videos were made with, verbatim from the content run's files (2026-11-20-swap/a1_jobs.json,
// 2026-11-20-anna/pass3_jobs.json, run480/core.txt + run_tat.py); edit them here to change the blueprint. The pictures
// are the same files those jobs sent, kept as her labelled pictures (Characters › Anna): "Face shot", "Body, face
// blanked" (tattoos and shape only) and her Faces template; a character without them gets her face front / relaxed
// pose. "Faces, no tattoos" is there to add by hand for long-sleeve reels.

import type { Blueprint } from "./types";

const SWAP_PROMPT = [
  "Image 1: the scene to edit. Image 2: the target woman's face. Image 3: the target woman's body shape only, with the face blanked out; its white underwear is never worn and never appears. Image 4: her face from other angles.",
  "Keep: she stays fully dressed in exactly the clothes of the woman in image 1, the same garments, fabric, colours, fit and coverage; her pose, expression and position; the background, lighting, shadows, colour grade, camera angle and crop of image 1; anyone else in image 1.",
  "Change: replace the main woman in image 1 with the target woman, using the face of images 2 and 4, her long wavy dark-brown hair, and the body shape and proportions of image 3.",
  "Tattoos: only the tattoos visible in image 3, same designs and places (sleeve on her left arm, script on her right thigh); every tattoo of the woman in image 1 is removed.",
  "Remove any text.",
].join(" ");

// for anyone but Anna: the same words, her hair and tattoos from her own lines (look.ts)
export const SWAP_PROMPT_ANY = [
  "Image 1: the scene to edit. Image 2: the target woman's face. Image 3: the target woman's body shape only, with the face blanked out; its white underwear is never worn and never appears. Image 4: her face from other angles.",
  "Keep: she stays fully dressed in exactly the clothes of the woman in image 1, the same garments, fabric, colours, fit and coverage; her pose, expression and position; the background, lighting, shadows, colour grade, camera angle and crop of image 1; anyone else in image 1.",
  "Change: replace the main woman in image 1 with the target woman, using the face of images 2 and 4{{hair:, her <hair>}}, and the body shape and proportions of image 3.",
  "{{tattoos:Tattoos: only the tattoos visible in image 3, same designs and places (<tattoos>); every tattoo of the woman in image 1 is removed.||Every tattoo of the woman in image 1 is removed.}}",
  "Remove any text.",
].join(" ");

export const OUTFIT_PROMPT = [
  "Image 1: the photo to edit. Image 2: an outfit, used only for its garments; the size, cut and shape the garments have in image 2 are ignored. Image 3: her face. Image 4: her face from other angles.",
  "Keep: the woman's body exactly as in image 1, the same bust size and shape, waist, hips, butt and thighs, the same silhouette and proportions; the outfit is fitted to her body, her body is never fitted to the outfit. Also keep her face, skin, tattoos, pose, hands and expression; the background, lighting, shadows, colour grade, camera angle and crop of image 1.",
  "Change: only the clothes. Dress her in the garments of image 2, the same colours, fabric and prints, stretched over her exact curves. No underwear or bare skin shows where the outfit covers her. No text.",
].join(" ");

const VIDEO_PROMPT = [
  "Reference the video. Replace the woman in @Video1 with the woman in @Image1, exactly as she looks in @Image1: her face, hair, body shape, tattoos and the outfit she wears. Replace only the person and her clothes; keep the action, the movement trajectory, the camera, the background layout and the sound of @Video1 completely unchanged.",
  "Her face is locked to @Image1 and @Image2, 1 to 1, with the same hair. @Image3 shows that same face from other angles.",
  "Her body keeps exactly the shape and proportions of @Image1 in every frame: the same bust, waist, hips and butt. The clothes never make her smaller.",
  "Her bust moves naturally and visibly with every step: a soft, realistic bounce and jiggle that follows her walk, weighty and natural, in every frame where her chest is visible.",
  "She wears exactly the clothes she wears in @Image1, in every frame. Nothing of the clothes of the woman in @Video1 remains.",
  "Tattoos: she has exactly her own tattoos, shown in @Image4: the floral sleeve on her left arm and the few lines of script on the front of her right thigh; the script shows whenever her right thigh is visible. Every tattoo of the woman in @Video1 is removed. @Image4 is only a reference for her tattoos and body shape; its white underwear is never worn and never appears, she always wears the clothes of @Image1.",
  "Her outfit is complete from every angle, also from the side and from behind.",
  "Strictly keep her face, hair, body and outfit the same from the first frame to the last.",
  "No captions, text, logos or writing anywhere in the video.",
].join("\n");

export const VIDEO_PROMPT_ANY = VIDEO_PROMPT.split("\n")
  .map((line) =>
    line.startsWith("Tattoos:")
      ? "{{tattoos:Tattoos: she has exactly her own tattoos, shown in @Image4: <tattoos>. Every tattoo of the woman in @Video1 is removed. @Image4 is only a reference for her tattoos and body shape; its white underwear is never worn and never appears, she always wears the clothes of @Image1.||Every tattoo of the woman in @Video1 is removed. @Image4 is only a reference for her body shape; its white underwear is never worn and never appears, she always wears the clothes of @Image1.}}"
      : line,
  )
  .join("\n");

export const ANNA_WALKING: Blueprint = {
  id: "anna-walking",
  name: "Anna walking reels",
  description: "Swap her into a frame of the reel, dress her, then animate it with the reel's motion.",
  own: "Anna",
  steps: [
    {
      key: "swap",
      label: "Swap",
      hint: "Her face, hair and body into the frame; the reel girl's clothes stay.",
      kind: "image",
      model: "bytedance/seedream-v5.5/edit",
      pictures: ["frame", "label:Face shot|slot:1", "label:Body, face blanked|slot:12", "template:faces"],
      prompt: SWAP_PROMPT,
      promptAny: SWAP_PROMPT_ANY,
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
      prompt: VIDEO_PROMPT,
      promptAny: VIDEO_PROMPT_ANY,
      settings: { resolution: "720p", duration: "reel" },
    },
  ],
};
