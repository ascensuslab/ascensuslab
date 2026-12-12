// Recipe · Seedance creative · prompt (SC1, 2026-12-12 — src/lib/seedanceCreative/model.ts): the owner's Creative Engine
// on the worker. plan (his slot planner + Neon's request) → write (Gemini 4 Neon watches the clip and sees every
// picture) → check (his normalizer + validator) → repair (Neon once more, only when the check failed — his autoRepair)
// → final. The run's outputs are the prompt and the check's report; it makes no video (the Studio's Generate does, as a
// plain Seedance 2.5 try with the prompt as the owner left it).
import { isOwnStorageUrl } from "@/lib/media";
import { SC_NEON, SC_SLUG, SC_STEP, SC_VERSION, scCheckOf, scPlanOf, scRepairOf } from "@/lib/seedanceCreative/model";
import type { AssetManifest, ValidationReport } from "@/lib/seedance/creativeEngine/types";
import type { Recipe } from "./runtime";

type Check = { prompt: string; ok: boolean; report: ValidationReport };
const isCheck = (v: unknown): v is Check => !!v && typeof v === "object" && typeof (v as Check).prompt === "string" && !!(v as Check).report;

/** the prompt the run gives: the repaired one when there was a repair, else the first (each with its report). Pure. */
export function scFinalOf(i: { first?: unknown; second?: unknown }): { prompt: string; ok: boolean; report: ValidationReport | null; repaired: boolean } {
  const got = isCheck(i.second) ? i.second : isCheck(i.first) ? i.first : null;
  return { prompt: got?.prompt ?? "", ok: got?.ok ?? false, report: got?.report ?? null, repaired: isCheck(i.second) };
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
  async run({ input, node, code, skip }) {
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
    return { prompt: out.prompt, ok: out.ok, report: out.report };
  },
};
