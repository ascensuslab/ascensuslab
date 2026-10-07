// Video · Wan 3.0 — script step `settings` ("Video settings"): the Run sheet's resolution / length / ratio / sound /
// seed + the measured clip → what Wan 3.0 is sent. Port contract defaults: 480p, length "auto" = the clip's length
// rounded (capped so clip + video ≤ 30 s, at least 2 s; 5 s while unknown), ratio adaptive, the clip's sound unless
// switched off, thinking off, a seed only when one is set. A length Wan cannot make is refused in serve.py's words.
// A port of src/lib/wan/settings.ts wanSettings() + wanAutoDuration(). Bundled into ../../scripts.generated.ts by
// `npm run workflows:scripts`.
export default (inputs) => {
  const TOTAL_MAX_SECONDS = 30; // clip + output together
  const RESOLUTIONS = ["480p", "720p", "1080p"];
  const RATIOS = ["adaptive", "9:16", "16:9", "1:1", "4:3", "3:4"];
  const pick = (list, v, fallback) => (list.includes(v) ? v : fallback);
  /** Python's "%.1f": an exact tie (x.25 / x.75) rounds to the even digit */
  const pyFixed1 = (x) => {
    const q = x * 4;
    return Number.isInteger(q) && Math.abs(q % 4) === 1 ? (Math.trunc(x * 10) / 10).toFixed(1) : x.toFixed(1);
  };
  const autoDuration = (clipSeconds) => {
    if (!clipSeconds) return 5;
    return Math.max(2, Math.min(Math.round(clipSeconds), Math.floor(TOTAL_MAX_SECONDS - clipSeconds)));
  };
  const given = {};
  for (const k of ["resolution", "duration", "ratio", "audio", "seed"]) if (inputs[k] !== undefined && inputs[k] !== null) given[k] = inputs[k];
  const clipSeconds = typeof inputs.clipSeconds === "number" && Number.isFinite(inputs.clipSeconds) ? inputs.clipSeconds : 0;

  const d = given.duration;
  const duration = !d || d === "auto" ? autoDuration(clipSeconds) : Math.trunc(Number(d)); // Python int()
  if (!(duration >= 2 && duration <= 30)) throw new Error("The length must be between 2 and 30 seconds.");
  if (clipSeconds && duration + clipSeconds > TOTAL_MAX_SECONDS + 0.05) {
    throw new Error(`The clip is ${pyFixed1(clipSeconds)} s, so the video can be at most `
      + `${Math.trunc(TOTAL_MAX_SECONDS - clipSeconds)} s: Wan takes 30 s in and out together.`);
  }
  const settings = {
    resolution: pick(RESOLUTIONS, given.resolution, "480p"),
    duration,
    ratio: pick(RATIOS, given.ratio, "adaptive"),
    audio: given.audio !== false,
    enable_thinking: false,
  };
  // only when given: -1 / "" / null mean random; a numeric string still counts
  const seed = given.seed === null || given.seed === undefined || String(given.seed).trim() === "" ? NaN : Number(given.seed);
  if (Number.isFinite(seed) && seed >= 0) settings.seed = Math.trunc(seed);
  return { settings };
};
