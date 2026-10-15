// Video · Seedance 2.5 — script step `settings` ("Video settings"): what Seedance 2.5 reference-to-video is sent
// (docs/SEEDANCE25_HANDOFF.md §3, the reference runs' api_params.json): the prompt (the patched one with the provider's
// citation grammar, or the hand-written one), the references in citation order — `reference_images` = the face sheet,
// the expressions / angle sheet, the body sheet, the outfit (the plan's order: @Image 1…4), `reference_audios` = the
// voice sample (@Audio 1) — and the parameters: the length (auto = the clip's, rounded; 4–30 s; the brief's plan length
// when the writer ran — the timeline was written for it), the resolution (480p / 720p / 1080p; 720p by default), the
// ratio (9:16 by default), sound on, no watermark, mp4. The clip is NEVER among them (§6 rule 2). A voice outside the
// 2–30 s Seedance takes is refused here, before the paid step. `checked` = the check step's ok: the video waits for the
// checks (a failed check fails the run before anything is paid). Bundled into ../../scripts.generated.ts.
export default (inputs) => {
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const RESOLUTIONS = ["480p", "720p", "1080p"];
  const RATIOS = ["16:9", "4:3", "1:1", "3:4", "9:16", "21:9", "adaptive"];
  const MIN_S = 4;
  const MAX_S = 30;
  const pyRound = (x) => {
    const f = Math.floor(x);
    const d = x - f;
    return d > 0.5 ? f + 1 : d < 0.5 ? f : f % 2 === 0 ? f : f + 1;
  };
  if (inputs.checked !== true) throw new Error("The prompt has not passed its checks.");
  const assets = isObj(inputs.assets) ? inputs.assets : null;
  if (!assets) throw new Error("The step needs `assets`: the plan step's files.");
  const prompt = typeof inputs.prompt === "string" ? inputs.prompt.trim() : "";
  if (!prompt) throw new Error("No prompt to send.");
  const clipSeconds = typeof inputs.clipSeconds === "number" && Number.isFinite(inputs.clipSeconds) ? inputs.clipSeconds : 0;
  const planned = typeof inputs.planned === "number" && Number.isInteger(inputs.planned) ? inputs.planned : null;
  const d = inputs.duration;
  let duration;
  if (planned !== null) duration = planned;
  else if (d === undefined || d === null || d === "" || d === "auto") duration = clipSeconds ? pyRound(clipSeconds) : 8;
  else duration = Math.trunc(Number(d));
  if (!Number.isFinite(duration)) throw new Error("The length must be auto or 4–30 seconds.");
  duration = Math.min(Math.max(duration, MIN_S), MAX_S);
  const voiceSeconds = typeof inputs.voiceSeconds === "number" ? inputs.voiceSeconds : 0;
  if (voiceSeconds && (voiceSeconds < 2 || voiceSeconds > 30)) throw new Error(`The voice sample is ${voiceSeconds.toFixed(1)} s; Seedance takes a voice of 2–30 s.`);
  const images = (Array.isArray(assets.images) ? assets.images : []).map((im) => im.url).filter(Boolean);
  const audios = isObj(assets.voice) && assets.voice.url ? [assets.voice.url] : null; // none = the field left out
  const settings = {
    resolution: RESOLUTIONS.includes(inputs.resolution) ? inputs.resolution : "720p",
    duration,
    ratio: RATIOS.includes(inputs.ratio) ? inputs.ratio : "9:16",
    generate_audio: true,
    watermark: false,
    output_format: "mp4",
  };
  return { settings, images, audios, prompt: prompt.replace(/@(Image|Video|Audio) (\d+)/g, "@$1$2") };
};
