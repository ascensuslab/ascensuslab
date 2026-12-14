// Recipe · Seedance creative · prompt (SC1, 2026-12-12 — src/lib/seedanceCreative/model.ts): the owner's Creative Engine
// on the worker. plan (his slot planner + Neon's request) → write (Gemini 4 Neon watches the clip and sees every
// picture) → check (his normalizer + validator) → repair (Neon once more, only when the check failed — his autoRepair)
// → final. The run's outputs are the prompt and the check's report; it makes no video.
// ET2 (2026-12-13, the owner: "seedance prompt is fully written with neon right so we just have to add stuff that neon
// needs to take into consideration and the style"): the bar's Generate is ONE run of "Seedance creative"
// (seedanceCreativeVideo): the same write steps, then Seedance 2.5 Reference-to-video with Neon's prompt and @Image1..N
// in his manifest's order — stopped before Seedance (nothing paid there) when the prompt is empty or names a picture the
// bar has not. The write-only recipe stays for the runs made before.
import { isOwnStorageUrl } from "@/lib/media";
import {
  SC_NEON, SC_SLUG, SC_STEP, SC_VERSION, SC_VIDEO_MODEL, SC_VIDEO_SLUG, SC_VIDEO_VERSION, readScVideoParams, scCheckOf, scPlanOf, scRepairOf, scVideoStop,
} from "@/lib/seedanceCreative/model";
import type { AssetManifest, ValidationReport } from "@/lib/seedance/creativeEngine/types";
import type { Recipe, RecipeCtx } from "./runtime";

type Check = { prompt: string; ok: boolean; report: ValidationReport };
const isCheck = (v: unknown): v is Check => !!v && typeof v === "object" && typeof (v as Check).prompt === "string" && !!(v as Check).report;

/** the prompt the run gives: the repaired one when there was a repair, else the first (each with its report). Pure. */
export function scFinalOf(i: { first?: unknown; second?: unknown }): { prompt: string; ok: boolean; report: ValidationReport | null; repaired: boolean } {
  const got = isCheck(i.second) ? i.second : isCheck(i.first) ? i.first : null;
  return { prompt: got?.prompt ?? "", ok: got?.ok ?? false, report: got?.report ?? null, repaired: isCheck(i.second) };
}

/** the write steps, both recipes': plan → write → check → [repair] → final; the final prompt, its report, the manifest */
async function writePrompt({ input, node, code, skip }: Pick<RecipeCtx, "input" | "node" | "code" | "skip">): Promise<{ prompt: string; ok: boolean; report: ValidationReport | null; manifest: AssetManifest }> {
  const plan = await code(SC_STEP.plan, (i: { request?: unknown }) => scPlanOf(i, isOwnStorageUrl), { request: input("request") });
  const manifest = plan.manifest as AssetManifest;
  const first = await node(SC_STEP.write, plan.write);
  const check = await code(SC_STEP.check, scCheckOf, { text: first.text, manifest, wordRange: plan.wordRange });
  let second: Check | null = null;
  if (check.ok) await skip(SC_STEP.repair);
  else {
    const fixed = await node(SC_STEP.repair, scRepairOf(plan.write, check, manifest));
    second = scCheckOf({ text: fixed.text, manifest, wordRange: plan.wordRange });
  }
  const out = await code(SC_STEP.final, scFinalOf, { first: check, second, manifest, wordRange: plan.wordRange });
  return { prompt: out.prompt, ok: out.ok, report: out.report, manifest };
}

export const seedanceCreative: Recipe = {
  slug: SC_SLUG,
  name: "Seedance creative · prompt",
  settings: { neon: SC_NEON, reasoning: "medium", repairs: 1 },
  outline: { slug: SC_SLUG, version: SC_VERSION },
  finals: [],
  // LS1 (2026-12-12): Neon watches clips up to 120 s; the llm node re-encodes one over 8 MB to 720p before it goes, which
  // on the 0.5 vCPU default can outlast the encode's 180 s limit — 1 vCPU, as the swap video's re-encodes (RL1b)
  machine: "small-2x",
  async run(ctx) {
    const out = await writePrompt(ctx);
    return { prompt: out.prompt, ok: out.ok, report: out.report };
  },
};

/** ET2: the one press — Neon writes, the checker checks, Seedance makes the video */
export const seedanceCreativeVideo: Recipe = {
  slug: SC_VIDEO_SLUG,
  name: "Seedance creative",
  settings: { neon: SC_NEON, reasoning: "medium", repairs: 1, model: SC_VIDEO_MODEL },
  outline: { slug: SC_VIDEO_SLUG, version: SC_VIDEO_VERSION },
  finals: [SC_STEP.video],
  machine: "small-2x",
  async run(ctx) {
    // Seedance's settings read first: a bad one fails the run before Neon is paid
    const read = readScVideoParams(ctx.input("params"));
    if ("error" in read) throw new Error(read.error);
    const out = await writePrompt(ctx);
    const stop = scVideoStop(out);
    if (stop) throw new Error(stop);
    const video = await ctx.node(SC_STEP.video, {
      ...read.params,
      model: SC_VIDEO_MODEL,
      prompt: out.prompt,
      reference_images: out.manifest.images.map((im) => im.uri),
      // SC-1L: the added reference videos and sounds, in his manifest's order (the clip is never among them)
      ...(out.manifest.videos.length ? { reference_videos: out.manifest.videos.map((v) => v.uri) } : {}),
      ...(out.manifest.audios.length ? { reference_audios: out.manifest.audios.map((a) => a.uri) } : {}),
    });
    return { video: video.video ?? video.url ?? null, prompt: out.prompt };
  },
};
