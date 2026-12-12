// VE1 (2026-12-12): the Voice run's step route's errors in plain words that name the step and the model
import { NextResponse } from "next/server";
import { TrendingSourceError } from "@/lib/trending/errors";
import { dubFailureOf } from "@/lib/dubbing/model";
import { voiceFailureOf } from "@/lib/voice/errors";
import { VoiceRequestError } from "@/lib/voice/sayServer";
import { DUB_V2_NAME, stepError } from "@/lib/voiceEngine/model";
import { DEPTH_NAME, WaveSpeedError } from "@/lib/voiceEngine/wavespeed";

export type VoiceStepName = "dub" | "line" | "lip" | "depth";

export function voiceEngineFailure(err: unknown, step: VoiceStepName): NextResponse {
  const json = (error: string, code: string, status: number) => NextResponse.json({ error, code }, { status });
  if (err instanceof VoiceRequestError) return json(stepError("Her line", "ElevenLabs", err.message), err.code, err.status);
  if (err instanceof TrendingSourceError) return json(stepError("Her line", "ElevenLabs", "the agency's voices couldn't be read. Try again in a minute."), "agency_voices", err.status);
  // HW2: Motion control's depth map, on the same WaveSpeed key
  if (step === "depth") return json(stepError("Depth map", DEPTH_NAME, err instanceof Error ? err.message : String(err)), err instanceof WaveSpeedError ? "wavespeed" : "failed", err instanceof WaveSpeedError ? err.status : 502);
  if (err instanceof WaveSpeedError) return json(stepError("Lip-sync", "LatentSync · WaveSpeed", err.message), "wavespeed", err.status);
  if (step === "lip") return json(stepError("Lip-sync", "LatentSync · WaveSpeed", err instanceof Error ? err.message : String(err)), "failed", 502);
  if (step === "dub") {
    const f = dubFailureOf(err);
    if (f.code === "failed") console.error(`voice/engine ${step}: ${err instanceof Error ? err.message.slice(0, 300) : String(err).slice(0, 300)}`);
    return json(stepError("Dub", DUB_V2_NAME, f.error), f.code, f.status);
  }
  const f = voiceFailureOf(err);
  if (f.code === "failed") console.error(`voice/engine ${step}: ${err instanceof Error ? err.message.slice(0, 300) : String(err).slice(0, 300)}`);
  return json(stepError("Her line", "ElevenLabs", f.error), f.code, f.status);
}
