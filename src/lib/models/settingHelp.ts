// HP1 (2026-11-30, Adam: he does not know what N, Seed, Thinking mode… do or how they change his picture): every
// Playground setting explains itself. A glossary in everyday words keyed by the parameter's normalised name; aliases
// (num_images = n, cfg_scale = guidance_scale …) point at one entry. A name not in the glossary falls back to the schema's
// own description (its first two sentences); none → no help. Where a name means different things across model families
// (Wan 3.0's enable_thinking reads documents, Seedream's thinking is its prompt rewrite) it gets its own entry, worded
// from that schema's description. Golden: scripts/setting-help-golden.mts.

export type SettingHelp = { text: string; from: "glossary" | "schema" };

/** the glossary — what it does + how it changes the result, ≤ 2 short sentences, then "Best:" when there is a clear one */
export const GLOSSARY: Record<string, string> = {
  // how many, which random draw
  n: "How many pictures one run makes. Each one is billed.",
  seed: "The random number behind the result. Same prompt + same seed = the same result again; Random picks a new one each time. Best: Random.",

  // thinking and prompt rewriting
  thinking_mode: "The model plans the picture before drawing it. Follows long prompts better, a bit slower. Best: On.",
  thinking: "The model thinks your prompt through before drawing. Enabled is more careful; Disabled is much faster. Best: Enabled.",
  enable_thinking: "Deep thinking, for reading a document or web page you give the model (File or Link). Not recommended without one. Best: Off unless you add a file or link.",
  thinking_level: "How long the model thinks before it makes the result. Higher handles complex prompts better but takes longer. Best: the default.",
  complexity: "How much the model plans the picture before drawing it. Higher helps with dense text or busy scenes; lower suits small edits.",
  prompt_expansion: "The model rewrites your prompt with more detail. Can drift from what you wrote (her look). Best: Off for character pictures.",
  prompt_extend_mode: "How the prompt rewrite works: Direct rewrites it in one pass, Agent takes several steps. Only matters when the rewrite is on.",
  prompt_expansion_mode: "How the prompt rewrite runs: Standard is more careful, Fast is quicker. Only matters when the rewrite is on.",
  negative_prompt: "What you do not want to see (e.g. blur, extra fingers, text). Leave it empty unless something keeps showing up.",

  // how strictly / how the model draws
  guidance_scale: "How strictly the model follows the prompt. Higher = closer to the words, but can look harsh. Best: the default.",
  num_inference_steps: "How many passes the model makes to refine the result. More = finer detail but slower; past the default it rarely helps. Best: the default.",
  temperature: "How much the model varies what it makes. Lower = more predictable, higher = more surprising. Best: the default.",
  top_p: "Keeps the model to its most likely choices. Lower = safer, more predictable results. Best: the default.",
  strength: "How much the model may change your picture. Low keeps it close to the original; high changes more.",
  style: "A preset look applied to the result.",
  input_fidelity: "How closely the result keeps the details of your picture, faces above all. High keeps more.",
  quality: "How much effort goes into the picture. Higher looks better but costs more and takes longer.",

  // size, shape, length
  size: "The size and shape of the result. Bigger = more detail, often a higher price.",
  resolution: "How sharp the result is (480p to 4K). Higher = more detail, slower and usually pricier; an \"upscale\" is made smaller, then enlarged.",
  aspect_ratio: "The shape of the result: 9:16 tall for Reels and Stories, 1:1 square, 16:9 wide. Auto or Adaptive follows your picture.",
  duration: "How many seconds the video lasts. Longer videos cost more.",
  fps: "Frames per second: how smooth the motion looks. Higher = smoother movement. Best: the default.",
  frame_count: "Only for a GIF: how many frames it has. More frames = smoother, but cost more.",
  frame_duration_ms: "Only for a GIF: how long each frame shows, in milliseconds. Lower = a faster animation.",
  draft: "Makes a quick, cheaper 480p preview instead of the full video. A good draft can be finished at 1080p later.",

  // the file
  output_format: "The file type you get back. It does not change what is in it: PNG (and MOV for videos) keep the most detail, JPEG and MP4 are smaller.",
  output_compression: "How much a JPEG or WebP file is squeezed. Higher = better quality, bigger file.",
  background: "Whether the picture can have a see-through background. Transparent cuts out the subject; Auto lets the model decide.",
  bitrate_mode: "How much data the video file keeps. High = crisper and a bigger file; what is in the video stays the same.",
  dynamic_range: "HDR = richer light and colour (only at 1080p or 4K, and it costs extra); SDR = the normal look that plays everywhere. Best: SDR.",
  return_last_frame: "Also gives you the video's last frame as a picture, handy to start the next video from it.",
  watermark: "Puts the provider's small mark on the result. Best: Off.",

  // sound
  audio: "Adds sound made for the video: voices, effects, background noise. Off = a silent video.",
  bgm: "Adds background music to the video.",
  voice_ids: "Kling voices for the people who speak in the video (up to 3). Name them in the prompt as @voice_1, @voice_2.",

  // what the model may look up, what it refuses
  enable_web_search: "The model looks things up on the web first (news, weather, real places). Only helps for real-world facts. Best: Off for character pictures.",
  enable_image_search: "The model uses pictures found on Google as extra reference. Only helps for real places or things. Best: Off for character pictures.",
  moderation: "How strictly the provider checks the request for content it does not allow. Low blocks less.",
  safety_tolerance: "How strict the content filter is: lower numbers block more, higher numbers allow more.",
  enable_safety_checker: "Checks the result for content the provider does not allow and blocks it.",

  // video moves and shots
  camera_fixed: "Keeps the camera still; only the subject moves.",
  loop: "Makes the video end where it starts, so it plays on repeat smoothly.",
  multi_shot: "Splits the video into several shots (cuts) instead of one take.",
  shot_type: "How the shots are split: Customize = you write one prompt per shot; Intelligence = the model splits your prompt itself.",
  multi_prompt: "One prompt per shot, used when Multi-shot is on.",
  elements: "Saved subjects (a person or an object) the video must keep looking the same.",

  // the files the model works from
  prompt: "What you want to see, in words.",
  text: "The words to be spoken.",
  image: "The picture the model starts from.",
  images: "The pictures the model works from.",
  last_image: "The picture the video ends on. The model moves from the first picture to this one.",
  reference_images: "Pictures that show what to keep: a face, an outfit, a style or a place.",
  reference_videos: "Videos that show what to copy: a motion or a camera move, or the clip to edit or extend.",
  reference_audios: "Sound clips for the video to use, like a voice or music.",
  refers: "Pictures, videos and sounds the video takes from: a face, a motion, a voice.",
  video: "The video the model works from.",
  video_clips: "The video clip the model takes from.",
  audio_url: "The sound clip the model uses; in a talking video, the voice the lips follow.",
  mask: "Marks the area to change; everything else stays as it is.",
  markup: "A drawing over your picture (circles, notes) that shows what to change.",
};

/** other names → their glossary entry */
export const ALIASES: Record<string, string> = {
  num_images: "n",
  number_of_images: "n",
  batch_size: "n",
  num_outputs: "n",
  enable_prompt_expansion: "prompt_expansion",
  prompt_optimizer: "prompt_expansion",
  enhance_prompt: "prompt_expansion",
  prompt_extend: "prompt_expansion",
  prompt_enhancer: "prompt_expansion",
  prompt_optimization_mode: "prompt_expansion_mode",
  cfg: "guidance_scale",
  cfg_scale: "guidance_scale",
  guidance: "guidance_scale",
  steps: "num_inference_steps",
  num_steps: "num_inference_steps",
  denoise: "strength",
  denoising_strength: "strength",
  ratio: "aspect_ratio",
  output_resolution: "resolution",
  generate_audio: "audio",
  enable_audio: "audio",
  sound: "audio",
  safety_checker: "enable_safety_checker",
  web_search: "enable_web_search",
  image_search: "enable_image_search",
  end_image: "last_image",
  end_frame: "last_image",
  last_frame: "last_image",
  last_frame_image: "last_image",
  start_image: "image",
  start_frame: "image",
  first_frame: "image",
  first_frame_image: "image",
  image_url: "image",
  image_urls: "images",
  reference_image_urls: "reference_images",
  video_url: "video",
};

/** "Num Images", "num-images", "numImages" → "num_images" */
export function helpKey(name: string): string {
  return name
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** the glossary entry a name resolves to (itself or through an alias), or null */
export function glossaryKey(name: string): string | null {
  const k = helpKey(name);
  if (k in GLOSSARY) return k;
  const a = ALIASES[k];
  return a && a in GLOSSARY ? a : null;
}

/** a schema description cut to its first two sentences (≤ 220 characters) */
export function shortDescription(description: string | null | undefined): string {
  const d = (description ?? "").replace(/\s+/g, " ").trim();
  if (!d) return "";
  // a sentence ends at . ! ? before a space and a capital (not inside 2.0x, e.g., [0, 1])
  const sentences = d.split(/(?<=[.!?])\s+(?=[A-Z"'(])/);
  let out = "";
  for (const s of sentences.slice(0, 2)) {
    const next = (out ? `${out} ` : "") + s.trim();
    if (out && next.length > 220) break;
    out = next;
  }
  return out.length > 220 ? `${out.slice(0, 217).trimEnd()}…` : out;
}

/** the help for one setting: the glossary's, else the schema's own description, else null (no cue) */
export function settingHelp(name: string, description?: string | null): SettingHelp | null {
  const k = glossaryKey(name);
  if (k) return { text: GLOSSARY[k], from: "glossary" };
  const d = shortDescription(description);
  return d ? { text: d, from: "schema" } : null;
}
