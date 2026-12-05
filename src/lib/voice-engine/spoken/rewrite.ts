// "Say it like she would out loud": a line WRITTEN for a voice note is rewritten the way it would be SAID before it
// goes to the voice. Measured with an audio judge (0 = synthetic, 100 = human; v3 Natural + bedroom effect): written
// line 18/100, same words punctuated and tagged 43/100, line REWRITTEN as it would be said 95/100 (one judge, too
// generous; the direction was confirmed by ear).
//
// Chain of the reference setup:
//   1. PRIMARY model (a Claude Sonnet model in the reference setup), the prompt below;
//   2. BACKUP when the primary cannot answer (limit, outage, timeout, missing, unusable answer): Gemini Flash with the
//      exact same prompt — temperature 0.7, max_tokens 3000, strict json_schema output, 20 s timeout, 2 attempts;
//   3. both failing: SpokenUnavailableError — NO audio is made, nothing is sent to the voice engine (zero credit).
//      Never a fallback to the written line.
// The result says who wrote the script (`by`), kept with the audio (`spokenBy`).
//
// SCENE (CRM lib/voice-spoken.ts:19-23, Beta tab, Adam 23/11/2026: "the effects must adapt to the situation"): with
// `sceneChoices`, the same call also picks the effects of where she is (`scene`, validated by src/spoken/scene.ts:
// offered ids only). `spokenScene` = scene only (same task, `scene_only`), for a rewrite turned off. Without
// `sceneChoices`: input, backup schema and result unchanged (`scene` = null).
//
// Parity with CRM prod (05/12/2026): SPOKEN_SYSTEM, the user message, the task input and the schemas below are those
// of CRM lib/voice-spoken-core.ts / lib/voice-spoken.ts, whose source of truth is the Claude gateway task
// `voice_spoken` (claude-gateway/gateway/tasks/voice_spoken/instructions.md + schema.json). The primary call carries
// the task (`req.task`): a gateway ChatModel (src/llm/claude-gateway.ts) sends it as is, an OpenAI-compatible one
// uses `system` + `user` (what the CRM's backup sends).
import { ChatModelError, type ChatModel } from "../ports";
import { parseJsonAnswer } from "../llm/openai-compatible";
import { checkSpokenScene, type SceneChoices } from "./scene";
import type { AudioEffects } from "../effects/ambience";

/** Same limit as the text of a library phrase. */
export const MAX_SPOKEN_CHARS = 1500;

export interface SpokenInput {
  /** Text ready for the voice: speakableText(line.text, creatorName). */
  text: string;
  family: string;
  situation: string | null;
  /** Scene "Auto (from the situation)": ids offered to the AI for the scene (src/spoken/scene.ts). Absent = no scene
   *  asked, task input unchanged. CRM lib/voice-spoken-core.ts:23-25. */
  sceneChoices?: SceneChoices | null;
  /** Scene only, no rewrite (rewrite turned off): `script` comes back = `text`. CRM :26-27. */
  sceneOnly?: boolean;
}

/** Input of the `voice_spoken` task: the line, its family, its situation (null when none); with a scene asked, the
 *  offered choices (`scene_choices`) and `scene_only`. CRM lib/voice-spoken-core.ts:32-38. */
export interface SpokenTaskInput { text: string; family: string; situation: string | null; scene_choices?: SceneChoices; scene_only?: true }
export function spokenTaskInput(input: SpokenInput): SpokenTaskInput {
  return {
    text: input.text, family: input.family, situation: input.situation?.trim() || null,
    ...(input.sceneChoices ? { scene_choices: input.sceneChoices, ...(input.sceneOnly ? { scene_only: true as const } : {}) } : {}),
  };
}

/** Validates the returned `script`. null = unusable (one line, not empty, capped length). */
export function checkSpokenScript(script: unknown, original: string): string | null {
  if (typeof script !== "string") return null;
  const out = script.trim();
  if (!out) return null;
  if (/[\r\n]/.test(out)) return null;
  if (out.length > original.trim().length * 2 + 80) return null;
  if (out.length > MAX_SPOKEN_CHARS) return null;
  return out;
}

/** Who wrote the spoken script: the primary model or the backup. */
export type SpokenBy = "primary" | "backup";

/** The measured prompt, word for word (do not edit it alone: it is part of the reference setup). Copy of CRM
 *  lib/voice-spoken-core.ts:58-76 `SPOKEN_SYSTEM` ("the rules of the gateway task `voice_spoken`, word for word,
 *  without the gateway's own wrapping: <data> block, last line on `script`"), Scene block included. */
export const SPOKEN_SYSTEM = `You are a voice director and dialogue writer. Below is a line WRITTEN for a voice note that a young woman (early twenties, casual, playful) sends to a fan in a private chat. It will be spoken by ElevenLabs Eleven v3 text-to-speech with her cloned voice.
The written line sounds like text. Rewrite it the way she would actually SAY it out loud, spontaneously, holding her phone: spoken syntax, not written syntax.
Rules:
1. Keep the same meaning, the same intent and about the same length (a voice note of 3 to 10 seconds). Keep her key words. Same language. Never add a new idea, a name, a price or a promise.
2. Make it oral: natural contractions and spoken fillers where a real girl would put them ("like", "I mean", "okay so", "um", "you know") (in French: "bah", "genre", "du coup", "enfin", "tu vois", "j'sais pas"), a restart or a small self-correction if it fits, a thought that trails off. No acronyms she would have to spell. Do not overdo it: one or two oral touches, it must stay easy to understand.
3. Delivery: add Eleven v3 audio tags in square brackets, in English, right before the words they apply to. Use mostly: [laughs] [giggles] [sighs] [exhales] [gasps] [whispers] [softly] [teasing] [playfully] [flirty] [excited] [happy] [sad] [surprised] [curious] [sarcastic] [seductive] [breathy] [hesitant] [pause]. Sparse: 1 to 3 tags for the whole line.
4. Rhythm: punctuate the way it is SPOKEN: commas where she breathes, "…" for a real hesitation, "?" for a question, a stretched word ("heyyy", "sooo"), one stressed word in CAPITALS at most.
Scene (only when \`scene_choices\` is given; otherwise "scene" is null): the voice note is played with sound effects so that it sounds recorded on her phone where she is. Choose them from what the line, the family and the situation say about WHERE she is while she talks:
- Use ONLY ids listed in \`scene_choices\` (\`noises\`, \`spaces\`, \`distances\`). "filter" is always "smartphone".
- "noises": 1 to 3 ids. The place first: ONE id of kind "scene", the label that best says where she is (in bed, getting ready, in the bath, cooking, on a bus, on the metro, at the office, at the mall, at the gym…); when two could fit, the more ordinary one. Then a background (kind "extra": TV, rain, people talking, neighbours…) or a one-off sound (kind "oneshot": a door as she comes in, a bag zipper) only if the line implies one.
- "space": the acoustics of that place (bedroom, living room, bathroom, kitchen, car, bus, train, café, mall, office, street, outside…). Null rather than a wrong room.
- "distance": null, unless the line says the phone is away from her ("medium" or "far").
- If she is going from one place to another while she talks (leaving the room, stepping outside, getting in the car), choose where she is while she says it, usually where she ends up.
- If nothing says where she is: her bedroom ("bed-night" and "bedroom"), her usual place. Never invent a place the line does not suggest.
- When \`scene_only\` is true, do not rewrite: "script" is \`text\` exactly as given; only the scene is chosen.
Return JSON only: {"script": "...", "scene": {"filter": "smartphone", "noises": ["..."], "space": "..." or null, "distance": "..." or null} or null}`;

/** User message: the same content as the task input. CRM lib/voice-spoken-core.ts:79-83 `spokenUserMessage`. */
export function spokenUserMessage(input: SpokenInput): string {
  const { text, family, situation, scene_choices: choices, scene_only: only } = spokenTaskInput(input);
  const base = `Family: ${family}\nSituation: ${situation ?? "-"}\nLine: ${text}`;
  return choices ? `${base}\nscene_choices: ${JSON.stringify(choices)}${only ? "\nscene_only: true" : ""}` : base;
}

export const SPOKEN_SCHEMA = { name: "spoken_script", schema: { type: "object", additionalProperties: false, required: ["script"], properties: { script: { type: "string" } } } };
/** Strict scene schema of the backup (strings only; "" or an unknown id = removed by the validation).
 *  CRM lib/voice-spoken.ts:63-67 `BACKUP_SCENE_SCHEMA`. */
export const SPOKEN_SCENE_SCHEMA = {
  type: "object", additionalProperties: false, required: ["filter", "noises", "space", "distance"],
  properties: { filter: { type: "string" }, noises: { type: "array", items: { type: "string" } }, space: { type: "string" }, distance: { type: "string" } },
};
/** Schema sent for a line: with a scene asked, `{script, scene}` (CRM lib/voice-spoken.ts:96-98), else `{script}`. */
export function spokenSchemaFor(input: SpokenInput) {
  return input.sceneChoices
    ? { name: "spoken_script", schema: { type: "object", additionalProperties: false, required: ["script", "scene"], properties: { script: { type: "string" }, scene: SPOKEN_SCENE_SCHEMA } } }
    : SPOKEN_SCHEMA;
}
/** Gateway task of the primary rewrite (CRM lib/voice-spoken.ts:55 `runTask(…, "voice_spoken", spokenTaskInput(input), "sonnet", …)`). */
export const SPOKEN_TASK = { name: "voice_spoken", model: "sonnet" } as const;

/** Call settings of the reference setup. */
export const SPOKEN_PRIMARY = { temperature: 0.7, maxTokens: 3000, timeoutMs: 65_000, attempts: 1 } as const;
export const SPOKEN_BACKUP = { temperature: 0.7, maxTokens: 3000, timeoutMs: 20_000, attempts: 2 } as const;

/** Message when the primary AND the backup failed (no audio, nothing sent to the voice engine). */
export const SPOKEN_UNAVAILABLE_MESSAGE = "The AI that rewrites the line is unavailable right now — try again later.";

export class SpokenUnavailableError extends Error {
  /** Failure code of the primary: rate_limited | timeout | unreachable | not_configured | failed | bad_answer. */
  code: string;
  constructor(code: string, detail: string) {
    super(detail);
    this.code = code;
  }
}

/** Failures of the primary that hand over to the backup: every one where it cannot answer (limit, disconnected,
 *  timeout, unreachable or missing gateway, unusable output). Not "busy": the CRM then fails without the backup.
 *  CRM lib/voice-spoken-core.ts:87-89 `SPOKEN_FALLBACK_CODES`. */
export const SPOKEN_FALLBACK_CODES: readonly string[] = ["rate_limited", "claude_disconnected", "timeout", "unreachable", "not_configured", "failed", "bad_answer"];

/** Failure code of an error (a ChatModelError's code, "bad_answer" for an unusable script, else "failed"). */
export function failureCode(err: unknown): string {
  if (err instanceof ChatModelError) return err.code ?? (err.status === 429 ? "rate_limited" : "failed");
  if ((err as { code?: unknown })?.code === "bad_answer") return "bad_answer";
  return "failed";
}

/** HTTP-like status for a failure code: limit → 429, timeout → 504, unusable → 502, the rest → 503. */
export function spokenFailureStatus(code: string): number {
  return code === "rate_limited" ? 429 : code === "timeout" ? 504 : code === "bad_answer" || code === "failed" ? 502 : 503;
}

/** An answer: the script (the text as given in "scene only") and the validated scene. CRM lib/voice-spoken.ts:40-45 `answerOf`. */
type Answer = { script: string; scene: AudioEffects | null };
function answerOf(data: { script?: unknown; scene?: unknown }, input: SpokenInput): Answer | null {
  const script = input.sceneOnly ? input.text : checkSpokenScript(data.script, input.text);
  if (!script) return null;
  return { script, scene: input.sceneChoices ? checkSpokenScene(data.scene, input.sceneChoices) : null };
}

async function once(model: ChatModel, input: SpokenInput, cfg: { temperature: number; maxTokens: number; timeoutMs: number }): Promise<Answer> {
  const raw = await model.complete({
    system: SPOKEN_SYSTEM, user: spokenUserMessage(input), schema: spokenSchemaFor(input), ...cfg,
    task: { name: SPOKEN_TASK.name, input: spokenTaskInput(input), model: SPOKEN_TASK.model },
  });
  const data = parseJsonAnswer<{ script?: unknown; scene?: unknown }>(raw);
  const answer = data ? answerOf(data, input) : null;
  if (!answer) throw Object.assign(new Error("empty, multi-line or too long script"), { code: "bad_answer" });
  return answer;
}

async function tryModel(model: ChatModel, input: SpokenInput, cfg: { temperature: number; maxTokens: number; timeoutMs: number; attempts: number }): Promise<Answer> {
  let last: unknown = new Error("no attempt");
  for (let i = 0; i < cfg.attempts; i++) {
    try { return await once(model, input, cfg); } catch (e) { last = e; }
  }
  throw last;
}

export interface SpokenResult {
  script: string; by: SpokenBy; model: string;
  /** Scene chosen (only with `sceneChoices`), already validated; null = nothing usable or not asked. */
  scene: AudioEffects | null;
}

/**
 * The spoken script of a line and who wrote it. Throws SpokenUnavailableError when neither the primary nor the
 * backup could write it: never a fallback to the written line.
 */
export async function spokenScript(input: SpokenInput, models: { primary: ChatModel | null; backup: ChatModel | null }): Promise<SpokenResult> {
  let firstErr: unknown = new ChatModelError("No primary model configured.", null, "not_configured");
  if (models.primary) {
    try {
      return { ...(await tryModel(models.primary, input, SPOKEN_PRIMARY)), by: "primary", model: models.primary.name };
    } catch (e) { firstErr = e; }
  }
  const code = failureCode(firstErr);
  // CRM lib/voice-spoken.ts:146-147: a gateway failure outside SPOKEN_FALLBACK_CODES (the gateway's only other code is
  // "busy") is thrown as is, without the backup (say() then answers 502 "failed", as the CRM route does). Any other
  // code of a host's own ChatModel still hands over to the backup (voice notes first, Adam 17/11).
  if (code === "busy" && !SPOKEN_FALLBACK_CODES.includes(code)) throw firstErr;
  if (models.backup) {
    try {
      return { ...(await tryModel(models.backup, input, SPOKEN_BACKUP)), by: "backup", model: models.backup.name };
    } catch (e2) {
      throw new SpokenUnavailableError(code, `Primary: ${(firstErr as Error).message} · Backup: ${(e2 as Error).message}`);
    }
  }
  throw new SpokenUnavailableError(code, `Primary: ${(firstErr as Error).message} · Backup: not configured`);
}

/** Scene only (rewrite turned off): same task with `scene_only`, same backup. Throws SpokenUnavailableError when both
 *  fail: the caller then takes Bedroom (audio never blocks). An answer without a scene is not a failure: scene null →
 *  Bedroom. CRM lib/voice-spoken.ts:175-181 `spokenScene`. */
export async function spokenScene(input: SpokenInput, models: { primary: ChatModel | null; backup: ChatModel | null }): Promise<{ scene: AudioEffects | null; by: SpokenBy }> {
  const r = await spokenScript({ ...input, sceneOnly: true }, models);
  return { scene: r.scene, by: r.by };
}
