// Wan 3.0 video settings — serve.py's _settings() in TypeScript, with the port contract's
// defaults (docs/WAN30_PORT.md): 480p (the proven runs; serve.py fell back to 1080p), length
// "auto" = the page's autoDuration(), ratio adaptive, audio on (rule 6: the sound is the clip's;
// since 2026-09-26 the user may switch it off — only an explicit `false` does),
// thinking off (Atlas: off without a file/link), and a seed only when the user set one.
// Pure and isomorphic: the Studio shows the same refusal /api/video would return.

import { TOTAL_MAX_SECONDS } from "./compose";
import { WanJobError, type WanRatio, type WanResolution, type WanSettings, type WanSettingsInput } from "./types";

export const WAN_RESOLUTIONS: readonly WanResolution[] = ["480p", "720p", "1080p"];
export const WAN_RATIOS: readonly WanRatio[] = ["adaptive", "9:16", "16:9", "1:1", "4:3", "3:4"];

const pick = <T extends string>(list: readonly T[], v: unknown, fallback: T): T =>
  (list as readonly unknown[]).includes(v) ? (v as T) : fallback;

/** Python's "%.1f": an exact tie (x.25 / x.75 — a double with x·4 odd) rounds to the even digit,
 *  where toFixed rounds it up (14.25 → "14.2", not "14.3"). */
function pyFixed1(x: number): string {
  const q = x * 4;
  return Number.isInteger(q) && Math.abs(q % 4) === 1 ? (Math.trunc(x * 10) / 10).toFixed(1) : x.toFixed(1);
}

/** The length "auto" means (wan30-replace.html's autoDuration): the clip's length rounded, capped
 *  so clip + video ≤ 30 s, at least 2 s; 5 s while the clip's length is unknown. */
export function wanAutoDuration(clipSeconds: number): number {
  if (!clipSeconds) return 5;
  return Math.max(2, Math.min(Math.round(clipSeconds), Math.floor(TOTAL_MAX_SECONDS - clipSeconds)));
}

/** The request's settings → what Atlas gets (spread into the generateVideo body). Throws
 *  WanJobError with serve.py's words for a length Wan cannot make. */
export function wanSettings(input: WanSettingsInput, clipSeconds: number): WanSettings {
  const d = input.duration;
  const duration = !d || d === "auto" ? wanAutoDuration(clipSeconds) : Math.trunc(Number(d)); // Python int()
  if (!(duration >= 2 && duration <= 30)) throw new WanJobError("The length must be between 2 and 30 seconds.");
  if (clipSeconds && duration + clipSeconds > TOTAL_MAX_SECONDS + 0.05) {
    throw new WanJobError(`The clip is ${pyFixed1(clipSeconds)} s, so the video can be at most `
      + `${Math.trunc(TOTAL_MAX_SECONDS - clipSeconds)} s: Wan takes 30 s in and out together.`);
  }
  const out: WanSettings = {
    resolution: pick(WAN_RESOLUTIONS, input.resolution, "480p"),
    duration,
    ratio: pick(WAN_RATIOS, input.ratio, "adaptive"),
    audio: input.audio !== false,
    enable_thinking: false,
  };
  // only when given: -1 / "" / null mean random, as in the page; a numeric string still counts
  const seed = input.seed === null || input.seed === undefined || String(input.seed).trim() === "" ? NaN : Number(input.seed);
  if (Number.isFinite(seed) && seed >= 0) out.seed = Math.trunc(seed);
  return out;
}
