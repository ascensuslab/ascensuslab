// The system workflow "Video · Wan 3.0", version 3 — RAW (2026-10-07, Daniel: "this specific prompt goes into Gemini
// with those specific input images/video and we get out a prompt"; "one call is one node … two calls, so two nodes").
// Every Gemini call is ONE `llm` step whose fields are the request (the system text, the message's parts in order, the
// model, the temperature, reasoning, the response format), and every piece of logic around a call is a `script` step
// whose code is in the open (./scripts/video/*.js, bundled into ./scripts.generated.ts). The texts are IMPORTED from the
// code the Video bar still runs (src/lib/wan/**: Daniel's words, never retyped); the logic is PORTED into the scripts
// (the builtins golden runs each against the original). The inputs are version 2's, key for key (the Run sheet and the
// presets depend on them); only the old switch's words changed (Daniel, 2026-10-07: its name is removed everywhere).
//   measure → who (character) → whoMessage → analysis "Who is who" (llm) → checkWho → bodyMessage → bodies "Body
//   sizes" (llm, only with a woman's body picture; a failure only drops the size words) → merge → prompt → settings →
//   video (model Wan 3.0); the analysis switch (`analyze`) gates the two calls and their scripts.
import { MODELS } from "@/lib/llm-models";
import { SCHEMA, bodySchema, bodySystem } from "@/lib/wan/analyze";
import { ANALYZE_PROMPT } from "@/lib/wan/templates";
import type { WorkflowDefinition } from "@/lib/workflows/types";
import { SCRIPTS } from "./scripts.generated";

const ANALYZE = "$inputs.analyze";

export const definition: WorkflowDefinition = {
  name: "Video · Wan 3.0",
  slug: "video",
  version: 3,
  description: "Today's Video bar, raw: a clip, one to three characters, optional outfit / background / props, notes — the clip and the pictures read by Gemini 3.8 Flash in two calls you can see and edit (who is who, the body sizes), scripts that check and merge the answers and assemble the Wan prompt from the app's templates, then one run of the Wan 3.0 model.",
  inputs: [
    { key: "clip", type: "video", widget: "clip", label: "Clip", required: true, maxSeconds: 14 },
    {
      key: "characters", type: "list", item: "character", widget: "character", label: "People", required: true,
      roles: ["face", "body", "expressions"], note: "each entry: characterId · outfitId? · the picked versions per role", minItems: 1, maxItems: 3,
    },
    { key: "backgroundId", type: "background", widget: "background", label: "Background", required: false, note: "empty = keep the clip's background" },
    { key: "props", type: "list", item: "image", widget: "misc", label: "Props", note: "labelled pictures; mentioned in the notes as @tokens", maxItems: 6 },
    { key: "notes", type: "text", widget: "notes", label: "Notes · read by Gemini", maxLength: 2000 },
    { key: "extra", type: "text", widget: "extra", label: "Extra instruction", maxLength: 1000 },
    { key: "describe", type: "boolean", widget: "checkbox", label: "Describe the clip", default: false, note: "off unless set; the Run sheet prefills the character's saved setting" },
    { key: "analyze", type: "boolean", widget: "enhance", label: "Analyze the clip with Gemini", default: true, note: "two Gemini calls · ≈ $0.01 · app" },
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
        notes: "$inputs.notes", extra: "$inputs.extra", describe: "$inputs.describe",
      },
    },
    {
      key: "whoMessage", kind: "script", title: "Build the who-message",
      with: {
        code: SCRIPTS["video/who-message"],
        ports: {
          inputs: [{ key: "job", type: "job" }, { key: "seconds", type: "number", optional: true }],
          outputs: [{ key: "parts", type: "json" }],
        },
        job: "$steps.who.outputs.job",
        seconds: "$steps.measure.outputs.seconds",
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
      key: "bodyMessage", kind: "script", title: "Build the body message",
      with: {
        code: SCRIPTS["video/body-message"],
        ports: {
          inputs: [{ key: "job", type: "job" }],
          outputs: [{ key: "parts", type: "json" }, { key: "want", type: "json" }, { key: "any", type: "boolean" }],
        },
        job: "$steps.who.outputs.job",
      },
      when: ANALYZE,
    },
    {
      key: "bodies", kind: "llm", title: "Body sizes",
      with: {
        model: MODELS.wanBody,
        system: bodySystem(),
        parts: "$steps.bodyMessage.outputs.parts",
        temperature: 0.1,
        reasoning: true,
        response_format: { type: "json_schema", json_schema: { name: "wan_body_sizes", strict: true, schema: bodySchema() } },
        usdOnRow: true,
      },
      when: "$steps.bodyMessage.outputs.any",
      retry: { on: "transient", times: 1 }, // E1: once more on a timeout / an unreachable LLM / "Ran out of time" (never a refusal or a decline)
      // a refusal or a failure costs only the size words (analyze.run_bodies): the merge says so
      onError: "skip",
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
            { key: "any", type: "boolean", optional: true },
            { key: "want", type: "json", optional: true },
            { key: "bodiesAnswer", type: "json", optional: true },
            { key: "whoUsd", type: "number", optional: true },
            { key: "bodiesUsd", type: "number", optional: true },
            { key: "model", type: "text", optional: true },
          ],
          outputs: [{ key: "job", type: "job" }, { key: "problems", type: "json" }, { key: "analysisUsd", type: "number" }, { key: "analysis", type: "json" }],
        },
        job: "$steps.who.outputs.job",
        analysis: "$steps.checkWho.outputs.analysis",
        checks: "$steps.checkWho.outputs.checks",
        dropped: "$steps.checkWho.outputs.dropped",
        any: "$steps.bodyMessage.outputs.any",
        want: "$steps.bodyMessage.outputs.want",
        bodiesAnswer: "$steps.bodies.outputs.json",
        whoUsd: "$steps.analysis.outputs.usd",
        bodiesUsd: "$steps.bodies.outputs.usd",
        model: "$steps.analysis.outputs.request.model",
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
      key: "video", kind: "model", title: "Wan 3.0",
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
