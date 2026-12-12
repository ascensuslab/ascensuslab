// VE1 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): the Voice engine's two nodes (its recipe
// src/lib/recipes/voiceEngine.ts). Their ElevenLabs / WaveSpeed part is done by the app (the signed
// /api/webhooks/voice-step — lib/voiceEngine/stepCall.ts: the voice keys live on Vercel, not on the worker); the node
// waits for it here, in the run's task.
//   voice    the reel's speech dubbed (ElevenLabs Dubbing v2, the speaker's own voice, at the bar's Speaker similarity)
//            or her line said (her CRM voice) → audio (an MP3 on our storage). Instant, free here (the agency's plan).
//   lipsync  LatentSync on WaveSpeed (TEMPORARY, until it is on Atlas): the audio onto the reel → the video, copied to our
//            storage and written as the step's generations row (completed), so the try reads like any model's.
import { isOwnStorageUrl } from "@/lib/media";
import { RUN_MODE } from "@/lib/models/types";
import { dubLanguageName } from "@/lib/dubbing/languages";
import { DUB_V2_NAME, LATENTSYNC_MODEL, lipInfo, readVoiceAsk, stepError } from "@/lib/voiceEngine/model";
import { StepCallError, callStep } from "@/lib/voiceEngine/stepCall";
import type { NodeDef, NodeInput, NodeStartResult } from "@/lib/workflows/types";

const F = (name: string, kind: NodeInput["kind"], label: string, more: Partial<NodeInput> = {}): NodeInput =>
  ({ name, label, description: label, kind, required: false, ...more }) as NodeInput;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const DUB_POLL_MS = 10_000;
const DUB_MAX_MS = 55 * 60_000;
const LIP_POLL_MS = 15_000;
const LIP_MAX_MS = 85 * 60_000;
/** a look that failed (a network blip) is tried again; this many in a row ends the step */
const MISSES_MAX = 6;

const failed = (error: string, transient = false): NodeStartResult => ({ ok: false, status: transient ? 502 : 400, error, ...(transient ? { transient: true } : {}) });
const why = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** look at a job until it is done: `look` answers { state }; a look that throws counts as a miss */
async function until<T extends { state: string; error?: string | null }>(look: () => Promise<T>, every: number, max: number): Promise<T> {
  const end = Date.now() + max;
  let misses = 0;
  for (;;) {
    await sleep(every);
    try {
      const r = await look();
      misses = 0;
      if (r.state !== "working") return r;
    } catch (e) {
      if (e instanceof StepCallError && !e.transient) throw e;
      if (++misses >= MISSES_MAX) throw e;
    }
    if (Date.now() > end) throw new Error("it took too long");
  }
}

type Look = { state: string; error?: string | null };

export const voiceNode: NodeDef = {
  kind: "voice",
  title: "Voice",
  description: "The reel's speech dubbed into another language in the speaker's own voice (ElevenLabs Dubbing v2), or her line in her voice.",
  paid: false,
  timeoutS: 3600,
  maxTimeoutS: 3600,
  retryable: false,
  inputs: [
    F("video", "upload", "The reel", { required: true, accept: "video" }),
    F("text", "text", "What she says", { nullable: true }),
    F("characterId", "text", "Character", { nullable: true }),
    F("target", "text", "Dub into", { nullable: true }),
    F("similarity", "integer", "Speaker similarity", { nullable: true, min: 0, max: 10 }),
    F("voiceId", "text", "Her voice", { nullable: true }),
    F("spoken", "boolean", "Rewrite out loud", { nullable: true }),
    F("place", "text", "Place", { nullable: true }),
    F("preset", "text", "Sound", { nullable: true }),
  ],
  outputs: [
    { key: "audio", type: "audio", description: "the voice, an MP3 on our storage" },
    { key: "dubbedVideo", type: "video", description: "unused since Dubbing v2 (it answers the audio only); always null" },
  ],
  estimate: () => ({ usd: 0, estimated: false, text: "the agency's ElevenLabs plan", paidBy: "none" }),
  start: async (ctx, w): Promise<NodeStartResult> => {
    const ask = readVoiceAsk(w, isOwnStorageUrl);
    if ("error" in ask) return failed(ask.error);
    if (ask.mode === "sayOn" && ask.characterId && ask.text) {
      try {
        const r = await callStep<{ audioUrl: string }>({ op: "say", userId: ctx.userId, characterId: ask.characterId, text: ask.text, voiceId: ask.voiceId, spoken: ask.spoken, place: ask.place, preset: ask.preset });
        return { ok: true, outputs: { audio: r.audioUrl, dubbedVideo: null } };
      } catch (e) {
        return failed(e instanceof StepCallError ? e.message : stepError("Her line", "ElevenLabs", why(e)), e instanceof StepCallError && e.transient);
      }
    }
    try {
      const { projectId, languageId } = await callStep<{ projectId: string; languageId: string }>({ op: "dubStart", userId: ctx.userId, video: ask.video, target: ask.target, similarity: ask.similarity, name: `Dubbing + Lip-sync · ${dubLanguageName(ask.target)} · run ${ctx.runId}` });
      const done = await until(() => callStep<Look & { audioUrl?: string }>({ op: "dubStatus", userId: ctx.userId, projectId, languageId, runId: ctx.runId }), DUB_POLL_MS, DUB_MAX_MS);
      if (done.state !== "done" || !done.audioUrl) return failed(stepError("Dub", DUB_V2_NAME, done.error ?? "it failed"));
      return { ok: true, outputs: { audio: done.audioUrl, dubbedVideo: null } };
    } catch (e) {
      return failed(e instanceof StepCallError ? e.message : stepError("Dub", DUB_V2_NAME, why(e)), e instanceof StepCallError && e.transient);
    }
  },
};

const LIP = lipInfo("latentsync");
const LIP_NAME = `${LIP.name} · ${LIP.via}`;

export const lipsyncNode: NodeDef = {
  kind: "lipsync",
  title: "Lip-sync · LatentSync",
  description: "LatentSync on WaveSpeed (temporary, until it is on Atlas): the voice onto the reel, the lips moved to it.",
  paid: true,
  timeoutS: 5400,
  maxTimeoutS: 5400,
  retryable: false,
  inputs: [
    F("video", "upload", "The reel", { required: true, accept: "video" }),
    F("audio", "upload", "The voice", { required: true, accept: "audio" }),
    F("characterId", "text", "Character", { nullable: true }),
  ],
  outputs: [
    { key: "video", type: "video", description: "the lip-synced reel" },
    { key: "url", type: "text", description: "the same" },
  ],
  estimate: () => ({ usd: 0, estimated: true, text: `≈ $${LIP.usdPerSecond}/s of video`, paidBy: "app" }),
  start: async (ctx, w): Promise<NodeStartResult> => {
    const video = typeof w.video === "string" ? w.video : "";
    const audio = typeof w.audio === "string" ? w.audio : "";
    if (!isOwnStorageUrl(video) || !isOwnStorageUrl(audio)) return failed(stepError("Lip-sync", LIP_NAME, "the reel and the voice must be on our storage"));
    let url: string;
    try {
      const { job } = await callStep<{ job: string }>({ op: "lipStart", userId: ctx.userId, video, audio });
      const done = await until(() => callStep<Look & { url?: string }>({ op: "lipStatus", userId: ctx.userId, job, runId: ctx.runId }), LIP_POLL_MS, LIP_MAX_MS);
      if (done.state !== "done" || !done.url) return failed(stepError("Lip-sync", LIP_NAME, done.error ?? "it failed"));
      url = done.url;
    } catch (e) {
      return failed(e instanceof StepCallError ? e.message : stepError("Lip-sync", LIP_NAME, why(e)), e instanceof StepCallError && e.transient);
    }
    // the step's row: the lip-synced reel, completed — the try, the Feed and the Lightbox read it like any model's
    const id = ctx.generationId(0);
    const at = new Date(ctx.now()).toISOString();
    const characterId = typeof w.characterId === "string" && w.characterId ? w.characterId : (ctx.characterId ?? null);
    const { error } = await ctx.admin.from("generations").insert({
      id,
      user_id: ctx.userId,
      status: "completed",
      endpoint: "wavespeed",
      model: LATENTSYNC_MODEL,
      mode: RUN_MODE,
      sampler_backend: "wavespeed",
      prompt: "Dubbing + Lip-sync · LatentSync",
      params: {
        ...ctx.extraParams,
        run: { model: LATENTSYNC_MODEL, name: LIP_NAME, kind: "video", task: "lipsync", inputs: { video, audio }, characterId },
        creditCost: 0,
      },
      image_urls: [url],
      completed_at: at,
      ...(characterId ? { character_id: characterId } : {}),
    });
    if (error && error.code !== "23505") return failed(stepError("Lip-sync", LIP_NAME, `the video was made but could not be saved (${error.message})`), true);
    return { ok: true, generationId: id };
  },
  onSettle: (rows) => {
    const r = rows[0];
    const url = r?.image_urls?.[0] ?? null;
    if (r?.status === "completed" && url) return { ok: true, outputs: { video: url, url } };
    return { ok: false, error: r?.error ?? stepError("Lip-sync", LIP_NAME, "it gave no video") };
  },
};
