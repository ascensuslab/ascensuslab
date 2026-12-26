// VE8 (2026-12-14): the Voice route's press, past its gate (route.ts) — Generate's as before, or an ended try run
// again from the lip-sync with its own dub (lib/voiceEngine/resume.ts). `given` = the goldens' fakes.
import { NextResponse } from "next/server";
import { runSystemFor, runSystemRoute } from "@/app/api/workflows/_lib/handlers";
import { VOICE_ENGINE } from "@/lib/studio/voiceEngine";
import { DEFAULT_LIP, isLipModel, voiceDefinition, voiceDefinitionOf } from "@/lib/voiceEngine/model";
import { isOwnStorageUrl } from "@/lib/media";
import { isRefusal, resumeOfPress, resumesOf, type ResumeReads } from "@/lib/voiceEngine/resume";
import { getRun, getSteps } from "@/lib/workflows/store";
import { createAdminClient } from "@/lib/supabase/server";
import { systemWorkflow } from "@/lib/workflows/system";

type Given = NonNullable<Parameters<typeof runSystemRoute>[3]>;
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

async function dbReads(): Promise<ResumeReads> {
  const admin = createAdminClient();
  return { run: (userId, id) => getRun(admin, userId, id), steps: (id) => getSteps(admin, id), resumes: (userId, id) => resumesOf(admin, userId, id) };
}

export async function voicePress(req: Request, userId: string, given: Given, reads?: ResumeReads, soundOf?: (userId: string, video: string) => Promise<string>): Promise<Response> {
  const body: unknown = await req.clone().json().catch(() => null);
  if (isObj(body) && body.resume !== undefined) {
    try {
      const made = await resumeOfPress(reads ?? (await dbReads()), userId, body);
      if (isRefusal(made)) return NextResponse.json({ error: made.error }, { status: made.status });
      return await runSystemFor(systemWorkflow(voiceDefinitionOf(isLipModel(body.lip) ? body.lip : DEFAULT_LIP, true)), VOICE_ENGINE, made, {}, given);
    } catch (e) {
      console.error(`voice resume: ${e instanceof Error ? e.message : String(e)}`);
      return NextResponse.json({ error: "The try could not be read. Nothing was run. Try again in a minute." }, { status: 500 });
    }
  }
  // KS1 (2026-12-27): the reel's own sound kept, only the lips moved. The server takes the sound out of the reel and runs
  // VE8's outline (a voice already made → the lip-sync): no dub, and the worker already knows it
  if (isObj(body) && isObj(body.inputs) && body.inputs.keepSound === true) {
    const { video, characterId, lip = DEFAULT_LIP } = body.inputs;
    if (!isLipModel(lip)) return NextResponse.json({ error: "This lip-sync model isn't in the Lab: reload the page and pick one again. Nothing was run." }, { status: 400 });
    if (!isOwnStorageUrl(video)) return NextResponse.json({ error: "The reel must be one of your own files. Nothing was run." }, { status: 400 });
    let audio: string;
    try {
      audio = await (soundOf ?? (await import("@/lib/voiceEngine/server")).reelSoundOf)(userId, video);
    } catch (e) {
      console.error(`voice keep sound: ${e instanceof Error ? e.message : String(e)}`);
      return NextResponse.json({ error: "The reel's sound could not be taken out (does it have one?). Nothing was run." }, { status: 422 });
    }
    return runSystemFor(systemWorkflow(voiceDefinitionOf(lip, true)), VOICE_ENGINE, { ...body, inputs: { video, audio, ...(characterId ? { characterId } : {}), ...(lip !== DEFAULT_LIP ? { lip } : {}) } }, {}, given);
  }
  // an audio sent with a plain press is never used: only the server picks the one a run keeps. VX1 (2026-12-17): a tab
  // opened before VEED was removed still sends `veed` (its lip-sync pick); VEED is gone, so it is dropped and the run is
  // LatentSync's, rather than refused as an input the workflow no longer has
  // ELS1 (2026-12-22): `lip` = the lip-sync picked, which decides the run's outline (none = LatentSync, whose runs carry no
  // `lip`); one this app does not have is refused, never made with another
  if (isObj(body) && isObj(body.inputs) && (body.inputs.audio !== undefined || body.inputs.veed !== undefined || body.inputs.lip !== undefined)) {
    const { audio: _audio, veed: _veed, lip: picked = DEFAULT_LIP, ...inputs } = body.inputs;
    void _audio;
    void _veed;
    if (!isLipModel(picked)) return NextResponse.json({ error: "This lip-sync model isn't in the Lab: reload the page and pick one again. Nothing was run." }, { status: 400 });
    return runSystemFor(systemWorkflow(voiceDefinitionOf(picked)), VOICE_ENGINE, { ...body, inputs: picked === DEFAULT_LIP ? inputs : { ...inputs, lip: picked } }, {}, given);
  }
  return runSystemRoute(req, systemWorkflow(voiceDefinition), VOICE_ENGINE, given);
}
