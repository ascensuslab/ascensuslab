// VE1 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): the Voice engine's two nodes (its recipe
// src/lib/recipes/voiceEngine.ts). Their ElevenLabs / WaveSpeed part is done by the app (the signed
// /api/webhooks/voice-step — lib/voiceEngine/stepCall.ts: the voice keys live on Vercel, not on the worker); the node
// waits for it here, in the run's task — through the task's checkpointed wait (ctx.wait, wave 4 A3: the in-process
// timer it used counted as compute, and a long dub + lip-sync passed the task's 60-minute maxDuration, the paid result
// lost). Each node keeps the job it submitted on its step's row before its first wait (ctx.saveJob); a task that stops
// mid-wait is followed by one that looks at that same job (`resume`) — never a second submit.
// VE7 (2026-12-14, several reels at once): a start the provider refuses only for now (no slot free, nothing started —
// lib/voiceEngine/turn.ts) waits its turn the same way instead of failing (inTurn); the mark it keeps on the row says
// whether a paid start was being asked, so a task that stops there never asks for a second one.
// DF1 (2026-12-17, docs/changes/2026-12-17-dub-failure-df1.md): a dub that failed where ElevenLabs says the same reel
// could work when sent again (its error's `retryable`) is sent ONCE more as a new project (DUB_AGAIN_MAX); a failure
// that names the reel or the account is not — it fails with ElevenLabs' own reason (dubV2.ts reads the project's).
//   voice    the reel's speech dubbed (ElevenLabs Dubbing v2, the speaker's own voice, at the bar's Speaker similarity)
//            or her line said (her CRM voice) → audio (an MP3 on our storage). Instant, free here (the agency's plan).
//   lipsync  LatentSync on WaveSpeed (TEMPORARY, until it is on Atlas): the audio onto the reel → the video, copied to our
//            storage and written as the step's generations row (completed), so the try reads like any model's.
//            ELS1 (2026-12-22): or Eleven Lipsync (ElevenLabs, the agency's plan) when the run was made for it (`lip`).
//   depth    (HW2, 2026-12-12) Motion control's depth map: Depth Anything V3 video on WaveSpeed (TEMPORARY like
//            LatentSync: no video depth model on Atlas; the app's key, $0.005/s) — the clip as a grey depth video,
//            copied to our storage. An in-between step: its outputs only, no generations row.
import { isOwnStorageUrl } from "@/lib/media";
import { NO_ESTIMATE, RUN_MODE, type RunParams } from "@/lib/models/types";
import { dubLanguageName } from "@/lib/dubbing/languages";
import { DEFAULT_LIP, DUB_V2_NAME, dubInfo, isLipModel, lipInfo, lipNameOf, readVoiceAsk, stepError, type LipModel, type VoiceAsk } from "@/lib/voiceEngine/model";
import { StepCallError, callStep } from "@/lib/voiceEngine/stepCall";
import { SETTLED_MS, TURN_MAX_MS, againOf, turnDelayMs, turnOf, turnValue, type Turn } from "@/lib/voiceEngine/turn";
import { DEPTH_NAME } from "@/lib/voiceEngine/wavespeed";
import { isTaskStop, type NodeCtx, type NodeDef, type NodeInput, type NodeStartResult } from "@/lib/workflows/types";

const F = (name: string, kind: NodeInput["kind"], label: string, more: Partial<NodeInput> = {}): NodeInput =>
  ({ name, label, description: label, kind, required: false, ...more }) as NodeInput;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const DUB_POLL_MS = 10_000;
const DUB_MAX_MS = 55 * 60_000;
const LIP_POLL_MS = 15_000;
const LIP_MAX_MS = 85 * 60_000;
const DEPTH_POLL_MS = 5_000;
const DEPTH_MAX_MS = 25 * 60_000;
/** a look that failed (a network blip) is tried again; this many in a row ends the step */
const MISSES_MAX = 6;

const failed = (error: string, transient = false): NodeStartResult => ({ ok: false, status: transient ? 502 : 400, error, ...(transient ? { transient: true } : {}) });
const why = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** look at a job until it is done: `look` answers { state }; a look that throws counts as a miss. Each pause is the
 *  task's checkpointed wait (ctx.wait — not compute); a timer only where there is none (a golden, an in-process call). */
async function until<T extends Look>(ctx: NodeCtx, look: () => Promise<T>, every: number, max: number): Promise<T> {
  const start = Date.now();
  let end = start + max;
  const wait = ctx.wait ?? sleep;
  let misses = 0;
  for (;;) {
    await wait(every);
    try {
      const r = await look();
      misses = 0;
      if (r.state !== "working") return r;
      // VE7: still in the provider's own line: the time it may take counts from when it begins (a paid job is not given up
      // while it waits), the wait in line itself at most TURN_MAX_MS
      if (r.queued) end = Math.min(Date.now(), start + TURN_MAX_MS) + max;
    } catch (e) {
      if (e instanceof StepCallError && !e.transient) throw e;
      // VE7: the provider too busy to answer a look is not a miss: the job goes on there
      if (!(e instanceof StepCallError && e.busy) && ++misses >= MISSES_MAX) throw e;
    }
    if (Date.now() > end) throw new Error("it took too long");
  }
}

type Look = { state: string; error?: string | null; queued?: boolean; retryable?: boolean };
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** the job kept on the step's row → its ids (null = none usable); `again` (DF1) = which sending it is (0 = the first) */
type DubJob = { projectId: string; languageId: string; again: number };
const dubJobOf = (v: Record<string, unknown>): DubJob | null => (str(v.projectId) && str(v.languageId) ? { projectId: str(v.projectId), languageId: str(v.languageId), again: againOf(v.again) } : null);
const dubJobValue = (j: DubJob): Record<string, unknown> => ({ projectId: j.projectId, languageId: j.languageId, ...(j.again ? { again: j.again } : {}) });
/** DF1: a dub ElevenLabs calls retryable is sent again this many times at most (each sending is a new, billed project) */
const DUB_AGAIN_MAX = 1;
const lipJobOf = (v: Record<string, unknown>): string | null => str(v.job) || null;

/** keep the submitted job before the first wait; a write that fails is said, and the node goes on (its result still
 *  lands; only a resume after a stop would not find the job) */
async function keep(ctx: NodeCtx, job: Record<string, unknown>): Promise<void> {
  if (ctx.saveJob && !(await ctx.saveJob(job))) console.error(`voice step ${ctx.stepId}: the submitted job could not be kept on its row`);
}

/** VE7: a paid start that waits its turn: only a refusal that proves nothing was started (StepCallError.busy) is asked
 *  again, after longer and longer waits, up to TURN_MAX_MS in all; anything else is thrown at once, as before. Each wait
 *  is the task's (a run stopped or taken over ends there). The mark on the row: `waiting` before each wait, `asking` before
 *  each ask after it — when that one cannot be written, nothing is asked. `ask` gets the project kept so far. */
async function inTurn<T>(ctx: NodeCtx, ask: (projectId: string | null) => Promise<T>, kept: Turn | null = null): Promise<T> {
  const wait = ctx.wait ?? sleep;
  let t = kept;
  let words = "";
  for (;;) {
    const mark: Turn | null = t && { ...t, state: "asking" };
    if (!mark || !ctx.saveJob || (await ctx.saveJob(turnValue(mark)))) {
      try {
        return await ask(t?.projectId ?? null);
      } catch (e) {
        if (!(e instanceof StepCallError && e.busy)) throw e;
        words = e.message;
        t = { ...t, state: "waiting", since: t?.since ?? ctx.now(), n: t?.n ?? 0, projectId: e.projectId ?? t?.projectId ?? null };
        await keep(ctx, turnValue(t));
      }
    }
    if (!t) throw new Error("no turn to wait for");
    if (ctx.now() - t.since >= TURN_MAX_MS) throw new StepCallError(`${words || "The provider is busy."} It waited ${Math.round(TURN_MAX_MS / 3600_000)} hours for a free slot. Press Generate again later.`, false);
    await wait(turnDelayMs(t.n));
    t = { ...t, n: t.n + 1 };
  }
}
/** VX2: the dub's model in the words (no ask known = Dubbing v2, what every older run used) */
const dubNameOf = (ask: VoiceAsk | null): string => (ask ? dubInfo(ask.dubModel).name : DUB_V2_NAME);
const MAYBE_STARTED = "the server stopped while it was being started, so it was not started a second time (it may have been paid). Press Generate again";

/** the dub looked at until ElevenLabs is done → the step's answer. DF1: a failure ElevenLabs calls retryable is sent
 *  again (a new project) while `ask` is known and DUB_AGAIN_MAX allows; the words say when it was sent twice */
async function followDub(ctx: NodeCtx, job: DubJob, ask: VoiceAsk | null): Promise<NodeStartResult> {
  const name = dubNameOf(ask);
  let done: Look & { audioUrl?: string };
  try {
    done = await until(ctx, () => callStep<Look & { audioUrl?: string }>({ op: "dubStatus", userId: ctx.userId, projectId: job.projectId, languageId: job.languageId, runId: ctx.runId, ...(ask ? { model: ask.dubModel } : {}) }), DUB_POLL_MS, DUB_MAX_MS);
  } catch (e) {
    if (isTaskStop(e)) throw e; // the run ended or passed to a newer task: never a failure
    return failed(e instanceof StepCallError ? e.message : stepError("Dub", name, why(e)), e instanceof StepCallError && e.transient);
  }
  if (done.state === "done" && done.audioUrl) return { ok: true, outputs: { audio: done.audioUrl, dubbedVideo: null } };
  // the mark goes on the row before the new project is asked (inTurn): a task that stops there never sends a third
  if (done.retryable === true && ask && job.again < DUB_AGAIN_MAX) return startDub(ctx, ask, { state: "waiting", since: ctx.now(), n: 0, projectId: null, again: job.again + 1 });
  const words = done.error ?? "it failed";
  return failed(stepError("Dub", name, job.again ? `${words.replace(/[.\s]+$/, "")}. It was sent twice.` : words));
}

export const voiceNode: NodeDef = {
  kind: "voice",
  title: "Voice",
  description: "The reel's speech dubbed into another language in the speaker's own voice (ElevenLabs Dubbing v2 or v2.5), or her line in her voice.",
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
    F("dubModel", "text", "Dub model", { nullable: true }),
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
    return startVoice(ctx, ask, null);
  },
  // a task that stopped while the dub ran: the same project looked at again. VE7: one that stopped while it waited its
  // turn (nothing started) waits on; one that stopped while asking never asks for a second project or line, only for the
  // language of a project that has none
  resume: async (ctx, w, saved): Promise<NodeStartResult> => {
    const ask = readVoiceAsk(w, isOwnStorageUrl);
    const job = dubJobOf(saved);
    if (job) return followDub(ctx, job, "error" in ask ? null : ask);
    const turn = turnOf(saved);
    if (!turn) return failed(stepError("Dub", dubNameOf("error" in ask ? null : ask), "the dub it started could not be found again"));
    if ("error" in ask) return failed(ask.error);
    if (turn.state === "asking") {
      if (!turn.projectId) return failed(ask.mode === "sayOn" ? stepError("Her line", "ElevenLabs", MAYBE_STARTED) : stepError("Dub", dubNameOf(ask), MAYBE_STARTED));
      await (ctx.wait ?? sleep)(SETTLED_MS);
    }
    return startVoice(ctx, ask, turn);
  },
};

/** her line said, or the dub started and followed; `turn` (VE7) = what an earlier task kept while it waited */
async function startVoice(ctx: NodeCtx, ask: VoiceAsk, turn: Turn | null): Promise<NodeStartResult> {
  if (ask.mode === "sayOn" && ask.characterId && ask.text) {
    const line = { characterId: ask.characterId, text: ask.text };
    try {
      const r = await inTurn(ctx, () => callStep<{ audioUrl: string }>({ op: "say", userId: ctx.userId, actorId: ctx.actorId ?? ctx.userId, characterId: line.characterId, text: line.text, voiceId: ask.voiceId, spoken: ask.spoken, place: ask.place, preset: ask.preset }), turn);
      return { ok: true, outputs: { audio: r.audioUrl, dubbedVideo: null } };
    } catch (e) {
      if (isTaskStop(e)) throw e;
      return failed(e instanceof StepCallError ? e.message : stepError("Her line", "ElevenLabs", why(e)), e instanceof StepCallError && e.transient);
    }
  }
  return startDub(ctx, ask, turn);
}

/** the dub started (one project + its language; `turn` = what an earlier wait kept, its `again` = which sending) and
 *  followed */
async function startDub(ctx: NodeCtx, ask: VoiceAsk, turn: Turn | null): Promise<NodeStartResult> {
  const again = turn?.again ?? 0;
  let job: DubJob;
  try {
    // VX2: `model` only when it is v2.5, so a run on v2 sends what it always sent
    const j = await inTurn(ctx, (projectId) => callStep<{ projectId: string; languageId: string }>({ op: "dubStart", userId: ctx.userId, video: ask.video, target: ask.target, similarity: ask.similarity, name: `Dubbing + Lip-sync · ${dubLanguageName(ask.target)} · run ${ctx.runId}${again ? ` · again ${again}` : ""}`, ...(projectId ? { projectId } : {}), ...(ask.dubModel !== "v2" ? { model: ask.dubModel } : {}) }), turn);
    job = { projectId: j.projectId, languageId: j.languageId, again };
  } catch (e) {
    if (isTaskStop(e)) throw e;
    return failed(e instanceof StepCallError ? e.message : stepError("Dub", dubNameOf(ask), why(e)), e instanceof StepCallError && e.transient);
  }
  await keep(ctx, dubJobValue(job));
  return followDub(ctx, job, ask);
}

/** the step's lip-sync model (ELS1): its `lip` field, none = LatentSync (every run before, and LatentSync's own outline) */
const lipOf = (w: Record<string, unknown>): LipModel => (isLipModel(w.lip) ? w.lip : DEFAULT_LIP);
const lipRate = (lip: LipModel) => `≈ $${lipInfo(lip).usdPerSecond}/s of video`;
/** the field sent to the app: none for LatentSync, so its calls are what they always were */
const lipField = (lip: LipModel): { lip?: LipModel } => (lip === DEFAULT_LIP ? {} : { lip });

export const lipsyncNode: NodeDef = {
  kind: "lipsync",
  title: "Lip-sync",
  // the host stays out of the product's words (it is in this file's header): the nodes golden's provider gate
  description: "The voice onto the reel, the lips moved to it (LatentSync, or ElevenLabs Lip Sync V1 when picked).",
  paid: true,
  timeoutS: 5400,
  maxTimeoutS: 5400,
  retryable: false,
  inputs: [
    F("video", "upload", "The reel", { required: true, accept: "video" }),
    F("audio", "upload", "The voice", { required: true, accept: "audio" }),
    F("characterId", "text", "Character", { nullable: true }),
    F("lip", "text", "Model", { nullable: true }),
  ],
  outputs: [
    { key: "video", type: "video", description: "the lip-synced reel" },
    { key: "url", type: "text", description: "the same" },
  ],
  estimate: (w) => ({ usd: 0, estimated: true, text: lipRate(lipOf(w)), paidBy: "app" }),
  start: async (ctx, w): Promise<NodeStartResult> => {
    const video = typeof w.video === "string" ? w.video : "";
    const audio = typeof w.audio === "string" ? w.audio : "";
    if (!isOwnStorageUrl(video) || !isOwnStorageUrl(audio)) return failed(stepError("Lip-sync", lipNameOf(lipOf(w)), "the reel and the voice must be on our storage"));
    return startLip(ctx, w, video, audio, null);
  },
  // a task that stopped while the lip-sync ran: the same job looked at again (paid once); VE7: while it waited its turn:
  // it waits on (nothing was started); while it was asking: never a second one
  resume: async (ctx, w, saved): Promise<NodeStartResult> => {
    const job = lipJobOf(saved);
    const turn = job ? null : turnOf(saved);
    if (turn?.state === "waiting") return startLip(ctx, w, str(w.video), str(w.audio), turn);
    if (turn) return failed(stepError("Lip-sync", lipNameOf(lipOf(w)), MAYBE_STARTED));
    if (!job) return failed(stepError("Lip-sync", lipNameOf(lipOf(w)), "the job it started could not be found again"));
    return followLip(ctx, w, typeof w.video === "string" ? w.video : "", typeof w.audio === "string" ? w.audio : "", job);
  },
  onSettle: (rows) => {
    const r = rows[0];
    const url = r?.image_urls?.[0] ?? null;
    if (r?.status === "completed" && url) return { ok: true, outputs: { video: url, url } };
    return { ok: false, error: r?.error ?? "Lip-sync: it gave no video" };
  },
};

/** the lip-sync started (VE7: in its turn), then followed */
async function startLip(ctx: NodeCtx, w: Record<string, unknown>, video: string, audio: string, turn: Turn | null): Promise<NodeStartResult> {
  const lip = lipOf(w);
  let job: string;
  try {
    job = (await inTurn(ctx, () => callStep<{ job: string }>({ op: "lipStart", userId: ctx.userId, video, audio, ...lipField(lip), ...(lip === DEFAULT_LIP ? {} : { runId: ctx.runId }) }), turn)).job;
  } catch (e) {
    if (isTaskStop(e)) throw e;
    return failed(e instanceof StepCallError ? e.message : stepError("Lip-sync", lipNameOf(lip), why(e)), e instanceof StepCallError && e.transient);
  }
  await keep(ctx, { job });
  return followLip(ctx, w, video, audio, job);
}

/** the lip-sync looked at until it is done, then the step's row (the lip-synced reel, completed) → its id */
async function followLip(ctx: NodeCtx, w: Record<string, unknown>, video: string, audio: string, job: string): Promise<NodeStartResult> {
  const lip = lipOf(w);
  const info = lipInfo(lip);
  const name = lipNameOf(lip);
  let url: string;
  try {
    const done = await until(ctx, () => callStep<Look & { url?: string }>({ op: "lipStatus", userId: ctx.userId, job, runId: ctx.runId, ...lipField(lip) }), LIP_POLL_MS, LIP_MAX_MS);
    if (done.state !== "done" || !done.url) return failed(stepError("Lip-sync", name, done.error ?? "it failed"));
    url = done.url;
  } catch (e) {
    if (isTaskStop(e)) throw e;
    return failed(e instanceof StepCallError ? e.message : stepError("Lip-sync", name, why(e)), e instanceof StepCallError && e.transient);
  }
  // the step's row: the lip-synced reel, completed — the try, the Feed and the Lightbox read it like any model's
  const id = ctx.generationId(0);
  const at = new Date(ctx.now()).toISOString();
  const characterId = typeof w.characterId === "string" && w.characterId ? w.characterId : (ctx.characterId ?? null);
  // SV9: the whole shape models/run.ts writes (without its endpoint and estimate the Feed and Saved left the video out); the
  // reel's length is not measured here, so the estimate gives the rate and no figure
  const run: RunParams = {
    model: info.model,
    name,
    kind: "video",
    task: "lipsync",
    endpoint: "generateVideo",
    resultPath: "prediction",
    inputs: { video, audio },
    estimate: { ...NO_ESTIMATE, unit: "/s", text: lipRate(lip) },
    note: null,
    characterId,
    vertical: [],
  };
  const { error } = await ctx.admin.from("generations").insert({
    id,
    user_id: ctx.userId,
    status: "completed",
    endpoint: info.via.toLowerCase(),
    model: info.model,
    mode: RUN_MODE,
    sampler_backend: info.via.toLowerCase(),
    prompt: `Dubbing + Lip-sync · ${info.name}`,
    params: {
      ...ctx.extraParams,
      run,
      creditCost: 0,
    },
    image_urls: [url],
    completed_at: at,
    ...(characterId ? { character_id: characterId } : {}),
  });
  if (error && error.code !== "23505") return failed(stepError("Lip-sync", name, `the video was made but could not be saved (${error.message})`), true);
  return { ok: true, generationId: id };
}

// ── HW2: Motion control's depth map ──────────────────────────────────────────────────────────────────────────────
export const depthNode: NodeDef = {
  kind: "depth",
  title: "Depth map · Depth Anything V3",
  // the host stays out of the product's words (temporary, until a video depth model is on the media provider; the app's key)
  description: "Depth Anything V3 video: the clip as a grey depth video (near = white), its sound kept, copied to our storage.",
  paid: false,
  timeoutS: 1800,
  maxTimeoutS: 1800,
  // a blip on the way in is tried again (a second start costs ≈ $0.05); a stop mid-wait resumes the same job
  retryable: true,
  inputs: [F("video", "upload", "The clip", { required: true, accept: "video" })],
  outputs: [
    { key: "video", type: "video", description: "the depth video" },
    { key: "url", type: "text", description: "the same" },
  ],
  estimate: () => ({ usd: 0, estimated: true, text: "≈ $0.005/s of video", paidBy: "app" }),
  start: async (ctx, w): Promise<NodeStartResult> => {
    const video = typeof w.video === "string" ? w.video : "";
    if (!isOwnStorageUrl(video)) return failed(stepError("Depth map", DEPTH_NAME, "the clip must be on our storage"));
    let job: string;
    try {
      job = (await callStep<{ job: string }>({ op: "depthStart", userId: ctx.userId, video })).job;
    } catch (e) {
      return failed(e instanceof StepCallError ? e.message : stepError("Depth map", DEPTH_NAME, why(e)), e instanceof StepCallError && e.transient);
    }
    await keep(ctx, { job });
    return followDepth(ctx, job);
  },
  // a task that stopped while it ran: the same job looked at again (paid once)
  resume: async (ctx, _w, saved): Promise<NodeStartResult> => {
    const job = lipJobOf(saved);
    return job ? followDepth(ctx, job) : failed(stepError("Depth map", DEPTH_NAME, "the job it started could not be found again"));
  },
};

async function followDepth(ctx: NodeCtx, job: string): Promise<NodeStartResult> {
  try {
    const done = await until(ctx, () => callStep<Look & { url?: string }>({ op: "depthStatus", userId: ctx.userId, job, runId: ctx.runId }), DEPTH_POLL_MS, DEPTH_MAX_MS);
    if (done.state !== "done" || !done.url) return failed(stepError("Depth map", DEPTH_NAME, done.error ?? "it failed"));
    return { ok: true, outputs: { video: done.url, url: done.url } };
  } catch (e) {
    if (isTaskStop(e)) throw e;
    return failed(e instanceof StepCallError ? e.message : stepError("Depth map", DEPTH_NAME, why(e)), e instanceof StepCallError && e.transient);
  }
}
