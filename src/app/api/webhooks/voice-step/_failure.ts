// VE1 (2026-12-12): the Voice run's step route's errors in plain words that name the step and the model
import { NextResponse } from "next/server";
import { TrendingSourceError } from "@/lib/trending/errors";
import { dubFailureOf } from "@/lib/dubbing/model";
import { voiceFailureOf } from "@/lib/voice/errors";
import { VoiceRequestError } from "@/lib/voice/sayServer";
import { lipFailureOf } from "@/lib/voiceEngine/elevenLipsync";
import { DEFAULT_LIP, DUB_V2_NAME, lipNameOf, stepError, type LipModel } from "@/lib/voiceEngine/model";
import { BUSY_CODE, BusyError, isBusyRefusal } from "@/lib/voiceEngine/turn";
import { DEPTH_NAME, WaveSpeedError } from "@/lib/voiceEngine/wavespeed";

export type VoiceStepName = "dub" | "line" | "lip" | "depth";

/** VE7: her line refused only for now (RealVoice's client words it "ElevenLabs 429: …"; nothing was said). The person's
 *  daily cap is a VoiceRequestError, answered before this. */
const lineIsBusy = (err: unknown): boolean => {
  const m = /^ElevenLabs (\d{3}):\s*([\s\S]*)$/.exec(err instanceof Error ? err.message : "");
  return !!m && isBusyRefusal({ http: Number(m[1]), text: m[2] });
};

/** VX2: `dubName` = the dub's model in the words (none = Dubbing v2); ELS1: `lip` = the lip-sync model
 *  (none = LatentSync) */
export function voiceEngineFailure(err: unknown, step: VoiceStepName, dubName: string = DUB_V2_NAME, lip: LipModel = DEFAULT_LIP): NextResponse {
  const json = (error: string, code: string, status: number) => NextResponse.json({ error, code }, { status });
  // VE7: no slot free at the provider, nothing started: the worker waits its turn (a project made already is kept)
  const busy = (error: string, projectId: string | null = null) => NextResponse.json({ error, code: BUSY_CODE, ...(projectId ? { projectId } : {}) }, { status: 429 });
  if (err instanceof VoiceRequestError) return json(stepError("Her line", "ElevenLabs", err.message), err.code, err.status);
  if (err instanceof TrendingSourceError) return json(stepError("Her line", "ElevenLabs", "the agency's voices couldn't be read. Try again in a minute."), "agency_voices", err.status);
  // HW2: Motion control's depth map, on the same WaveSpeed key
  if (step === "depth") return json(stepError("Depth map", DEPTH_NAME, err instanceof Error ? err.message : String(err)), err instanceof WaveSpeedError ? "wavespeed" : "failed", err instanceof WaveSpeedError ? err.status : 502);
  // VX3: a dub on WaveSpeed's translator refused by WaveSpeed — the Dub's words, not the lip-sync's
  if (step === "dub" && err instanceof WaveSpeedError) return err.busy ? busy(stepError("Dub", dubName, "WaveSpeed is busy with other videos.")) : json(stepError("Dub", dubName, err.message), "wavespeed", err.status);
  // ELS1: Eleven Lipsync, on the dub's ElevenLabs key
  if (step === "lip" && lip === "eleven") {
    if (err instanceof BusyError) return busy(stepError("Lip-sync", lipNameOf(lip), "ElevenLabs is busy with other lip-syncs."));
    const f = lipFailureOf(err);
    console.error(`voice/engine lip-sync (${lip}) [${f.code}]: ${err instanceof Error ? err.message.slice(0, 300) : String(err).slice(0, 300)}`);
    return json(stepError("Lip-sync", lipNameOf(lip), f.error), f.code, f.status);
  }
  if (err instanceof WaveSpeedError && err.busy) return busy(stepError("Lip-sync", lipNameOf("latentsync"), "WaveSpeed is busy with other videos."));
  if (err instanceof WaveSpeedError) return json(stepError("Lip-sync", lipNameOf("latentsync"), err.message), "wavespeed", err.status);
  if (step === "lip") return json(stepError("Lip-sync", lipNameOf("latentsync"), err instanceof Error ? err.message : String(err)), "failed", 502);
  if (step === "dub") {
    if (err instanceof BusyError) return busy(stepError("Dub", dubName, "ElevenLabs is busy with other dubs."), err.projectId);
    const f = dubFailureOf(err);
    if (f.code === "failed") console.error(`voice/engine ${step}: ${err instanceof Error ? err.message.slice(0, 300) : String(err).slice(0, 300)}`);
    return json(stepError("Dub", dubName, f.error), f.code, f.status);
  }
  if (lineIsBusy(err)) return busy(stepError("Her line", "ElevenLabs", "ElevenLabs is busy with other lines."));
  const f = voiceFailureOf(err);
  if (f.code === "failed") console.error(`voice/engine ${step}: ${err instanceof Error ? err.message.slice(0, 300) : String(err).slice(0, 300)}`);
  return json(stepError("Her line", "ElevenLabs", f.error), f.code, f.status);
}
