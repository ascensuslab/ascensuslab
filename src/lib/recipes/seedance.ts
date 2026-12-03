// Recipe · Video · Seedance 2.5 — a reel and one character (and her voice, optionally) → one Seedance 2.5 video in her
// own voice. The reel is watched, transcribed (twice, a third time when the two disagree) and described by Gemini —
// never sent to the video model; the director's brief and then the prompt are written by Gemini 3.7 Flash from the
// prompt writer's own texts (src/lib/seedance); the checks and the voice patches are scripts; then Seedance 2.5.
// A hand-written prompt (promptOverride) skips every writing step. The run's inputs are the built-in "seedance"
// definition's (src/lib/workflows/builtins/seedance.ts).
import {
  DESCRIBE_SYSTEM, LISTEN_SYSTEM, METAPROMPT_BRIEF, METAPROMPT_WRITE, OBSERVE_SYSTEM, SEEDANCE_GUIDE, TRANSCRIBE_SYSTEM,
} from "@/lib/seedance/texts.generated";
import {
  OBSERVE_SCHEMA, SEEDANCE_CLIP_MAX_SECONDS, SEEDANCE_LLM, SEEDANCE_MODEL, SEEDANCE_SAMPLING, TRANSCRIPT_SCHEMA,
} from "@/lib/workflows/builtins/seedance";
import briefCheck from "@/lib/workflows/builtins/scripts/seedance/brief-check.js";
import briefMessage from "@/lib/workflows/builtins/scripts/seedance/brief-message.js";
import checkPrompt from "@/lib/workflows/builtins/scripts/seedance/check.js";
import voicePatches from "@/lib/workflows/builtins/scripts/seedance/patches.js";
import planRun from "@/lib/workflows/builtins/scripts/seedance/plan.js";
import videoSettings from "@/lib/workflows/builtins/scripts/seedance/settings.js";
import transcriptAgree from "@/lib/workflows/builtins/scripts/seedance/transcript-agree.js";
import transcriptPick from "@/lib/workflows/builtins/scripts/seedance/transcript-pick.js";
import writeMessage from "@/lib/workflows/builtins/scripts/seedance/write-message.js";
import { get, on, type Obj } from "./fields";
import type { Recipe } from "./runtime";

/** what you change most */
export const SETTINGS = {
  /** the Gemini model of each call */
  llm: SEEDANCE_LLM,
  /** the writer's sampling (brief 0.3, prompt 0.7, seed 7; the repair turn seed + 1) */
  sampling: SEEDANCE_SAMPLING,
  /** the video model */
  videoModel: SEEDANCE_MODEL,
  /** the longest reel, seconds (Seedance's ceiling) */
  maxSeconds: SEEDANCE_CLIP_MAX_SECONDS,
} as const;

const format = (name: string, schema: Record<string, unknown>) => ({ type: "json_schema", json_schema: { name, strict: true, schema } });
const S = SETTINGS.maxSeconds;
const transcribe = (model: string, parts: unknown) => ({
  model, system: TRANSCRIBE_SYSTEM, parts, temperature: 0, reasoning: true, max_tokens: 8000,
  response_format: format("seedance_transcript", TRANSCRIPT_SCHEMA), maxSeconds: S,
});

export const seedance: Recipe = {
  slug: "seedance",
  name: "Video · Seedance 2.5",
  settings: SETTINGS,
  outline: { slug: "seedance", version: 2 },
  finals: ["video"],
  async run({ input, node, code, skip }) {
    const L = SETTINGS.llm;
    const measure = await node("measure", { video: input("clip"), maxSeconds: S });
    const who = await node("who", { characters: input("characters"), clip: input("clip") });

    const plan = await code("plan", planRun, {
      clip: input("clip"), seconds: measure.seconds, job: who.job, references: who.references,
      voice: input("voice"), override: input("promptOverride"), extras: who.extras,
    });
    const writing = on(plan.write);

    // ── the reel, read (each skipped with a hand-written prompt) ──
    let describe: Obj = {};
    let transcript: Obj = {};
    let observe: Obj = {};
    if (writing) {
      describe = await node("describe", { model: L.describe, system: DESCRIBE_SYSTEM, parts: plan.describeParts, temperature: 0.3, reasoning: true, maxSeconds: S });
      const a = await node("transcribeA", transcribe(L.transcribe, plan.transcribeParts));
      const b = await node("transcribeB", transcribe(L.verify, plan.transcribeParts));
      const agree = await code("transcriptAgree", transcriptAgree, { a: a.json, b: b.json });
      let tie: Obj = {};
      if (on(agree.needTiebreak)) tie = await node("transcribeTiebreak", transcribe(L.tiebreak, plan.transcribeParts));
      else await skip("transcribeTiebreak");
      transcript = await code("transcriptPick", transcriptPick, { a: a.json, b: b.json, tie: tie.json });
      observe = await node("observe", {
        model: L.observe, system: OBSERVE_SYSTEM, parts: plan.observeParts, temperature: 0, reasoning: false,
        response_format: format("seedance_worn", OBSERVE_SCHEMA), maxSeconds: S,
      });
    } else {
      for (const k of ["describe", "transcribeA", "transcribeB", "transcriptAgree", "transcribeTiebreak", "transcriptPick", "observe"]) await skip(k);
    }
    let listen: Obj = {};
    if (on(plan.listen)) {
      listen = await node("listen", { model: L.listen, system: LISTEN_SYSTEM, parts: plan.listenParts, temperature: 0, reasoning: true, max_tokens: 1500 });
    } else await skip("listen");

    // ── the director's brief, then the prompt ──
    let message: Obj = {};
    let brief: Obj = {};
    let repair: Obj = {};
    let writer: Obj = {};
    let written: Obj = {};
    if (writing) {
      message = await code("briefMessage", briefMessage, {
        contract: METAPROMPT_BRIEF, guide: SEEDANCE_GUIDE, assets: plan.assets,
        seconds: measure.seconds, width: measure.width, height: measure.height,
        description: describe.text, transcript: transcript.transcript,
        heard: listen.text, listenRequest: listen.request, worn: observe.json,
        notes: input("notes"), planNotes: plan.planNotes, extra: input("extra"),
        duration: input("duration"), ratio: input("ratio"), resolution: input("resolution"),
      });
      brief = await node("brief", {
        model: L.brief, system: message.system, parts: message.parts,
        temperature: SETTINGS.sampling.brief, seed: SETTINGS.sampling.seed, reasoning: true, maxSeconds: S,
      });
      const checked = await code("briefCheck", briefCheck, { answer: brief.text, context: message.context, parts: message.parts });
      if (on(checked.repair)) {
        repair = await node("briefRepair", {
          model: L.brief, system: message.system, parts: checked.repairParts,
          temperature: SETTINGS.sampling.brief, seed: SETTINGS.sampling.seed + 1, reasoning: true, maxSeconds: S,
        });
      } else await skip("briefRepair");
      writer = await code("writeMessage", writeMessage, {
        contract: METAPROMPT_WRITE, guide: SEEDANCE_GUIDE, context: message.context, answer: brief.text, repairAnswer: repair.text,
      });
      written = await node("write", {
        model: L.write, system: writer.system, parts: writer.parts,
        temperature: SETTINGS.sampling.write, seed: SETTINGS.sampling.seed, reasoning: true, maxSeconds: S,
      });
    } else {
      for (const k of ["briefMessage", "brief", "briefCheck", "briefRepair", "writeMessage", "write"]) await skip(k);
    }

    // ── her voice, the checks, the settings, the video ──
    const patches = await code("patches", voicePatches, {
      prompt: written.text, brief: writer.brief, hasVoice: plan.listen,
      heard: get(message.context, "audios", 0, "heard"), voiceMode: input("voiceMode"), language: input("language"),
      pronoun: plan.pronoun, speaker: plan.speaker, override: input("promptOverride"),
    });
    const check = await code("check", checkPrompt, {
      prompt: patches.prompt, plan: writer.plan, assets: plan.assets,
      duration: input("duration"), clipSeconds: measure.seconds, edited: patches.edited,
    });
    const settings = await code("settings", videoSettings, {
      checked: check.ok, assets: plan.assets, prompt: patches.promptWire, resolution: input("resolution"), duration: input("duration"),
      ratio: input("ratio"), clipSeconds: measure.seconds, planned: get(writer.plan, "duration"),
      voiceSeconds: get(message.context, "audios", 0, "seconds"),
    });
    const s = get(settings, "settings");

    const video = await node("video", {
      model: SETTINGS.videoModel,
      prompt: settings.prompt,
      reference_images: settings.images,
      reference_audios: settings.audios,
      duration: get(s, "duration"),
      resolution: get(s, "resolution"),
      ratio: get(s, "ratio"),
      generate_audio: get(s, "generate_audio"),
      watermark: get(s, "watermark"),
      output_format: get(s, "output_format"),
      characterId: who.characterId,
      characterIds: who.characterIds,
      budget: { resolution: input("resolution"), duration: S },
    });

    return {
      video: video.video ?? null,
      prompt: patches.prompt ?? null,
      brief: patches.brief ?? null,
      transcript: transcript.transcript ?? null,
    };
  },
};
