// VE1 (2026-12-12): the Voice engine routes' errors in plain words that name the step and the model
import { NextResponse } from "next/server";
import { TrendingSourceError } from "@/lib/trending/errors";
import { dubFailureOf } from "@/lib/dubbing/model";
import { voiceFailureOf } from "@/lib/voice/errors";
import { VoiceRequestError } from "@/lib/voice/sayServer";
import { stepError } from "@/lib/voiceEngine/model";
import { VoiceTryError } from "@/lib/voiceEngine/server";
import { WaveSpeedError } from "@/lib/voiceEngine/wavespeed";

export type VoiceStepName = "dub" | "line" | "lip" | "read";

export function voiceEngineFailure(err: unknown, step: VoiceStepName): NextResponse {
  const json = (error: string, code: string, status: number) => NextResponse.json({ error, code }, { status });
  if (err instanceof VoiceTryError) return json(err.message, err.code, err.status);
  if (err instanceof VoiceRequestError) return json(stepError("Her line", "ElevenLabs", err.message), err.code, err.status);
  if (err instanceof TrendingSourceError) return json(stepError("Her line", "ElevenLabs", "the agency's voices couldn't be read. Try again in a minute."), "agency_voices", err.status);
  if (err instanceof WaveSpeedError) return json(stepError("Lip-sync", "LatentSync · WaveSpeed", err.message), "wavespeed", err.status);
  if (step === "dub" || step === "read") {
    const f = dubFailureOf(err);
    if (f.code === "failed") console.error(`voice/engine ${step}: ${err instanceof Error ? err.message.slice(0, 300) : String(err).slice(0, 300)}`);
    return json(step === "dub" ? stepError("Dub", "ElevenLabs Dubbing", f.error) : f.error, f.code, f.status);
  }
  const f = voiceFailureOf(err);
  if (f.code === "failed") console.error(`voice/engine ${step}: ${err instanceof Error ? err.message.slice(0, 300) : String(err).slice(0, 300)}`);
  return json(step === "line" ? stepError("Her line", "ElevenLabs", f.error) : f.error, f.code, f.status);
}
