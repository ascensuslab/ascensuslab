// VE8 (2026-12-14): the Voice route's press, past its gate (route.ts) — Generate's as before, or an ended try run
// again from the lip-sync with its own dub (lib/voiceEngine/resume.ts). `given` = the goldens' fakes.
import { NextResponse } from "next/server";
import { runSystemFor, runSystemRoute } from "@/app/api/workflows/_lib/handlers";
import { VOICE_ENGINE } from "@/lib/studio/voiceEngine";
import { voiceDefinition, voiceResumeDefinition } from "@/lib/voiceEngine/model";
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

export async function voicePress(req: Request, userId: string, given: Given, reads?: ResumeReads): Promise<Response> {
  const body: unknown = await req.clone().json().catch(() => null);
  if (isObj(body) && body.resume !== undefined) {
    try {
      const made = await resumeOfPress(reads ?? (await dbReads()), userId, body);
      if (isRefusal(made)) return NextResponse.json({ error: made.error }, { status: made.status });
      return await runSystemFor(systemWorkflow(voiceResumeDefinition), VOICE_ENGINE, made, {}, given);
    } catch (e) {
      console.error(`voice resume: ${e instanceof Error ? e.message : String(e)}`);
      return NextResponse.json({ error: "The try could not be read. Nothing was run. Try again in a minute." }, { status: 500 });
    }
  }
  // an audio sent with a plain press is never used: only the server picks the one a run keeps. VX1 (2026-12-17): a tab
  // opened before VEED was removed still sends `veed` (its lip-sync pick); VEED is gone, so it is dropped and the run is
  // LatentSync's, rather than refused as an input the workflow no longer has
  if (isObj(body) && isObj(body.inputs) && (body.inputs.audio !== undefined || body.inputs.veed !== undefined)) {
    const { audio: _audio, veed: _veed, ...inputs } = body.inputs;
    void _audio;
    void _veed;
    return runSystemFor(systemWorkflow(voiceDefinition), VOICE_ENGINE, { ...body, inputs }, {}, given);
  }
  return runSystemRoute(req, systemWorkflow(voiceDefinition), VOICE_ENGINE, given);
}
