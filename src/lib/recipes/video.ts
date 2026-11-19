// Recipe · Video · Wan 3.0 Prime — a clip and one to three characters → one Wan 3.0 Prime video (docs/RECIPES.md).
// The steps, top to bottom: measure the clip · read the characters · (when "Analyze" is on) build the message, ask
// Gemini who is who, check the answer · merge it with the body settings · assemble the Wan prompt (src/lib/wan wording,
// golden-locked) · the video settings · Wan 3.0 Prime. The run's inputs are the built-in "video" definition's
// (src/lib/workflows/builtins/video.ts), so the Studio, the Run sheet and the connector send what they sent before.
//
// To change it: a model or a setting is one line below; a new step is one more `await step...` line plus its entry in
// the outline (the built-in definition, until the graph engine is removed).
import { MODELS } from "@/lib/llm-models";
import { SCHEMA } from "@/lib/wan/analyze";
import { ANALYZE_PROMPT } from "@/lib/wan/templates";
import checkWho from "@/lib/workflows/builtins/scripts/video/check-who.js";
import merge from "@/lib/workflows/builtins/scripts/video/merge.js";
import assemblePrompt from "@/lib/workflows/builtins/scripts/video/prompt.js";
import videoSettings from "@/lib/workflows/builtins/scripts/video/settings.js";
import whoMessage from "@/lib/workflows/builtins/scripts/video/who-message.js";
import type { Recipe } from "./runtime";

/** what you change most */
export const SETTINGS = {
  /** the model that reads the clip and the faces ("Who is who") */
  analyzeModel: MODELS.wanAnalyze,
  analyzeTemperature: 0.2,
  /** the video model */
  videoModel: "alibaba/wan-3.0-prime/reference-to-video",
  /** the longest clip the recipe takes, seconds */
  maxSeconds: 14,
} as const;

type Obj = Record<string, unknown>;
const get = (o: Obj | null | undefined, ...path: string[]): unknown => {
  let cur: unknown = o;
  for (const k of path) {
    if (!cur || typeof cur !== "object" || Array.isArray(cur)) return undefined;
    cur = (cur as Obj)[k];
  }
  return cur;
};
/** a switch as the graph's `when` read it: false / empty / "false" / 0 / [] = off */
const on = (v: unknown): boolean => {
  if (v === undefined || v === null) return false;
  if (typeof v === "boolean") return v;
  if (typeof v === "string") return v.trim() !== "" && v.trim().toLowerCase() !== "false";
  if (typeof v === "number") return v !== 0 && !Number.isNaN(v);
  if (Array.isArray(v)) return v.length > 0;
  return true;
};

export const video: Recipe = {
  slug: "video",
  name: "Video · Wan 3.0 Prime",
  outline: { slug: "video", version: 5 },
  async run({ input, node, code, skip }) {
    const measure = await node("measure", { video: input("clip"), maxSeconds: SETTINGS.maxSeconds });

    const who = await node("who", {
      characters: input("characters"), clip: input("clip"), backgroundId: input("backgroundId"), props: input("props"),
      notes: input("notes"), extra: input("extra"), describe: input("describe"), extrasAsProps: true,
    });

    let analysis: Obj | null = null;
    let checked: Obj | null = null;
    if (on(input("analyze"))) {
      const message = await code("whoMessage", whoMessage, { job: who.job, seconds: measure.seconds, instructions: input("instructions") });
      analysis = await node("analysis", {
        model: SETTINGS.analyzeModel,
        system: ANALYZE_PROMPT,
        parts: message.parts,
        temperature: SETTINGS.analyzeTemperature,
        reasoning: true,
        response_format: { type: "json_schema", json_schema: { name: "wan_replace_analysis", strict: true, schema: SCHEMA } },
        usdOnRow: true,
      });
      checked = await code("checkWho", checkWho, { answer: analysis.json, job: who.job });
    } else {
      await skip("whoMessage");
      await skip("analysis");
      await skip("checkWho");
    }

    const merged = await code("merge", merge, {
      job: who.job,
      analysis: checked?.analysis, checks: checked?.checks, dropped: checked?.dropped,
      whoUsd: analysis?.usd, model: get(analysis, "request", "model"),
      sizes: input("sizes"), bust: input("bust"), waist: input("waist"), hips: input("hips"), butt: input("butt"),
      fitLine: input("fitLine"), naturalButt: input("naturalButt"), clingyFabric: input("clingyFabric"),
      skinLine: input("skinLine"), handsLine: input("handsLine"),
    });

    const settings = await code("settings", videoSettings, {
      resolution: input("resolution"), duration: input("duration"), ratio: input("ratio"), audio: input("audio"),
      seed: input("seed"), clipSeconds: measure.seconds,
    });
    const s = (settings.settings ?? {}) as Obj;

    const prompt = await code("prompt", assemblePrompt, { job: merged.job, override: input("promptOverride") });

    const out = await node("video", {
      model: SETTINGS.videoModel,
      prompt: prompt.promptWire,
      refers: prompt.refers,
      resolution: s.resolution, duration: s.duration, ratio: s.ratio, audio: s.audio,
      enable_thinking: false,
      seed: s.seed,
      characterId: who.characterId,
      characterIds: who.characterIds,
      analysisUsd: merged.analysisUsd,
      budget: { resolution: input("resolution"), duration: SETTINGS.maxSeconds },
    });

    return { video: out.video ?? null, prompt: prompt.prompt ?? null, analysis: merged.analysis ?? null };
  },
};
