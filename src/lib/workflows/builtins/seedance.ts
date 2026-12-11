// The system workflow "Video · Seedance 2.5", version 1 (slice SD1, 2026-10-15 — Daniel: "implement this exact workflow
// into Realstagram just like we have Wan 3.0"; "we designed the workflow to be seamless, to be fast … just do it").
// The remake workflow of ~/Projects/REALSTAGRAM-AUTOMATION + the prompt writer of ~/Projects/SEEDANCE2.5 ("sdwriter"),
// as a system workflow (docs/SEEDANCE25_HANDOFF.md, docs/SEEDANCE25_PORT.md): ONE reel + ONE character (+ an outfit, +
// an optional voice sample) → a new video in which she does what the woman in the reel does, speaking the reel's lines
// in her own voice. The reel is NEVER sent to Seedance (handoff §6 rule 2): Gemini watches it, describes it (framing per
// beat, cuts, actions, setting), transcribes it (two models, a third only when they disagree) and says what she wears
// in it; it hears the voice sample; then the two-stage writer — the director's brief (stage A, JSON) and the prompt
// (stage B) — with the brief checks and ONE repair turn, the voice patches (remake.py), the structural checks, and one
// run of Seedance 2.5 reference-to-video with the references in citation order (face, expressions / angles, body,
// outfit, voice). Every Gemini call is ONE `llm` step whose fields are the request; every piece of logic is a `script`
// step whose code is in the open (./scripts/seedance/*.js, bundled into ./scripts.generated.ts); the prompts are DATA,
// verbatim (src/lib/seedance/sdwriter/*, the module src/lib/seedance/texts.generated.ts — `npm run seedance:texts`).
// RAW like the Wan built-in (builtins.ts): the definition is validated against the real registry when it loads.
//   measure → who (character) → plan → describe · transcribeA · transcribeB → transcriptAgree → [transcribeTiebreak]
//   → transcriptPick · observe · [listen] → briefMessage → brief → briefCheck → [briefRepair] → writeMessage → write →
//   patches → check → settings → video (model Seedance 2.5)
// `promptOverride` (a hand-written prompt) skips every call (the plan's `write` switch) and goes as written.
// EX2 (2026-10-25, version 2 — opus5-changes/2026-10-25-extras/BRIEFS.md "EX2"): the picture per slot is ANY picture of
// hers (her full-sheet extra may be the face); her `extras` (ids on the character entry → the who step's `extras`) are
// appended to the references after the outfit, each named by its label (the writer reads "what each asset is for" from
// the names), up to the model's own cap (SEEDANCE_MAX_IMAGES — the catalog schema's reference_images maxItems).
// The paid step is never retried (a lost answer can still be a billed job) — no `retry` on it.
import {
  DESCRIBE_SYSTEM, LISTEN_SYSTEM, METAPROMPT_BRIEF, METAPROMPT_WRITE, OBSERVE_SYSTEM, SEEDANCE_GUIDE, TRANSCRIBE_SYSTEM,
} from "@/lib/seedance/texts.generated";
import type { WorkflowDefinition } from "@/lib/workflows/types";
import { SCRIPTS } from "./scripts.generated";

/** the model ids of each call — sdwriter's own (providers.py: DEFAULT_ONE_CALL_MODEL for the perception, VERIFY_MODEL_DEFAULT
 *  and TIEBREAK_MODEL_DEFAULT for the transcript, DEFAULT_MODEL for the brief and the prompt; the automation's
 *  DESCRIBE_MODEL for what she wears) — the catalog's ids are the same strings */
export const SEEDANCE_LLM = {
  describe: "google/gemini-3.5-flash",
  transcribe: "google/gemini-3.5-flash",
  verify: "google/gemini-3.1-pro-preview",
  // MU1 (2026-12-11): OpenRouter dropped gemini-2.5-pro (sdwriter's TIEBREAK_MODEL_DEFAULT); the third reading now comes from
  // the app's default model, Gemini 3.8 Flash (reads audio + video, distinct from the two it settles)
  tiebreak: "google/gemini-3.8-flash",
  observe: "google/gemini-3.5-flash",
  listen: "google/gemini-3.5-flash",
  brief: "google/gemini-3.7-flash",
  write: "google/gemini-3.7-flash",
} as const;
export const SEEDANCE_MODEL = "bytedance/seedance-2.5/reference-to-video";
/** EX2: the reference pictures one run takes — the model's schema (`reference_images` maxItems 30; the builtins golden pins
 *  it to scripts/fixtures/models/schemas/bytedance-seedance-2.5-reference-to-video.json, the catalog's own) */
export const SEEDANCE_MAX_IMAGES = 30;
/** the longest reel (Seedance's 30 s ceiling — handoff §6 rule 11; a longer reel is trimmed to its first 30 s) */
export const SEEDANCE_CLIP_MAX_SECONDS = 30;
export const SEEDANCE_DURATIONS = Array.from({ length: 27 }, (_, i) => i + 4);
export const SEEDANCE_RESOLUTIONS = ["480p", "720p", "1080p"] as const;
export const SEEDANCE_RATIOS = ["9:16", "16:9", "4:3", "1:1", "3:4", "21:9", "adaptive"] as const;
/** the writer's sampling (sdwriter ui.DEFAULTS: temp_brief 0.3, temp_write 0.7, seed 7 — a repair turn seed + 1) */
export const SEEDANCE_SAMPLING = { brief: 0.3, write: 0.7, seed: 7 } as const;
/** the reference character profile's standing notes (characters/elena profile, the bikini sentence made general) */
export const SEEDANCE_NOTES =
  "The woman is the one in the pictures: her face from the face pictures, her body from the body turnaround. The clothes in the body picture are a body reference only and never appear. Copy the clip exactly: the same setting, camera, framing, action and timing; keep the clip's cuts if it has any, otherwise one continuous take. No music.";

/** transcribe_core.py ONE_CALL_SYSTEM's shape, as a strict schema (sdwriter asked for json_object; same fields) */
export const TRANSCRIPT_SCHEMA: Record<string, unknown> = {
  type: "object", additionalProperties: false, required: ["language", "speech", "turns"],
  properties: {
    language: { type: "string" },
    speech: { type: "boolean" },
    turns: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["speaker", "start", "end", "text", "who"],
        properties: { speaker: { type: "integer" }, start: { type: "number" }, end: { type: "number" }, text: { type: "string" }, who: { type: "string" } },
      },
    },
  },
};
/** wardrobe.py OBSERVE_SYSTEM's shape, as a strict schema */
export const OBSERVE_SCHEMA: Record<string, unknown> = {
  type: "object", additionalProperties: false, required: ["garments", "footwear", "accessories", "coverage", "action_uses"],
  properties: {
    garments: { type: "array", items: { type: "string" } },
    footwear: { type: "string" },
    accessories: { type: "array", items: { type: "string" } },
    coverage: { type: "string" },
    action_uses: { type: "string" },
  },
};
const format = (name: string, schema: Record<string, unknown>) => ({ type: "json_schema", json_schema: { name, strict: true, schema } });
const WRITE = "$steps.plan.outputs.write";
const TRANSIENT = { on: "transient", times: 1 } as const; // E1: once more on a timeout / an unreachable LLM (never a refusal)
const CLIP_S = SEEDANCE_CLIP_MAX_SECONDS;

export const definition: WorkflowDefinition = {
  name: "Video · Seedance 2.5",
  slug: "seedance",
  version: 2,
  description:
    "A reel, one character (the picture per slot — any of hers — and her extras), an outfit and an optional voice sample — the reel watched, transcribed and described by Gemini (never sent to the video model); the director's brief and the prompt written by Gemini 3.7 Flash from the prompt writer's own texts; the brief checks, the voice patches and the prompt checks as scripts you can read; then one run of Seedance 2.5 reference-to-video in her own voice.",
  inputs: [
    { key: "clip", type: "video", widget: "clip", label: "Clip", required: true, maxSeconds: CLIP_S },
    {
      key: "characters", type: "list", item: "character", widget: "character", label: "Character", required: true,
      roles: ["face", "body", "expressions"], note: "one entry: characterId · outfitId? · refAssets? (the picture per slot: any of hers) · extras? (hers; after the outfit)", minItems: 1, maxItems: 1,
    },
    { key: "voice", type: "audio", widget: "upload", label: "Voice sample", required: false, note: "2–30 s of her voice; empty = the writer describes a voice" },
    { key: "voiceMode", type: "select", widget: "cycle", label: "Voice", options: ["accent", "timbre"], default: "accent", note: "accent: timbre, accent and intonation · timbre: never its pacing" },
    { key: "notes", type: "text", widget: "notes", label: "Notes · read by the writer", maxLength: 2000, default: SEEDANCE_NOTES },
    { key: "extra", type: "text", widget: "extra", label: "Note for this clip", maxLength: 1000 },
    { key: "language", type: "text", widget: "text", label: "Her language", default: "English", maxLength: 40, note: "the language of the delivery rules" },
    { key: "resolution", type: "select", widget: "cells", label: "Resolution", options: [...SEEDANCE_RESOLUTIONS], default: "720p" },
    { key: "duration", type: "select", widget: "seconds", label: "Length", options: ["auto", ...SEEDANCE_DURATIONS], default: "auto", note: "auto = the clip's length, 4–30 s" },
    { key: "ratio", type: "select", widget: "cycle", label: "Ratio", options: [...SEEDANCE_RATIOS], default: "9:16" },
    { key: "promptOverride", type: "text", widget: "prompt", label: "Prompt", required: false, note: "the hand-edited prompt; empty = the written one", maxLength: 20000 },
  ],
  steps: [
    { key: "measure", kind: "measure", title: "Measure the clip", with: { video: "$inputs.clip", maxSeconds: CLIP_S } },
    { key: "who", kind: "character", title: "Character", with: { characters: "$inputs.characters", clip: "$inputs.clip" } },
    {
      key: "plan", kind: "script", title: "Plan the run",
      with: {
        code: SCRIPTS["seedance/plan"],
        ports: {
          inputs: [
            { key: "clip", type: "video" }, { key: "seconds", type: "number", optional: true }, { key: "job", type: "job" },
            { key: "references", type: "json", optional: true }, { key: "voice", type: "audio", optional: true }, { key: "override", type: "text", optional: true },
            { key: "extras", type: "json", optional: true },
          ],
          outputs: [
            { key: "write", type: "boolean" }, { key: "listen", type: "boolean" }, { key: "pronoun", type: "text" }, { key: "speaker", type: "text" },
            { key: "planNotes", type: "text" }, { key: "assets", type: "json" }, { key: "describeParts", type: "json" }, { key: "transcribeParts", type: "json" },
            { key: "observeParts", type: "json" }, { key: "listenParts", type: "json" },
          ],
        },
        clip: "$inputs.clip", seconds: "$steps.measure.outputs.seconds", job: "$steps.who.outputs.job", references: "$steps.who.outputs.references",
        voice: "$inputs.voice", override: "$inputs.promptOverride", extras: "$steps.who.outputs.extras",
      },
    },
    {
      key: "describe", kind: "llm", title: "Describe the clip · Gemini 3.5 Flash",
      with: { model: SEEDANCE_LLM.describe, system: DESCRIBE_SYSTEM, parts: "$steps.plan.outputs.describeParts", temperature: 0.3, reasoning: true, maxSeconds: CLIP_S },
      when: WRITE, retry: TRANSIENT,
    },
    {
      key: "transcribeA", kind: "llm", title: "Transcribe · Gemini 3.5 Flash",
      with: {
        model: SEEDANCE_LLM.transcribe, system: TRANSCRIBE_SYSTEM, parts: "$steps.plan.outputs.transcribeParts", temperature: 0, reasoning: true, max_tokens: 8000,
        response_format: format("seedance_transcript", TRANSCRIPT_SCHEMA), maxSeconds: CLIP_S,
      },
      when: WRITE, retry: TRANSIENT, onError: "skip",
    },
    {
      key: "transcribeB", kind: "llm", title: "Transcribe again · Gemini 3.1 Pro",
      with: {
        model: SEEDANCE_LLM.verify, system: TRANSCRIBE_SYSTEM, parts: "$steps.plan.outputs.transcribeParts", temperature: 0, reasoning: true, max_tokens: 8000,
        response_format: format("seedance_transcript", TRANSCRIPT_SCHEMA), maxSeconds: CLIP_S,
      },
      when: WRITE, retry: TRANSIENT, onError: "skip",
    },
    {
      key: "transcriptAgree", kind: "script", title: "Do the two transcripts agree?",
      with: {
        code: SCRIPTS["seedance/transcript-agree"],
        ports: { inputs: [{ key: "a", type: "json", optional: true }, { key: "b", type: "json", optional: true }], outputs: [{ key: "needTiebreak", type: "boolean" }, { key: "agree", type: "boolean" }, { key: "reason", type: "text" }] },
        a: "$steps.transcribeA.outputs.json", b: "$steps.transcribeB.outputs.json",
      },
      when: WRITE,
    },
    {
      key: "transcribeTiebreak", kind: "llm", title: "Transcribe, the tiebreak · Gemini 2.5 Pro",
      with: {
        model: SEEDANCE_LLM.tiebreak, system: TRANSCRIBE_SYSTEM, parts: "$steps.plan.outputs.transcribeParts", temperature: 0, reasoning: true, max_tokens: 8000,
        response_format: format("seedance_transcript", TRANSCRIPT_SCHEMA), maxSeconds: CLIP_S,
      },
      when: "$steps.transcriptAgree.outputs.needTiebreak", retry: TRANSIENT, onError: "skip",
    },
    {
      key: "transcriptPick", kind: "script", title: "Write the transcript",
      with: {
        code: SCRIPTS["seedance/transcript-pick"],
        ports: {
          inputs: [{ key: "a", type: "json", optional: true }, { key: "b", type: "json", optional: true }, { key: "tie", type: "json", optional: true }],
          outputs: [{ key: "transcript", type: "text" }, { key: "language", type: "text" }, { key: "speakers", type: "json" }, { key: "pick", type: "text" }, { key: "reason", type: "text" }],
        },
        a: "$steps.transcribeA.outputs.json", b: "$steps.transcribeB.outputs.json", tie: "$steps.transcribeTiebreak.outputs.json",
      },
      when: WRITE,
    },
    {
      key: "observe", kind: "llm", title: "What she wears in the clip · Gemini 3.5 Flash",
      with: {
        model: SEEDANCE_LLM.observe, system: OBSERVE_SYSTEM, parts: "$steps.plan.outputs.observeParts", temperature: 0, reasoning: false,
        response_format: format("seedance_worn", OBSERVE_SCHEMA), maxSeconds: CLIP_S,
      },
      when: WRITE, retry: TRANSIENT, onError: "skip",
    },
    {
      key: "listen", kind: "llm", title: "Listen to the voice · Gemini 3.5 Flash",
      with: { model: SEEDANCE_LLM.listen, system: LISTEN_SYSTEM, parts: "$steps.plan.outputs.listenParts", temperature: 0, reasoning: true, max_tokens: 1500 },
      when: "$steps.plan.outputs.listen", retry: TRANSIENT, onError: "skip",
    },
    {
      key: "briefMessage", kind: "script", title: "Build the director's message",
      with: {
        code: SCRIPTS["seedance/brief-message"],
        ports: {
          inputs: [
            { key: "contract", type: "text" }, { key: "guide", type: "text" }, { key: "assets", type: "json" },
            { key: "seconds", type: "number", optional: true }, { key: "width", type: "number", optional: true }, { key: "height", type: "number", optional: true },
            { key: "description", type: "text" }, { key: "transcript", type: "text" }, { key: "heard", type: "any", optional: true },
            { key: "listenRequest", type: "json", optional: true }, { key: "worn", type: "json", optional: true },
            { key: "notes", type: "text", optional: true }, { key: "planNotes", type: "text", optional: true }, { key: "extra", type: "text", optional: true },
            { key: "duration", type: "any", optional: true }, { key: "ratio", type: "text", optional: true }, { key: "resolution", type: "text", optional: true },
          ],
          outputs: [{ key: "system", type: "text" }, { key: "parts", type: "json" }, { key: "facts", type: "text" }, { key: "context", type: "json" }],
        },
        contract: METAPROMPT_BRIEF, guide: SEEDANCE_GUIDE, assets: "$steps.plan.outputs.assets",
        seconds: "$steps.measure.outputs.seconds", width: "$steps.measure.outputs.width", height: "$steps.measure.outputs.height",
        description: "$steps.describe.outputs.text", transcript: "$steps.transcriptPick.outputs.transcript",
        heard: "$steps.listen.outputs.text", listenRequest: "$steps.listen.outputs.request", worn: "$steps.observe.outputs.json",
        notes: "$inputs.notes", planNotes: "$steps.plan.outputs.planNotes", extra: "$inputs.extra",
        duration: "$inputs.duration", ratio: "$inputs.ratio", resolution: "$inputs.resolution",
      },
      when: WRITE,
    },
    {
      key: "brief", kind: "llm", title: "The director's brief · Gemini 3.7 Flash",
      with: {
        model: SEEDANCE_LLM.brief, system: "$steps.briefMessage.outputs.system", parts: "$steps.briefMessage.outputs.parts",
        temperature: SEEDANCE_SAMPLING.brief, seed: SEEDANCE_SAMPLING.seed, reasoning: true, maxSeconds: CLIP_S,
      },
      when: WRITE, retry: TRANSIENT,
    },
    {
      key: "briefCheck", kind: "script", title: "Check the brief",
      with: {
        code: SCRIPTS["seedance/brief-check"],
        ports: {
          inputs: [{ key: "answer", type: "text" }, { key: "context", type: "json" }, { key: "parts", type: "json" }],
          outputs: [{ key: "brief", type: "json" }, { key: "fails", type: "json" }, { key: "repair", type: "boolean" }, { key: "repairParts", type: "json" }, { key: "repairText", type: "text" }],
        },
        answer: "$steps.brief.outputs.text", context: "$steps.briefMessage.outputs.context", parts: "$steps.briefMessage.outputs.parts",
      },
      when: WRITE,
    },
    {
      key: "briefRepair", kind: "llm", title: "Repair the brief · Gemini 3.7 Flash",
      with: {
        model: SEEDANCE_LLM.brief, system: "$steps.briefMessage.outputs.system", parts: "$steps.briefCheck.outputs.repairParts",
        temperature: SEEDANCE_SAMPLING.brief, seed: SEEDANCE_SAMPLING.seed + 1, reasoning: true, maxSeconds: CLIP_S,
      },
      when: "$steps.briefCheck.outputs.repair", retry: TRANSIENT,
    },
    {
      key: "writeMessage", kind: "script", title: "Build the writer's message",
      with: {
        code: SCRIPTS["seedance/write-message"],
        ports: {
          inputs: [
            { key: "contract", type: "text" }, { key: "guide", type: "text" }, { key: "context", type: "json" },
            { key: "answer", type: "text" }, { key: "repairAnswer", type: "text", optional: true },
          ],
          outputs: [
            { key: "brief", type: "json" }, { key: "briefFails", type: "json" }, { key: "coerced", type: "json" }, { key: "repaired", type: "boolean" },
            { key: "system", type: "text" }, { key: "parts", type: "json" }, { key: "plan", type: "json" }, { key: "facts", type: "text" },
          ],
        },
        contract: METAPROMPT_WRITE, guide: SEEDANCE_GUIDE, context: "$steps.briefMessage.outputs.context",
        answer: "$steps.brief.outputs.text", repairAnswer: "$steps.briefRepair.outputs.text",
      },
      when: WRITE,
    },
    {
      key: "write", kind: "llm", title: "Write the prompt · Gemini 3.7 Flash",
      with: {
        model: SEEDANCE_LLM.write, system: "$steps.writeMessage.outputs.system", parts: "$steps.writeMessage.outputs.parts",
        temperature: SEEDANCE_SAMPLING.write, seed: SEEDANCE_SAMPLING.seed, reasoning: true, maxSeconds: CLIP_S,
      },
      when: WRITE, retry: TRANSIENT,
    },
    {
      key: "patches", kind: "script", title: "Voice patches",
      with: {
        code: SCRIPTS["seedance/patches"],
        ports: {
          inputs: [
            { key: "prompt", type: "text", optional: true }, { key: "brief", type: "json", optional: true }, { key: "hasVoice", type: "boolean", optional: true },
            { key: "heard", type: "json", optional: true }, { key: "voiceMode", type: "text", optional: true }, { key: "language", type: "text", optional: true },
            { key: "pronoun", type: "text", optional: true }, { key: "speaker", type: "text", optional: true }, { key: "override", type: "text", optional: true },
          ],
          outputs: [
            { key: "prompt", type: "text" }, { key: "promptWire", type: "text" }, { key: "brief", type: "json" }, { key: "changes", type: "json" },
            { key: "edited", type: "boolean" }, { key: "patched", type: "boolean" }, { key: "speaker", type: "text" }, { key: "accent", type: "text" },
          ],
        },
        prompt: "$steps.write.outputs.text", brief: "$steps.writeMessage.outputs.brief", hasVoice: "$steps.plan.outputs.listen",
        heard: "$steps.briefMessage.outputs.context.audios[0].heard", voiceMode: "$inputs.voiceMode", language: "$inputs.language",
        pronoun: "$steps.plan.outputs.pronoun", speaker: "$steps.plan.outputs.speaker", override: "$inputs.promptOverride",
      },
    },
    {
      key: "check", kind: "script", title: "Check the prompt",
      with: {
        code: SCRIPTS["seedance/check"],
        ports: {
          inputs: [
            { key: "prompt", type: "text" }, { key: "plan", type: "json", optional: true }, { key: "assets", type: "json", optional: true },
            { key: "duration", type: "any", optional: true }, { key: "clipSeconds", type: "number", optional: true }, { key: "edited", type: "boolean", optional: true },
          ],
          outputs: [{ key: "ok", type: "boolean" }, { key: "fails", type: "json" }, { key: "warnings", type: "json" }, { key: "words", type: "number" }],
        },
        prompt: "$steps.patches.outputs.prompt", plan: "$steps.writeMessage.outputs.plan", assets: "$steps.plan.outputs.assets",
        duration: "$inputs.duration", clipSeconds: "$steps.measure.outputs.seconds", edited: "$steps.patches.outputs.edited",
      },
    },
    {
      key: "settings", kind: "script", title: "Video settings",
      with: {
        code: SCRIPTS["seedance/settings"],
        ports: {
          inputs: [
            { key: "checked", type: "boolean" }, { key: "assets", type: "json" }, { key: "prompt", type: "text" }, { key: "resolution", type: "text", optional: true },
            { key: "duration", type: "any", optional: true }, { key: "ratio", type: "text", optional: true }, { key: "clipSeconds", type: "number", optional: true },
            { key: "planned", type: "number", optional: true }, { key: "voiceSeconds", type: "number", optional: true },
          ],
          outputs: [{ key: "settings", type: "json" }, { key: "images", type: "json" }, { key: "audios", type: "json" }, { key: "prompt", type: "text" }],
        },
        checked: "$steps.check.outputs.ok", assets: "$steps.plan.outputs.assets", prompt: "$steps.patches.outputs.promptWire", resolution: "$inputs.resolution", duration: "$inputs.duration",
        ratio: "$inputs.ratio", clipSeconds: "$steps.measure.outputs.seconds", planned: "$steps.writeMessage.outputs.plan.duration",
        voiceSeconds: "$steps.briefMessage.outputs.context.audios[0].seconds",
      },
    },
    {
      key: "video", kind: "model", title: "Seedance 2.5",
      with: {
        model: SEEDANCE_MODEL,
        prompt: "$steps.settings.outputs.prompt",
        reference_images: "$steps.settings.outputs.images",
        reference_audios: "$steps.settings.outputs.audios",
        duration: "$steps.settings.outputs.settings.duration",
        resolution: "$steps.settings.outputs.settings.resolution",
        ratio: "$steps.settings.outputs.settings.ratio",
        generate_audio: "$steps.settings.outputs.settings.generate_audio",
        watermark: "$steps.settings.outputs.settings.watermark",
        output_format: "$steps.settings.outputs.settings.output_format",
        characterId: "$steps.who.outputs.characterId",
        characterIds: "$steps.who.outputs.characterIds",
        budget: { resolution: "$inputs.resolution", duration: CLIP_S },
      },
      // NO retry: "never retry a submit" (handoff §3, docs/06 of the automation) — a lost answer can still be a billed job
      timeoutS: 5400,
    },
  ],
  outputs: [
    { key: "video", from: "$steps.video.outputs.video" },
    { key: "prompt", from: "$steps.patches.outputs.prompt" },
    { key: "brief", from: "$steps.patches.outputs.brief" },
    { key: "transcript", from: "$steps.transcriptPick.outputs.transcript" },
  ],
};
