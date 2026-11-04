// The system workflow "Video · Wan 3.0", version 4 — ONE GEMINI CALL (slice V1, 2026-10-14 — Daniel: "can you replace
// the Video · Wan 3.0 with Wan one call and just remove the system one please"). The definition is his saved workflow
// "Wan 3.0 · one call" (admin account, version 32, 2026-10-12): the clip and the faces read by Gemini 3.8 Flash in ONE
// call (who is who); the body sizes are INPUTS, not a second call — `sizes` ("use sizes" with bust / waist / hips /
// butt, or "picture only" = no size words, the default: safe for every character) and the standard lines as switches
// (fitLine · naturalButt · clingyFabric · skinLine · handsLine → the extra instruction, verbatim). A run that starts
// with a character gets her saved look (characters.settings.body — src/lib/bodyLook.ts) unless the run gives the body
// itself. `instructions` steers the one analysis. The two-call version 3 (who is who + "Body sizes") is gone (git keeps
// it; old runs render from the steps stored on the run).
// RAW (2026-10-07, Daniel: "one call is one node"): every Gemini call is ONE `llm` step whose fields are the request,
// and every piece of logic around it is a `script` step whose code is in the open (./scripts/video/*.js, bundled into
// ./scripts.generated.ts). The texts are IMPORTED from src/lib/wan/** (Daniel's words, never retyped; the system prompt
// = the saved workflow's, byte for byte); the logic is the saved workflow's scripts (who-message, check-who, prompt and
// settings byte-identical to version 3's but for the instructions line; merge rewritten for the input sizes).
//   measure → who (character) → whoMessage → analysis "Who is who" (llm) → checkWho → merge (the sizes from the
//   inputs) → prompt → settings → video (model Wan 3.0); the analysis switch (`analyze`) gates the call and its scripts.
// EX2 (2026-10-25, version 5 — opus5-changes/2026-10-25-extras/BRIEFS.md "EX2"; Daniel: "in the character, there should
// be face, body, expressions, and like extra"): a person's picture per slot is ANY picture of hers (her full-sheet extra
// may be the face); her `extras` (ids of her extra pictures, on the character entry) go into the job as its first
// labelled references — the who step's `extrasAsProps` — before the run's own `props`, ≤ 6 together: to Wan an extra IS
// a prop (the PROP line carries its label; src/lib/wan/** untouched, the numbering as compose's uploads()).
import { MODELS } from "@/lib/llm-models";
import { BODY_DEFAULTS, BODY_SIZE_MODES, bodySizesOf } from "@/lib/bodyLook";
import { SCHEMA } from "@/lib/wan/analyze";
import { ANALYZE_PROMPT } from "@/lib/wan/templates";
import type { WorkflowDefinition } from "@/lib/workflows/types";
import { SCRIPTS } from "./scripts.generated";

const ANALYZE = "$inputs.analyze";

export const definition: WorkflowDefinition = {
  name: "Video · Wan 3.0 Prime",
  slug: "video",
  version: 5,
  description: "A clip, one to three characters (the picture per slot — any of hers — and her extras), optional outfit / background / props, notes — the clip and the faces read by Gemini 3.8 Flash in one call you can see and edit (who is who); the body sizes are inputs — the character's saved look, or picture only; scripts that check and merge the answer and assemble the Wan prompt from the app's templates, then one run of the Wan 3.0 Prime model.",
  inputs: [
    { key: "clip", type: "video", widget: "clip", label: "Clip", required: true, maxSeconds: 14 },
    {
      key: "characters", type: "list", item: "character", widget: "character", label: "People", required: true,
      roles: ["face", "body", "expressions"], note: "each entry: characterId · outfitId? · refAssets? (the picture per slot: any of hers) · extras? (hers; the first props)", minItems: 1, maxItems: 3,
    },
    { key: "backgroundId", type: "background", widget: "background", label: "Background", required: false, note: "empty = keep the clip's background" },
    { key: "props", type: "list", item: "image", widget: "misc", label: "Props", note: "labelled pictures; mentioned in the notes as @tokens (after her extras, ≤ 6 together)", maxItems: 6 },
    { key: "notes", type: "text", widget: "notes", label: "Notes · read by Gemini", maxLength: 2000 },
    { key: "extra", type: "text", widget: "extra", label: "Extra instruction", maxLength: 1000 },
    {
      key: "instructions", type: "text", widget: "notes", label: "Instructions for Gemini (this clip)", required: false, maxLength: 2000,
      note: "extra guidance for the one analysis call, e.g. 'the second girl stays; only the one in red is replaced'",
    },
    // the body (V1): the character's saved look prefills these (src/lib/bodyLook.ts); none saved = picture only
    {
      key: "sizes", type: "select", widget: "cycle", label: "Body sizes", options: [...BODY_SIZE_MODES], default: BODY_DEFAULTS.sizes,
      note: "picture only = no size words; the body comes from the body picture alone",
    },
    { key: "bust", type: "select", widget: "cells", label: "Bust", options: bodySizesOf("bust"), default: BODY_DEFAULTS.bust },
    { key: "waist", type: "select", widget: "cells", label: "Waist", options: bodySizesOf("waist"), default: BODY_DEFAULTS.waist },
    { key: "hips", type: "select", widget: "cells", label: "Hips", options: bodySizesOf("hips"), default: BODY_DEFAULTS.hips },
    {
      key: "butt", type: "select", widget: "cells", label: "Butt", options: bodySizesOf("butt"), default: BODY_DEFAULTS.butt,
      note: "big, not huge: huge gave the BBL look (VALENTINE #7, #8, #16)",
    },
    { key: "fitLine", type: "boolean", widget: "checkbox", label: "Outfit picture = design only", default: BODY_DEFAULTS.fitLine },
    { key: "naturalButt", type: "boolean", widget: "checkbox", label: "Butt natural, never exaggerated", default: BODY_DEFAULTS.naturalButt },
    { key: "clingyFabric", type: "boolean", widget: "checkbox", label: "Clingy / stretch outfit (no hip shelf)", default: BODY_DEFAULTS.clingyFabric },
    { key: "skinLine", type: "boolean", widget: "checkbox", label: "Smooth, clear skin", default: BODY_DEFAULTS.skinLine },
    { key: "handsLine", type: "boolean", widget: "checkbox", label: "Hands keep what they hold", default: BODY_DEFAULTS.handsLine, note: "only added when Gemini notes she holds something" },
    { key: "describe", type: "boolean", widget: "checkbox", label: "Describe the clip", default: false, note: "off unless set; the Run sheet prefills the character's saved setting" },
    { key: "analyze", type: "boolean", widget: "enhance", label: "Analyze the clip with Gemini", default: true, note: "one Gemini call · ≈ $0.01 · your key" },
    { key: "resolution", type: "select", widget: "cells", label: "Resolution", options: ["480p", "720p", "1080p"], default: "480p" },
    {
      key: "duration", type: "select", widget: "seconds", label: "Length", options: ["auto", 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14], default: "auto",
      note: "auto = the clip's length, capped at 14 s",
    },
    { key: "ratio", type: "select", widget: "cycle", label: "Ratio", options: ["adaptive", "9:16", "16:9", "1:1", "4:3", "3:4"], default: "adaptive" },
    { key: "audio", type: "boolean", widget: "cycle", label: "Sound", default: true },
    { key: "seed", type: "number", widget: "seed", label: "Seed", required: false },
    { key: "promptOverride", type: "text", widget: "prompt", label: "Prompt", required: false, note: "the hand-edited prompt; empty = the composed one", maxLength: 20000 },
  ],
  steps: [
    { key: "measure", kind: "measure", title: "Measure the clip", with: { video: "$inputs.clip", maxSeconds: 14 } },
    {
      key: "who", kind: "character", title: "Characters",
      with: {
        characters: "$inputs.characters", clip: "$inputs.clip", backgroundId: "$inputs.backgroundId", props: "$inputs.props",
        notes: "$inputs.notes", extra: "$inputs.extra", describe: "$inputs.describe", extrasAsProps: true,
      },
    },
    {
      key: "whoMessage", kind: "script", title: "Build the who-message",
      with: {
        code: SCRIPTS["video/who-message"],
        ports: {
          inputs: [{ key: "job", type: "job" }, { key: "seconds", type: "number", optional: true }, { key: "instructions", type: "text", optional: true }],
          outputs: [{ key: "parts", type: "json" }],
        },
        job: "$steps.who.outputs.job",
        seconds: "$steps.measure.outputs.seconds",
        instructions: "$inputs.instructions",
      },
      when: ANALYZE,
    },
    {
      key: "analysis", kind: "llm", title: "Who is who",
      with: {
        model: MODELS.wanAnalyze,
        system: ANALYZE_PROMPT,
        parts: "$steps.whoMessage.outputs.parts",
        temperature: 0.2,
        reasoning: true,
        response_format: { type: "json_schema", json_schema: { name: "wan_replace_analysis", strict: true, schema: SCHEMA } },
        usdOnRow: true,
      },
      when: ANALYZE,
      retry: { on: "transient", times: 1 }, // E1: once more on a timeout / an unreachable LLM / "Ran out of time" (never a refusal or a decline)
    },
    {
      key: "checkWho", kind: "script", title: "Check the answer",
      with: {
        code: SCRIPTS["video/check-who"],
        ports: {
          inputs: [{ key: "answer", type: "json" }, { key: "job", type: "job" }],
          outputs: [{ key: "analysis", type: "json" }, { key: "checks", type: "json" }, { key: "dropped", type: "json" }],
        },
        answer: "$steps.analysis.outputs.json",
        job: "$steps.who.outputs.job",
      },
      when: ANALYZE,
    },
    {
      key: "merge", kind: "script", title: "Merge the analysis",
      with: {
        code: SCRIPTS["video/merge"],
        ports: {
          inputs: [
            { key: "job", type: "job" },
            { key: "analysis", type: "json", optional: true },
            { key: "checks", type: "json", optional: true },
            { key: "dropped", type: "json", optional: true },
            { key: "whoUsd", type: "number", optional: true },
            { key: "model", type: "text", optional: true },
            { key: "sizes", type: "text", optional: true },
            { key: "bust", type: "text", optional: true },
            { key: "waist", type: "text", optional: true },
            { key: "hips", type: "text", optional: true },
            { key: "butt", type: "text", optional: true },
            { key: "fitLine", type: "boolean", optional: true },
            { key: "naturalButt", type: "boolean", optional: true },
            { key: "clingyFabric", type: "boolean", optional: true },
            { key: "skinLine", type: "boolean", optional: true },
            { key: "handsLine", type: "boolean", optional: true },
          ],
          outputs: [{ key: "job", type: "job" }, { key: "problems", type: "json" }, { key: "analysisUsd", type: "number" }, { key: "analysis", type: "json" }],
        },
        job: "$steps.who.outputs.job",
        analysis: "$steps.checkWho.outputs.analysis",
        checks: "$steps.checkWho.outputs.checks",
        dropped: "$steps.checkWho.outputs.dropped",
        whoUsd: "$steps.analysis.outputs.usd",
        model: "$steps.analysis.outputs.request.model",
        sizes: "$inputs.sizes",
        bust: "$inputs.bust",
        waist: "$inputs.waist",
        hips: "$inputs.hips",
        butt: "$inputs.butt",
        fitLine: "$inputs.fitLine",
        naturalButt: "$inputs.naturalButt",
        clingyFabric: "$inputs.clingyFabric",
        skinLine: "$inputs.skinLine",
        handsLine: "$inputs.handsLine",
      },
    },
    {
      key: "prompt", kind: "script", title: "Assemble the Wan prompt",
      with: {
        code: SCRIPTS["video/prompt"],
        ports: {
          inputs: [{ key: "job", type: "job" }, { key: "override", type: "text", optional: true }],
          outputs: [
            { key: "prompt", type: "text" }, { key: "promptWire", type: "text" }, { key: "composedPrompt", type: "text" },
            { key: "edited", type: "boolean" }, { key: "uploads", type: "json" }, { key: "refers", type: "json" },
          ],
        },
        job: "$steps.merge.outputs.job",
        override: "$inputs.promptOverride",
      },
    },
    {
      key: "settings", kind: "script", title: "Video settings",
      with: {
        code: SCRIPTS["video/settings"],
        ports: {
          inputs: [
            { key: "resolution", type: "text", optional: true },
            { key: "duration", type: "any", optional: true },
            { key: "ratio", type: "text", optional: true },
            { key: "audio", type: "boolean", optional: true },
            { key: "seed", type: "number", optional: true },
            { key: "clipSeconds", type: "number", optional: true },
          ],
          outputs: [{ key: "settings", type: "json" }],
        },
        resolution: "$inputs.resolution",
        duration: "$inputs.duration",
        ratio: "$inputs.ratio",
        audio: "$inputs.audio",
        seed: "$inputs.seed",
        clipSeconds: "$steps.measure.outputs.seconds",
      },
    },
    {
      key: "video", kind: "model", title: "Wan 3.0 Prime",
      with: {
        model: "alibaba/wan-3.0-prime/reference-to-video",
        prompt: "$steps.prompt.outputs.promptWire",
        refers: "$steps.prompt.outputs.refers",
        resolution: "$steps.settings.outputs.settings.resolution",
        duration: "$steps.settings.outputs.settings.duration",
        ratio: "$steps.settings.outputs.settings.ratio",
        audio: "$steps.settings.outputs.settings.audio",
        enable_thinking: false,
        seed: "$steps.settings.outputs.settings.seed",
        characterId: "$steps.who.outputs.characterId",
        characterIds: "$steps.who.outputs.characterIds",
        analysisUsd: "$steps.merge.outputs.analysisUsd",
        budget: { resolution: "$inputs.resolution", duration: 14 },
      },
      retry: { on: "transient", times: 1 }, // E1: once more on a timeout / an unreachable LLM / "Ran out of time" (never a refusal or a decline)
      timeoutS: 5400,
    },
  ],
  outputs: [
    { key: "video", from: "$steps.video.outputs.video" },
    { key: "prompt", from: "$steps.prompt.outputs.prompt" },
    { key: "analysis", from: "$steps.merge.outputs.analysis" },
  ],
};
