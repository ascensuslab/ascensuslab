// "Do manually" — the server part (slice M1, 2026-10-16; opus5-changes/2026-10-16-do-manually/BRIEF.md §1–§2). SERVER ONLY.
//   reelClip(userId, reelId)  the lightbox hands the Playground a reel's id (not a URL): the feed item → our stored copy
//                             (copy.ts copyMany — the store's shared copy when it landed, else the per-user copy first),
//                             as the copy-run route does → { url, seconds, handle, poster }. Nothing is spent.
//   preparePlayground(userId, body)   "Prepare with Wan 3.0 / Seedance 2.5": the workflow's steps up to the model step
//                             on what is in the slots — ONE call of the run route (runWorkflowRoute, in-process, the
//                             session's user) with stopAfter = the step before the model step (manualView.prepareStopOf:
//                             Wan `prompt`, Seedance `settings`), then a short poll of the run view (≤ 120 s from the
//                             start) → the paused run's step outputs as the model's inputs (manualView.preparedInputsOf),
//                             the notes, the prepared block. A clip over the workflow's cap is trimmed to its first `cap`
//                             seconds first (trimServer.trimClip — the copy-run's rule; the original stays). Still running
//                             at the deadline → { pending: true, run_id } and the page asks again (preparedOfRun).
//                             The Gemini calls are the app's (≈ a cent); the video step never starts. `dry_run` → the run
//                             route's own dry run (nothing written, nothing spent).
// Deps are injectable (scripts/workflows-routes-golden.mts section M drives this with the fake engine).

import { getRunRoute, getWorkflowRoute, runWorkflowRoute } from "@/app/api/workflows/_lib/handlers";
import { capOf } from "@/lib/trending/copyRun";
import { isTrimmed } from "@/components/trending/copy/copyModel";
import { ownStoragePathError } from "@/lib/upscaleStart";
import {
  manualModelOfWorkflow, preparedErrorOf, preparedInputsOf, preparedNotesOf, preparedOf, prepareStopOf,
  type ManualModel, type PrepareAnswer, type PrepareBody,
} from "@/components/playground/manualView";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** the page's wait for the preparation (brief §2: "≤ 120 s") — the run route's own advance counts in it */
export const PREPARE_WAIT_MS = 120_000;
export const PREPARE_POLL_MS = 2_500;
/** the run's note (History shows it) */
export const PREPARE_NOTE = "Prepared in the Playground";

export class PrepareError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly more: Obj = {},
  ) {
    super(message);
  }
}

export type PrepareDeps = {
  runRoute: typeof runWorkflowRoute;
  getRun: typeof getRunRoute;
  getWorkflow: typeof getWorkflowRoute;
  /** the clip's length (ffmpeg) */
  seconds: (url: string) => Promise<number>;
  /** the first `seconds` of a clip, as a new file of the user's (the original stays) */
  trim: (o: { userId: string; url: string; start: number; seconds: number; requireVideo: boolean }) => Promise<{ url: string }>;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
};
const DEFAULT_DEPS: PrepareDeps = {
  runRoute: runWorkflowRoute,
  getRun: getRunRoute,
  getWorkflow: getWorkflowRoute,
  seconds: async (url) => (await import("@/lib/haiku/sight")).videoSeconds(url),
  trim: async (o) => (await import("@/lib/trimServer")).trimClip(o),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  now: () => Date.now(),
};

const ctxOf = (id: string) => ({ params: Promise.resolve({ id }) });
const asUser = (userId: string) => ({ requireUser: async () => ({ id: userId }) });
async function answerOf(res: Response): Promise<Obj> {
  const d = (await res.json().catch(() => null)) as Obj | null;
  if (!res.ok || !d) throw new PrepareError(res.status || 500, typeof d?.error === "string" ? d.error : `The run route answered ${res.status}.`, d && Array.isArray(d.errors) ? { errors: d.errors } : {});
  return d;
}

// ── the request ──────────────────────────────────────────────────────────────────────────────────────────────────
const urlOrNull = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
/** the body → the request, or the refusal in words (pure; the files' owner is checked by the engine's character step and
 *  the measure step — here only that the clip is one of the user's files on our storage) */
export function readPrepareBody(v: unknown, userId: string): { ok: true; body: PrepareBody; m: ManualModel } | { ok: false; error: string } {
  if (!isObj(v)) return { ok: false, error: "Send { workflow, clip, character_id, outfit_id, pictures }." };
  const m = manualModelOfWorkflow(typeof v.workflow === "string" ? v.workflow : null);
  if (!m) return { ok: false, error: "workflow is builtin:video (Wan 3.0) or builtin:seedance (Seedance 2.5)." };
  const clip = urlOrNull(v.clip);
  if (!clip) return { ok: false, error: "Put a clip in the video slot first." };
  if (ownStoragePathError(clip, userId)) return { ok: false, error: "The clip must be one of your files on our storage (a copied reel, an upload)." };
  const cid = typeof v.character_id === "string" ? v.character_id.trim().toLowerCase() : "";
  if (!UUID_RE.test(cid)) return { ok: false, error: "character_id is one of your characters' ids." };
  if (v.outfit_id !== null && v.outfit_id !== undefined && typeof v.outfit_id !== "string") return { ok: false, error: "outfit_id is an outfit's id, its picture's URL, or null." };
  const pics = isObj(v.pictures) ? v.pictures : {};
  const pictures: PrepareBody["pictures"] = {};
  for (const role of ["face", "body", "expressions"] as const) {
    const u = urlOrNull(pics[role]);
    if (u) pictures[role] = u;
  }
  const extra = typeof v.extra === "string" ? v.extra.replace(/\s+/g, " ").trim() : "";
  if (extra.length > 1000) return { ok: false, error: "The note is at most 1000 characters." };
  const voice = m.key === "seedance" ? urlOrNull(v.voice) : null;
  return {
    ok: true,
    m,
    body: {
      workflow: m.workflow, clip, character_id: cid, outfit_id: urlOrNull(v.outfit_id), pictures,
      ...(voice ? { voice } : {}), ...(extra ? { extra } : {}), ...(v.dry_run === true ? { dry_run: true } : {}),
    },
  };
}

/** the workflow's inputs for the request (the character step's entry: characterId · outfitId · refAssets as URLs) */
export function workflowInputsOf(m: ManualModel, b: PrepareBody, clip: string): Obj {
  const person: Obj = { characterId: b.character_id, outfitId: b.outfit_id };
  if (Object.keys(b.pictures).length) person.refAssets = { ...b.pictures };
  return {
    clip,
    characters: [person],
    ...(b.extra ? { extra: b.extra } : {}),
    ...(m.key === "seedance" && b.voice ? { voice: b.voice } : {}),
  };
}

type Def = { inputs: { key: string; type: string; maxSeconds?: number }[]; steps: { key: string; kind: string; title?: string; with?: Obj; when?: unknown }[] };
async function definitionOf(d: PrepareDeps, userId: string, ref: string): Promise<Def> {
  const a = await answerOf(await d.getWorkflow(new Request(`http://local/api/workflows/${encodeURIComponent(ref)}`), ctxOf(ref), asUser(userId)));
  if (!isObj(a.definition)) throw new PrepareError(500, "The workflow could not be read.");
  return a.definition as unknown as Def;
}

export type PrepareResult =
  | ({ status: "paused" } & PrepareAnswer)
  | { status: "pending"; pending: true; run_id: string; workflow: ManualModel["workflow"]; notes: string[] }
  | { status: "dry_run"; dry_run: true; workflow: ManualModel["workflow"]; stop_after: string; inputs: Obj; estimate: unknown; steps: unknown };

/** a run view → the answer (paused), the pending state, or a PrepareError with the failed step's words */
function resultOf(m: ManualModel, view: Obj, sent: { clip: string; pictures: PrepareBody["pictures"]; outfitUrl?: string | null }): PrepareResult {
  const v = view as unknown as Parameters<typeof preparedInputsOf>[1];
  const status = String(view.status ?? "");
  if (status === "paused" || status === "done") {
    return { status: "paused", run_id: v.id, workflow: m.workflow, inputs: preparedInputsOf(m, v), notes: preparedNotesOf(m, v, sent), prepared: preparedOf(v) };
  }
  if (status === "failed" || status === "cancelled") throw new PrepareError(422, preparedErrorOf(v), { run_id: v.id });
  return { status: "pending", pending: true, run_id: v.id, workflow: m.workflow, notes: [] };
}

async function viewOf(d: PrepareDeps, userId: string, runId: string): Promise<Obj> {
  return answerOf(await d.getRun(new Request(`http://local/api/workflows/runs/${runId}`), ctxOf(runId), asUser(userId)));
}

/** Prepare (see the header) */
export async function preparePlayground(userId: string, body: PrepareBody, m: ManualModel, given: Partial<PrepareDeps> = {}): Promise<PrepareResult> {
  const d: PrepareDeps = { ...DEFAULT_DEPS, ...given };
  const started = d.now();
  const def = await definitionOf(d, userId, m.workflow);
  const stopAfter = prepareStopOf(def);
  if (!stopAfter) throw new PrepareError(500, "This workflow has no model step to stop before.");
  // the clip over the workflow's cap → its first `cap` seconds (copy-run's rule; never on a dry run — nothing is written)
  let clip = body.clip;
  const cap = capOf(def as never, "clip");
  if (!body.dry_run && cap) {
    const seconds = await d.seconds(clip).catch(() => 0);
    if (isTrimmed(seconds, cap)) {
      try {
        clip = (await d.trim({ userId, url: clip, start: 0, seconds: cap, requireVideo: true })).url;
      } catch (e) {
        throw new PrepareError(502, `The clip could not be trimmed to ${cap} s (${e instanceof Error ? e.message : String(e)}).`);
      }
    }
  }
  // the run's id is ours (the run route takes it — a second send of the same id is refused, never a second run)
  const runBody = {
    inputs: workflowInputsOf(m, body, clip),
    characterId: body.character_id,
    stopAfter,
    note: PREPARE_NOTE,
    ...(body.dry_run ? { dryRun: true } : { id: crypto.randomUUID() }),
  };
  const a = await answerOf(await d.runRoute(new Request("http://local/run", { method: "POST", body: JSON.stringify(runBody) }), ctxOf(m.workflow), asUser(userId)));
  if (a.dryRun === true) {
    return { status: "dry_run", dry_run: true, workflow: m.workflow, stop_after: String(a.stopAfter ?? stopAfter), inputs: isObj(a.inputs) ? a.inputs : {}, estimate: a.estimate ?? null, steps: a.steps ?? null };
  }
  const runId = String(a.id ?? "").toLowerCase();
  if (!UUID_RE.test(runId)) throw new PrepareError(500, "The preparation was not started.");
  const sent = { clip: body.clip, pictures: body.pictures };
  let view: Obj = { id: runId, status: String(a.status ?? "queued"), steps: [] };
  // the run route's answer carries no step outputs: read the view, then poll while it is live (≤ the page's wait)
  for (;;) {
    view = await viewOf(d, userId, runId);
    const r = resultOf(m, view, sent);
    if (r.status !== "pending") return r;
    if (d.now() - started + PREPARE_POLL_MS > PREPARE_WAIT_MS) return r;
    await d.sleep(PREPARE_POLL_MS);
  }
}

/** GET ?run=<id>&clip=<the clip sent>: a preparation the page is still waiting for → its answer, pending, or the failure */
export async function preparedOfRun(userId: string, runId: string, sentClip: string | null, given: Partial<PrepareDeps> = {}): Promise<PrepareResult> {
  const d: PrepareDeps = { ...DEFAULT_DEPS, ...given };
  if (!UUID_RE.test(runId)) throw new PrepareError(404, "No such run.");
  const view = await viewOf(d, userId, runId.toLowerCase());
  const wf = isObj(view.workflow) ? view.workflow : {};
  const m = manualModelOfWorkflow(typeof wf.slug === "string" ? wf.slug : null);
  if (!m) throw new PrepareError(400, "That run is not a preparation of Wan 3.0 or Seedance 2.5.");
  const inputs = isObj(view.inputs) ? view.inputs : {};
  const person = Array.isArray(inputs.characters) && isObj(inputs.characters[0]) ? inputs.characters[0] : {};
  const pictures = isObj(person.refAssets) ? (person.refAssets as PrepareBody["pictures"]) : {};
  return resultOf(m, view, { clip: sentClip ?? (typeof inputs.clip === "string" ? inputs.clip : ""), pictures });
}

// ── the reel → our stored copy ───────────────────────────────────────────────────────────────────────────────────
export type ReelClip = { reel_id: string; url: string; seconds: number; handle: string; poster: string | null };
export async function reelClip(userId: string, reelId: string): Promise<ReelClip> {
  const [{ getSource }, { copyMany }] = await Promise.all([import("@/lib/trending/source"), import("@/lib/trending/copy")]);
  const item = await getSource(userId).get(reelId);
  if (!item) throw new PrepareError(404, "This reel is gone from the feed (deleted, or no longer listed).");
  const media = item.media[0];
  if (item.type !== "reel" || media?.kind !== "video") throw new PrepareError(400, `${item.author_handle}: only reels can be done manually.`);
  const [file] = await copyMany(userId, [{ item, which: [0] }]);
  if (!file?.url) throw new PrepareError(502, "The reel could not be copied to our storage.");
  return {
    reel_id: item.id,
    url: file.url,
    seconds: media.duration_seconds ?? file.seconds ?? 0,
    handle: item.author_handle,
    poster: media.poster_url ?? null,
  };
}
