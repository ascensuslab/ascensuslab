// The Studio engine menu's models and their variants (EV1, 2026-11-29): one row per model, its variants beside it. Pure —
// no React, no network; the picker (components/studio/play/EnginePicker.tsx) reads it for both Studios.
//
// A family's versions often repeat one model: "Nano Banana 2.1" is four versions (Edit, References, and the Dev build of
// each). Here those collapse into one `EngineModel` whose `variants` are the versions, and one of them is `preferred` (★):
// the best quality for the lowest price — the one a click on the model picks. Every variant stays pickable (Bartolic
// 2026-11-29: "keep all of them in studio but just mark which one is preferred with a star").
//   the model    — the version's id without its developer mark and its mode segment ("google/nano-banana-2/edit-developer"
//                  and "google/nano-banana-2/reference-to-image" → "google/nano-banana-2")
//   the ★        — a daily model (DAILY_MODELS: the team's own picks) when the model has one; else the Dev build where the
//                  Atlas check of 2026-11-29 found it makes the same output with the same settings for less
//                  (DEV_SAME_QUALITY), else the plain build; within that, the first mode (Edit before References)

import { DAILY_MODELS } from "@/lib/blueprints";
import type { VideoVersion } from "@/lib/models/videoPicker";

export type EngineModel = {
  key: string;
  /** the plain build's name ("Nano Banana 2.1", "Grok Imagine Image 2.0") */
  name: string;
  /** ★ first, then by mode (Edit, References, …), the plain build before its Dev build */
  variants: VideoVersion[];
  preferred: VideoVersion;
};

/** the models whose Dev build matches the plain one (same settings, same output, a lower price): the Atlas schemas and
 *  prices checked 2026-11-29 (project file atlas-proof/atlas-dev-vs-normal-report.html). GPT Image 2.5 Sunburst / Flare
 *  are left out on purpose: their Dev builds have no quality setting. A model not named here keeps its plain build ★. */
const DEV_SAME_QUALITY: readonly RegExp[] = [/^google\/nano-banana/, /^openai\/gpt-image-2$/, /^xai\/grok-imagine-image-2\.0$/];

const DAILY_IDS: ReadonlySet<string> = new Set([...DAILY_MODELS.image, ...DAILY_MODELS.video].map((m) => m.id));
const MODE_ORDER = ["Edit", "References", "Sequence", "Layers", "Blend", "Style transfer", "Remove background", "Product"];
/** a last path segment that names what the model does, not which model it is */
const MODE_SEGMENT = /^(?:edit|edit-sequential|image-edit|reference-to-(?:image|video)|layer-decomposition|image-to-image|image-to-video|blend|style-transfer|remove-background)$/;

export const isDevBuild = (v: Pick<VideoVersion, "id" | "entry">): boolean => v.entry.developer || /developer/.test(v.id);

/** "google/nano-banana-2/edit-developer" → "google/nano-banana-2" · "xai/grok-imagine-image-2.0-developer/edit" →
 *  "xai/grok-imagine-image-2.0" · "black-forest-labs/flux-kontext-dev" stays (its last segment is the model) */
export function modelKeyOf(id: string): string {
  const parts = id.replace(/-developer(?=\/|$)/g, "").split("/");
  if (parts.length > 1 && MODE_SEGMENT.test(parts[parts.length - 1])) parts.pop();
  return parts.join("/");
}

const modeRank = (v: VideoVersion): number => {
  const i = MODE_ORDER.indexOf(v.mode);
  return i < 0 ? MODE_ORDER.length : i;
};
const byMode = (a: VideoVersion, b: VideoVersion) => modeRank(a) - modeRank(b) || Number(isDevBuild(a)) - Number(isDevBuild(b));

function preferredOf(key: string, variants: VideoVersion[]): VideoVersion {
  const daily = variants.find((v) => DAILY_IDS.has(v.id));
  if (daily) return daily;
  const dev = DEV_SAME_QUALITY.some((re) => re.test(key));
  const pool = variants.filter((v) => isDevBuild(v) === dev);
  return [...(pool.length ? pool : variants)].sort(byMode)[0];
}

/** a family's versions as models, in the order their first version comes (the family's release order) */
export function modelsOf(versions: VideoVersion[]): EngineModel[] {
  const by = new Map<string, VideoVersion[]>();
  for (const v of versions) {
    const k = modelKeyOf(v.id);
    by.set(k, [...(by.get(k) ?? []), v]);
  }
  return [...by.entries()].map(([key, vs]) => {
    const preferred = preferredOf(key, vs);
    const plain = vs.find((v) => !isDevBuild(v));
    const name = plain?.name ?? vs[0].name.replace(/\s+Dev(?:eloper)?\b/, "");
    const rest = vs.filter((v) => v !== preferred).sort(byMode);
    return { key, name, variants: [preferred, ...rest], preferred };
  });
}

/** a variant's label inside its model: its mode, "· Dev" for the Dev build ("Edit", "References · Dev"); two variants
 *  that would read the same (MiniMax H3 Image Dev and Dev LoRA) keep their own names */
export function variantLabels(m: EngineModel): Map<string, string> {
  const base = (v: VideoVersion) => `${v.mode}${isDevBuild(v) ? " · Dev" : ""}`;
  const seen = new Map<string, number>();
  for (const v of m.variants) seen.set(base(v), (seen.get(base(v)) ?? 0) + 1);
  return new Map(m.variants.map((v) => [v.id, (seen.get(base(v)) ?? 0) > 1 ? v.name : base(v)] as const));
}

/** every ★ variant's id among these versions, for models with a choice (Search marks them too) */
export const preferredIds = (versions: VideoVersion[]): Set<string> =>
  new Set(modelsOf(versions).flatMap((m) => (m.variants.length > 1 ? [m.preferred.id] : [])));
