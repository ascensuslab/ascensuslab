// An upscale row read on the client (BytePlus's video upscaler on the user's Atlas key — docs/UPSCALE.md): pure, no
// React. These lived beside the Studio's Upscale bar (its useUpscale hook) until the Studio was retired (Hairline U8,
// 2026-10-13 — HAIRLINE_PLAN D10); History, Costs and the goldens still read old and new upscale rows with them.
//   UPSCALE_MODE (generations.mode) · toUpscaleResolution (720p unless 1080p) · isUpscaleJob / upscaleOf
//   (params.upscale, read defensively) · upscaleUsdOf (the cost on the key: params.atlasUsd, else seconds × the rate).

import { UPSCALE_USD_PER_SECOND, type UpscaleResolution } from "@/lib/pricing";

/** the fixed frame rate (frame interpolation) */
export const UPSCALE_FPS = 60;
/** generations.mode of an upscale row */
export const UPSCALE_MODE = "upscale";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const toId = (v: unknown): string | null => (typeof v === "string" && UUID_RE.test(v) ? v.toLowerCase() : null);
export const toUpscaleResolution = (v: unknown): UpscaleResolution => (v === "1080p" ? "1080p" : "720p");

/** What an upscale was made with (params.upscale). */
export type UpscaleInfo = {
  engine: string;
  resolution: UpscaleResolution;
  fps: number;
  toolVersion: string;
  /** the source row (null = an uploaded clip) */
  sourceId: string | null;
  /** the source video (our storage) */
  sourceUrl: string;
  /** the source's length (s), when known */
  sourceSeconds: number | null;
  usdPerSecond: number;
};

type WithParams = { mode?: string | null; params?: Record<string, unknown> | null };

/** An upscale row: mode "upscale", or params.upscale (a row heard without its mode). */
export function isUpscaleJob(j: WithParams): boolean {
  return j.mode === UPSCALE_MODE || Object.keys(obj(j.params?.upscale)).length > 0;
}

/** An upscale's inputs (params.upscale read defensively), or null when the row is no upscale. */
export function upscaleOf(j: WithParams): UpscaleInfo | null {
  if (!isUpscaleJob(j)) return null;
  const u = obj(j.params?.upscale);
  const secs = num(u.sourceSeconds);
  return {
    engine: str(u.engine) || "byteplus",
    resolution: toUpscaleResolution(u.resolution),
    fps: num(u.fps) ?? UPSCALE_FPS,
    toolVersion: str(u.toolVersion) || "standard",
    sourceId: toId(u.sourceId),
    sourceUrl: str(u.sourceUrl),
    sourceSeconds: secs && secs > 0 ? secs : null,
    usdPerSecond: num(u.usdPerSecond) ?? UPSCALE_USD_PER_SECOND,
  };
}

/** An upscale's cost on the user's Atlas key: params.atlasUsd when the server stamped one, else
 *  sourceSeconds × usdPerSecond; null when neither is known. */
export function upscaleUsdOf(j: WithParams): number | null {
  const u = upscaleOf(j);
  if (!u) return null;
  const stamped = num(j.params?.atlasUsd);
  if (stamped && stamped > 0) return stamped;
  return u.sourceSeconds ? u.sourceSeconds * u.usdPerSecond : null;
}
