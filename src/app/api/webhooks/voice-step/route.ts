// VE1 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): a Voice run's step, asked by the worker (signed —
// lib/voiceEngine/stepCall.ts; nobody else can call it): her line, a dub (ElevenLabs Dubbing v2) started / looked at, the lip-sync (LatentSync, or ELS1 Eleven Lipsync) started /
// looked at; HW2: Motion control's depth map (Depth Anything V3 on WaveSpeed) started / looked at. The run is a normal Studio run (started by /api/studio/voice, behind the RealVoice gate).
//   POST StepOp → the step's answer, or { error } naming the step and the model; VE7: 429 { code: "busy", projectId? } = no
//   slot free at the provider, nothing started (the worker waits its turn and asks again)
import { NextResponse, type NextRequest } from "next/server";
import { isOwnStorageUrl } from "@/lib/media";
import { createAdminClient } from "@/lib/supabase/server";
import { voiceStore } from "@/lib/voice/store";
import { depthStartStep, depthStatusStep, dubStartStep, dubStatusStep, lipStartStep, lipStatusStep, sayStep } from "@/lib/voiceEngine/server";
import { verifyStep, type StepOp } from "@/lib/voiceEngine/stepCall";
import { SIMILARITY_MAX, SIMILARITY_MIN, dubInfo, isDubModel, isLipModel } from "@/lib/voiceEngine/model";
import { voiceEngineFailure } from "./_failure";

export const maxDuration = 300;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isStr = (v: unknown, max = 2000): v is string => typeof v === "string" && v.length > 0 && v.length <= max;

function readOp(raw: unknown): StepOp | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (!isStr(o.userId) || !UUID_RE.test(o.userId)) return null;
  switch (o.op) {
    case "say":
      // wave 4 A10: the person who pressed (the run's started_by) — the voice cap is theirs; absent = the account
      return (o.actorId === undefined || (isStr(o.actorId) && UUID_RE.test(o.actorId))) && isStr(o.characterId) && isStr(o.text, 1500) && isStr(o.place, 80) && isStr(o.preset, 20) ? (o as StepOp) : null;
    case "dubStart":
      return isStr(o.video) && isOwnStorageUrl(o.video) && isStr(o.target, 12) && isStr(o.name, 200) && typeof o.similarity === "number" && Number.isInteger(o.similarity) && o.similarity >= SIMILARITY_MIN && o.similarity <= SIMILARITY_MAX && (o.projectId === undefined || isStr(o.projectId, 120)) && (o.model === undefined || isDubModel(o.model)) ? (o as StepOp) : null;
    case "dubStatus":
      return isStr(o.projectId, 120) && isStr(o.languageId, 120) && isStr(o.runId, 80) && (o.model === undefined || isDubModel(o.model)) ? (o as StepOp) : null;
    case "lipStart":
      return isStr(o.video) && isOwnStorageUrl(o.video) && isStr(o.audio) && isOwnStorageUrl(o.audio) && (o.lip === undefined || isLipModel(o.lip)) && (o.runId === undefined || isStr(o.runId, 80)) ? (o as StepOp) : null;
    case "lipStatus":
      return isStr(o.job, 120) && isStr(o.runId, 80) && (o.lip === undefined || isLipModel(o.lip)) ? (o as StepOp) : null;
    case "depthStart":
      return isStr(o.video) && isOwnStorageUrl(o.video) ? (o as StepOp) : null;
    case "depthStatus":
      return isStr(o.job, 120) && isStr(o.runId, 80) ? (o as StepOp) : null;
    default:
      return null;
  }
}

export async function POST(req: NextRequest) {
  const body = await req.text();
  if (!verifyStep(req.headers.get("x-voice-ts"), req.headers.get("x-voice-sig"), body)) return NextResponse.json({ error: "not_found" }, { status: 404 });
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(body);
  } catch {
    parsed = null;
  }
  const op = readOp(parsed);
  if (!op) return NextResponse.json({ error: "That step isn't readable." }, { status: 400 });
  const d = { store: voiceStore(), admin: createAdminClient() };
  try {
    switch (op.op) {
      case "say":
        return NextResponse.json(await sayStep(d, op));
      case "dubStart":
        return NextResponse.json(await dubStartStep(op));
      case "dubStatus":
        return NextResponse.json(await dubStatusStep(op));
      case "lipStart":
        return NextResponse.json(await lipStartStep(op));
      case "lipStatus":
        return NextResponse.json(await lipStatusStep(op));
      case "depthStart":
        return NextResponse.json(await depthStartStep(op));
      case "depthStatus":
        return NextResponse.json(await depthStatusStep(op));
    }
  } catch (err) {
    return voiceEngineFailure(err, op.op === "say" ? "line" : op.op.startsWith("dub") ? "dub" : op.op.startsWith("depth") ? "depth" : "lip", op.op === "dubStart" || op.op === "dubStatus" ? dubInfo(op.model).name : undefined, op.op === "lipStart" || op.op === "lipStatus" ? op.lip : undefined);
  }
}
