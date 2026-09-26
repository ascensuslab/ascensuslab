import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { errorMessage, failed, requireUser, unauthorized } from "@/lib/apiRoute";
import { getActiveAtlasKey } from "@/lib/atlasKeyStore";
import { WAN_USD_PER_SECOND } from "@/lib/pricing";
import { WanMediaError } from "@/lib/wan/media";
import { CLIP_MISSING, readWanJob } from "@/lib/wan/request";
import { WanJobError, hasPic, type WanSettingsInput } from "@/lib/wan/types";
import { startWanJob } from "@/lib/wanStart";

// Wan 3.0 character replacement on Atlas Cloud, on the USER's own Atlas key (BYOK, like
// carousels: Atlas bills them directly, the app charges no credits — creditCost 0).
//   GET  → { usdPerSecond: Record<WanResolution, number> } — WAN_USD_PER_SECOND, Atlas's price per
//          second of output for each resolution, for the Studio's cost line.
//   POST { id?, job, settings, analysisUsd?, analysis?, characterId?, characterIds?, promptOverride? }
//        (characterIds, R15: every person's character in order — kept in params for "Videos with X")
//        (settings.audio: optional boolean, false = no sound; anything else → 400)
//          → { generationId, jobRef, prompt, settings, usd } — `prompt` is what shipped (the hand edit
//          when `promptOverride` passed startWanJob's token checks, else the composed prompt)
// POST: auth (401) → the job (readWanJob: more than 3 people, a file that is not ours → 400) → a
// clip (400) → the user's Atlas key (428 no_atlas_key) → startWanJob (src/lib/wanStart.ts, shared
// with Bulk's generate-wan), which composes the prompt server-side, measures the clip, checks the
// character (`characterId`, the Studio's Subject 1 — one of the user's own, else 400), inserts the
// generations row FIRST (under the card's `id`; taken → 409, nothing written), uploads the files
// to Atlas (@Image order, then the clip) and submits. Its refusals are 400s, a failure after the
// insert fails the row (502); settling is src/lib/wanSettle.ts. The key is never logged.

export const maxDuration = 300;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

export async function GET() {
  const user = await requireUser();
  if (!user) return unauthorized();
  return NextResponse.json({ usdPerSecond: WAN_USD_PER_SECOND });
}

export async function POST(req: NextRequest) {
  const deadline = Date.now() + (maxDuration - 20) * 1000;
  try {
    const user = await requireUser();
    if (!user) return unauthorized();

    const body = (await req.json().catch(() => null)) as Obj | null;
    const read = readWanJob(isObj(body) ? body.job : undefined);
    if (!read.ok) return NextResponse.json({ error: read.error }, { status: 400 });
    const job = read.job;
    if (!hasPic(job.clip)) return NextResponse.json({ error: CLIP_MISSING }, { status: 400 });
    // Sound (settings.audio, 2026-09-26): absent = on; anything but a boolean is refused
    const audio = isObj(body?.settings) ? body.settings.audio : undefined;
    if (audio !== undefined && typeof audio !== "boolean") {
      return NextResponse.json({ error: "Sound must be on or off." }, { status: 400 });
    }

    const admin = createAdminClient();
    // the ACTIVE key (several per account since 2026-09-26) — none → 428 as before
    const active = await getActiveAtlasKey(admin, user.id);
    if (!active) return NextResponse.json({ error: "no_atlas_key" }, { status: 428 });
    const { key, ...keyInfo } = active;

    const characterId = body?.characterId; // anything but null / absent / "" must name an own character
    // the Studio's hand-edited prompt: absent / null = the composed one ships; startWanJob checks it
    const promptOverride = body?.promptOverride;
    if (promptOverride !== undefined && promptOverride !== null && typeof promptOverride !== "string") {
      return NextResponse.json({ error: "The edited prompt must be text." }, { status: 400 });
    }
    const started = await startWanJob(admin, user.id, {
      id: typeof body?.id === "string" ? body.id : undefined,
      job,
      settings: (isObj(body?.settings) ? body.settings : {}) as WanSettingsInput,
      analysisUsd: Number(body?.analysisUsd),
      analysis: body?.analysis,
      characterId: characterId === undefined || characterId === null ? null : String(characterId),
      ...(Array.isArray(body?.characterIds) ? { characterIds: (body.characterIds as unknown[]).slice(0, 3).map((x) => (typeof x === "string" ? x : null)) } : {}),
      key,
      keyInfo,
      deadlineMs: deadline,
      ...(typeof promptOverride === "string" ? { promptOverride } : {}),
    });
    if (!started.ok) return NextResponse.json({ error: started.error }, { status: started.status });
    const { generationId, jobRef, prompt, settings, usd } = started;
    return NextResponse.json({ generationId, jobRef, prompt, settings, usd });
  } catch (err) {
    const message = errorMessage(err);
    if (err instanceof WanMediaError || err instanceof WanJobError) {
      return NextResponse.json({ error: message }, { status: 400 });
    }
    return failed(message);
  }
}
