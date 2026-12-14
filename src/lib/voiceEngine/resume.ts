// VE8 (2026-12-14, docs/changes/2026-12-14-dub-resume-ve8.md): a Dubbing + Lip-sync try whose lip-sync failed, resumed
// with the dub already paid for. The press names the failed run and the lip-sync model, nothing else: the reel, the
// character, the stamp and the kept audio are read here from that run's own rows, never from the request. The failed
// run is not changed; the resumed one is a new run (voiceResumeDefinition) with the audio as an input. SERVER ONLY.
import type { SupabaseClient } from "@supabase/supabase-js";
import { isOwnStorageUrl } from "@/lib/media";
import { VOICE_ENGINE, VOICE_NAME } from "@/lib/studio/voiceEngine";
import { isSessionId } from "@/lib/studio/session";
import { VOICE_SLUG, VOICE_STEP, isLipModel, type LipModel } from "@/lib/voiceEngine/model";
import { isTerminalRun, type WorkflowRunRow, type WorkflowStepRow } from "@/lib/workflows/types";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

export const RESUME_WORDS = {
  ask: "Send { resume: <the failed try's id>, lip: \"latentsync\" or \"veed\" }. Nothing was run.",
  none: "No such try. Nothing was run.",
  other: "This is not a Dubbing + Lip-sync try. Nothing was run.",
  going: "This try is still going. Nothing was run.",
  worked: "This try has its video already. Nothing was run.",
  noDub: "This try has no finished dub to reuse. Press Use again, then Generate. Nothing was run.",
  noReel: "This try's reel can't be read any more. Nothing was run.",
  twice: "This try was already resumed. Nothing was run.",
} as const;
export type ResumeRefusal = { status: 400 | 404 | 409; error: string };

/** the audio a run leaves for the next one: its finished voice step's; or, for a resumed run that did not get to hand it
 *  on (a worker from before VE8), the audio the server gave it. Pure. */
export function keptAudioOf(run: Pick<WorkflowRunRow, "inputs" | "definition">, steps: readonly Pick<WorkflowStepRow, "key" | "status" | "outputs">[]): string | null {
  const voice = steps.find((s) => s.key === VOICE_STEP.voice);
  const made = voice?.status === "done" && isObj(voice.outputs) ? voice.outputs.audio : null;
  if (isOwnStorageUrl(made)) return made;
  // only voiceResumeDefinition declares it, and only this file fills it
  const given = run.definition?.inputs?.some((i) => i.key === "audio") ? run.inputs?.audio : null;
  return isOwnStorageUrl(given) ? given : null;
}

/** the new run's body, written by the server from the failed run's own rows; or why not. Pure. */
export function resumeBodyOf(run: WorkflowRunRow, steps: readonly WorkflowStepRow[], o: { lip: LipModel; id: unknown; session: unknown }): Obj | ResumeRefusal {
  if (run.workflow_slug !== VOICE_SLUG || run.items) return { status: 400, error: RESUME_WORDS.other };
  if (!isTerminalRun(run.status)) return { status: 409, error: RESUME_WORDS.going };
  if (run.status === "done") return { status: 409, error: RESUME_WORDS.worked };
  const audio = keptAudioOf(run, steps);
  if (!audio) return { status: 400, error: RESUME_WORDS.noDub };
  const video = run.inputs?.video;
  if (!isOwnStorageUrl(video)) return { status: 400, error: RESUME_WORDS.noReel };
  const params = run.params as Obj;
  const characterId = str(run.inputs.characterId) || str(params.characterId) || null;
  // its own stamp (its reel, its line, its settings), with the lip-sync model picked now; a run sent with none gets one
  const stamp: Obj = isObj(params.studio) ? params.studio : { v: 1, model: VOICE_ENGINE, prompt: "", pictures: [{ url: video, kind: "video", label: "Reel" }], settings: {}, characterId, template: null, edited: false };
  return {
    ...(o.id === undefined ? {} : { id: o.id }),
    inputs: { video, audio, ...(characterId ? { characterId } : {}), veed: o.lip === "veed" },
    ...(characterId ? { characterId } : {}),
    note: `Studio · ${VOICE_NAME}`,
    studio: { ...stamp, settings: { ...(isObj(stamp.settings) ? stamp.settings : {}), lip: o.lip }, ...(isSessionId(o.session) ? { session: o.session.toLowerCase() } : {}), resumeOf: run.id },
  };
}
export const isRefusal = (v: Obj | ResumeRefusal): v is ResumeRefusal => typeof v.status === "number" && typeof v.error === "string";

export type ResumeReads = {
  /** the caller's own run (store.getRun, scoped to the account as GET /api/workflows/runs/[id]) */
  run: (userId: string, id: string) => Promise<WorkflowRunRow | null>;
  steps: (runId: string) => Promise<WorkflowStepRow[]>;
  /** a resume of this run that is on its way or done (another tab's, another person's press) */
  resumed: (userId: string, runId: string) => Promise<boolean>;
};
/** the press read and answered: the body to run, or the refusal */
export async function resumeOfPress(reads: ResumeReads, userId: string, body: Obj): Promise<Obj | ResumeRefusal> {
  const of = str(body.resume).trim().toLowerCase();
  if (!isSessionId(of) || !isLipModel(body.lip)) return { status: 400, error: RESUME_WORDS.ask };
  const run = await reads.run(userId, of);
  if (!run) return { status: 404, error: RESUME_WORDS.none };
  const made = resumeBodyOf(run, await reads.steps(run.id), { lip: body.lip, id: body.id, session: body.session });
  if (isRefusal(made)) return made;
  if (await reads.resumed(userId, run.id)) return { status: 409, error: RESUME_WORDS.twice };
  return { ...made, ...(body.dryRun === true ? { dryRun: true } : {}) };
}

/** is a resume of this run on its way or done? A failed one is not: that one, or this again, may be resumed */
export async function alreadyResumed(admin: SupabaseClient, userId: string, runId: string): Promise<boolean> {
  const { data, error } = await admin
    .from("workflow_runs")
    .select("id")
    .eq("user_id", userId)
    .eq("workflow_slug", VOICE_SLUG)
    .eq("params->studio->>resumeOf", runId)
    .in("status", ["queued", "running", "paused", "done"])
    .limit(1);
  if (error) throw new Error(`the try's resumes could not be read: ${error.message}`);
  return (data ?? []).length > 0;
}
