// The Studio's preparation — the server part (slice ST1, 2026-10-17; moved from M1's src/lib/playground/prepare.ts —
// opus5-changes/2026-10-17-studio/st1/BRIEF.md §2). SERVER ONLY.
//   reelClip(userId, reelId)  Do manually hands the Studio a reel's id (not a URL): the feed item → our stored copy
//                             (copy.ts copyMany — the store's shared copy when it landed, else the per-user copy first),
//                             as the copy-run route does → { url, seconds, handle, network, poster }. Nothing is spent.
//   prepareStudio(userId, body)   Prepare ≈ $0.01 / ≈ $0.05: the workflow's steps up to the model step on what is in the
//                             slots — ONE call of the run route (runWorkflowRoute, in-process, the session's user) with
//                             stopAfter = the step before the model step (prepareView.prepareStopOf: Wan `prompt`,
//                             Seedance `settings`), the run's id the page's own (it polls the steps meanwhile), then a
//                             short poll of the run view (≤ 120 s from the start) → the paused run's step outputs as the
//                             model's inputs (prepareView.preparedInputsOf), the notes, the prepared block, the clip the
//                             run measured. A clip over the workflow's cap is trimmed to its first `cap` seconds first
//                             (trimServer.trimClip — the copy-run's rule; the original stays). Still running at the
//                             deadline → { pending: true, run_id } and the page asks again (preparedOfRun). The Gemini
//                             calls are the app's (≈ a cent); the video step never starts. The run stays PAUSED until Run,
//                             Start over or a new Prepare cancels it (CHANGES §12.2: no expiry). `dry_run` → the run
//                             route's own dry run (nothing written, nothing spent).
//   prepareImage(userId, body)  (ST3, 2026-10-17) the Image built-in's Prepare: ONE run of builtin:image with stopAfter =
//                             `final` (its finished prompt — the writer's answer behind the template's opening and the two
//                             appends), the same page's id, the same wait → { inputs: { prompt }, notes, prepared }. The
//                             Gemini call is the app's (≈ a cent); the swap never starts. `dry_run` → the run route's.
//                             AR2 (2026-10-24): the same for builtin:image-edit (Nano Banana 2 · Grok Imagine Image 2.0 ·
//                             GPT Image 2 — `model` + its `settings`; every role a choice, the face too): stopped after
//                             its `final` (the writer's answer for that model), the edit never starts.
//                             EX1 (2026-10-25): `pictures` = the three slots (any picture of hers in each — an id or a
//                             URL); `extra_assets` = her extras by id (→ `extraAssets`), ≤ 5 with `extras`.
//   EX2 (2026-10-25) Video: `pictures` = the three slots (any picture of hers in each); `extra_assets` = her extras by id
//                             (→ the character entry's `extras`: Wan — the first props, ≤ 6 with `props`; Seedance — after
//                             the outfit, ≤ its extrasMax).
// Deps are injectable (scripts/workflows-routes-golden.mts sections M and IM drive this with the fake engine).

import { getRunRoute, getWorkflowRoute, runWorkflowRoute } from "@/app/api/workflows/_lib/handlers";
import { capOf } from "@/lib/trending/copyRun";
import { isTrimmed } from "@/components/trending/copy/copyModel";
import { ownStoragePathError } from "@/lib/upscaleStart";
import { isOwnStorageUrl } from "@/lib/media";
import { MAX_PROPS, PROP_LABEL_ERROR, propLabelOk } from "@/lib/wan/compose";
import { EXTRAS_MAX, IMAGE_WORKFLOW, TASK_MAX, imagePreparedOf, imageWorkflowInputsOf, type ImagePrepareBody, type ImageWorkflow } from "@/components/studio/imageView";
import { EDIT_MODELS, IMAGE_EDIT_WORKFLOW, editModelOf, editSettingsBody, isImageEditRef } from "@/lib/imageEdit/models";
import {
  preparedErrorOf, preparedInputsOf, preparedNotesOf, preparedOf, prepareStopOf, studioModelOfWorkflow,
  type PrepareAnswer, type PrepareBody, type StudioModel,
} from "@/components/studio/prepareView";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** the page's wait for the preparation (≤ 120 s) — the run route's own advance counts in it */
export const PREPARE_WAIT_MS = 120_000;
export const PREPARE_POLL_MS = 2_500;
/** the run's note (History shows it) */
export const PREPARE_NOTE = "Prepared in the Studio";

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
  /** the first `seconds` of a clip, as a new file of the user's (the original stays); `ownerIds` (OF1) = the account's
   *  owner-id set the source is checked against */
  trim: (o: { userId: string; ownerIds?: readonly string[]; url: string; start: number; seconds: number; requireVideo: boolean }) => Promise<{ url: string }>;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  /** a run id when the page sent none */
  newId: () => string;
};
const DEFAULT_DEPS: PrepareDeps = {
  runRoute: runWorkflowRoute,
  getRun: getRunRoute,
  getWorkflow: getWorkflowRoute,
  seconds: async (url) => (await import("@/lib/videoSeconds")).videoSeconds(url),
  trim: async (o) => (await import("@/lib/trimServer")).trimClip(o),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  now: () => Date.now(),
  newId: () => crypto.randomUUID(),
};

const ctxOf = (id: string) => ({ params: Promise.resolve({ id }) });
const asUser = (userId: string) => ({ requireUser: async () => ({ id: userId }) });
async function answerOf(res: Response): Promise<Obj> {
  const d = (await res.json().catch(() => null)) as Obj | null;
  if (!res.ok || !d) throw new PrepareError(res.status || 500, typeof d?.error === "string" ? d.error : `The run route answered ${res.status}.`, d && Array.isArray(d.errors) ? { errors: d.errors } : {});
  return d;
}

// ── the request ──────────────────────────────────────────────────────────────────────────────────────────────────
const strOrNull = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
/** the body → the request, or the refusal in words (pure; the files' owner is checked by the engine's character step and
 *  the measure step — here only that the clip is one of the user's files on our storage). `owner` = the account's id or
 *  its owner-id set (OF1 — the route passes user.ownerIds: a clip moved into the team keeps its former account's id) */
export function readPrepareBody(v: unknown, owner: string | readonly string[]): { ok: true; body: PrepareBody; m: StudioModel } | { ok: false; error: string } {
  if (!isObj(v)) return { ok: false, error: "Send { workflow, clip, character_id, outfit_id, pictures }." };
  const m = studioModelOfWorkflow(typeof v.workflow === "string" ? v.workflow : null);
  if (!m) return { ok: false, error: "workflow is builtin:video (Wan 3.0 Prime) or builtin:seedance (Seedance 2.5)." };
  const clip = strOrNull(v.clip);
  if (!clip) return { ok: false, error: "Pick a clip first." };
  if (ownStoragePathError(clip, owner)) return { ok: false, error: "The clip must be one of your files on our storage (a copied reel, an upload)." };
  const cid = typeof v.character_id === "string" ? v.character_id.trim().toLowerCase() : "";
  if (!UUID_RE.test(cid)) return { ok: false, error: "character_id is one of your characters' ids." };
  if (v.outfit_id !== null && v.outfit_id !== undefined && typeof v.outfit_id !== "string") return { ok: false, error: "outfit_id is an outfit's id, its picture's URL, or null." };
  if (v.id !== undefined && v.id !== null && (typeof v.id !== "string" || !UUID_RE.test(v.id))) return { ok: false, error: "id is a UUID." };
  const pics = isObj(v.pictures) ? v.pictures : {};
  const pictures: PrepareBody["pictures"] = {};
  for (const role of ["face", "body", "expressions"] as const) {
    const u = strOrNull(pics[role]);
    if (u) pictures[role] = u;
    else if (pics[role] === null && role !== "face") pictures[role] = null; // ST4: "No picture" — the role left out
  }
  const extra = typeof v.extra === "string" ? v.extra.replace(/\s+/g, " ").trim() : "";
  if (extra.length > 1000) return { ok: false, error: "The note is at most 1000 characters." };
  // EX2: her extras by id (the character step checks they are hers)
  if (v.extra_assets !== undefined && v.extra_assets !== null && !Array.isArray(v.extra_assets)) return { ok: false, error: "extra_assets are ids of her extra pictures." };
  const her = [...new Set((Array.isArray(v.extra_assets) ? v.extra_assets : []).filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim().toLowerCase()))];
  if (her.some((x) => !UUID_RE.test(x))) return { ok: false, error: "extra_assets are ids of her extra pictures." };
  if (her.length > m.extrasMax) return { ok: false, error: `Her extras: at most ${m.extrasMax} for ${m.label}.` };
  const voice = m.key === "seedance" ? strOrNull(v.voice) : null;
  // Wan only (ST3 scope extension): the labelled props (≤ 6, our storage, a label compose takes) and the background
  let props: { url: string; label: string }[] = [];
  if (m.key === "wan" && v.props !== undefined && v.props !== null) {
    if (!Array.isArray(v.props) || v.props.length > MAX_PROPS) return { ok: false, error: `props is a list of at most ${MAX_PROPS} { url, label }.` };
    for (const p of v.props) {
      if (!isObj(p) || typeof p.url !== "string" || !isOwnStorageUrl(p.url)) return { ok: false, error: "Every prop is one of your files on our storage." };
      if (!propLabelOk(p.label)) return { ok: false, error: PROP_LABEL_ERROR };
      props.push({ url: p.url, label: (p.label as string).trim() });
    }
  }
  if (m.key !== "wan") props = [];
  if (m.key === "wan" && her.length + props.length > MAX_PROPS) return { ok: false, error: `Her extras and the props: at most ${MAX_PROPS} together (Wan reads each as a labelled picture).` };
  const bg = m.key === "wan" ? strOrNull(v.background_id) : null;
  if (bg && !UUID_RE.test(bg)) return { ok: false, error: "background_id is a background's id." };
  return {
    ok: true,
    m,
    body: {
      workflow: m.workflow, clip, character_id: cid, outfit_id: strOrNull(v.outfit_id), pictures,
      ...(her.length ? { extra_assets: her } : {}),
      ...(voice ? { voice } : {}), ...(extra ? { extra } : {}),
      ...(props.length ? { props } : {}), ...(bg ? { background_id: bg.toLowerCase() } : {}),
      ...(typeof v.id === "string" ? { id: v.id.toLowerCase() } : {}),
      ...(v.dry_run === true ? { dry_run: true } : {}),
    },
  };
}

/** the workflow's inputs for the request (the character step's entry: characterId · outfitId · refAssets — ids or URLs) */
export function workflowInputsOf(m: StudioModel, b: PrepareBody, clip: string): Obj {
  const person: Obj = { characterId: b.character_id, outfitId: b.outfit_id };
  if (Object.keys(b.pictures).length) person.refAssets = { ...b.pictures };
  if (b.extra_assets?.length) person.extras = [...b.extra_assets];
  return {
    clip,
    characters: [person],
    ...(b.extra ? { extra: b.extra } : {}),
    ...(m.key === "seedance" && b.voice ? { voice: b.voice } : {}),
    ...(m.key === "wan" && b.props?.length ? { props: b.props.map((p) => ({ url: p.url, label: p.label })) } : {}),
    ...(m.key === "wan" && b.background_id ? { backgroundId: b.background_id } : {}),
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
  | { status: "pending"; pending: true; run_id: string; workflow: StudioModel["workflow"]; notes: string[] }
  | { status: "dry_run"; dry_run: true; workflow: StudioModel["workflow"]; stop_after: string; inputs: Obj; estimate: unknown; steps: unknown };

/** a run view → the answer (paused), the pending state, or a PrepareError with the failed step's words */
function resultOf(m: StudioModel, view: Obj, sent: { pictures: PrepareBody["pictures"] }): PrepareResult {
  const v = view as unknown as Parameters<typeof preparedInputsOf>[1];
  const status = String(view.status ?? "");
  if (status === "paused" || status === "done") {
    const ran = isObj(view.inputs) && typeof view.inputs.clip === "string" ? view.inputs.clip : null;
    return { status: "paused", run_id: v.id, workflow: m.workflow, inputs: preparedInputsOf(m, v), notes: preparedNotesOf(m, v, sent), prepared: preparedOf(v), clip: ran };
  }
  if (status === "failed" || status === "cancelled") throw new PrepareError(422, preparedErrorOf(v), { run_id: v.id });
  return { status: "pending", pending: true, run_id: v.id, workflow: m.workflow, notes: [] };
}

async function viewOf(d: PrepareDeps, userId: string, runId: string): Promise<Obj> {
  return answerOf(await d.getRun(new Request(`http://local/api/workflows/runs/${runId}`), ctxOf(runId), asUser(userId)));
}

/** Prepare (see the header). `opts.ownerIds` (OF1) = the account's owner-id set the clip's trim checks (the route's
 *  user.ownerIds); the trimmed copy lands under the account. */
export async function prepareStudio(
  userId: string,
  body: PrepareBody,
  m: StudioModel,
  given: Partial<PrepareDeps> = {},
  opts: { ownerIds?: readonly string[] } = {},
): Promise<PrepareResult> {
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
        clip = (await d.trim({ userId, ...(opts.ownerIds ? { ownerIds: opts.ownerIds } : {}), url: clip, start: 0, seconds: cap, requireVideo: true })).url;
      } catch (e) {
        throw new PrepareError(502, `The clip could not be trimmed to ${cap} s (${e instanceof Error ? e.message : String(e)}).`);
      }
    }
  }
  // the run's id is the page's (or ours): the run route takes it — a second send of the same id is refused, never a
  // second run
  const runBody = {
    inputs: workflowInputsOf(m, body, clip),
    characterId: body.character_id,
    stopAfter,
    note: PREPARE_NOTE,
    ...(body.dry_run ? { dryRun: true } : { id: body.id ?? d.newId() }),
  };
  const a = await answerOf(await d.runRoute(new Request("http://local/run", { method: "POST", body: JSON.stringify(runBody) }), ctxOf(m.workflow), asUser(userId)));
  if (a.dryRun === true) {
    return { status: "dry_run", dry_run: true, workflow: m.workflow, stop_after: String(a.stopAfter ?? stopAfter), inputs: isObj(a.inputs) ? a.inputs : {}, estimate: a.estimate ?? null, steps: a.steps ?? null };
  }
  const runId = String(a.id ?? "").toLowerCase();
  if (!UUID_RE.test(runId)) throw new PrepareError(500, "The preparation was not started.");
  const sent = { pictures: body.pictures };
  // the run route's answer carries no step outputs: read the view, then poll while it is live (≤ the page's wait)
  for (;;) {
    const view = await viewOf(d, userId, runId);
    const r = resultOf(m, view, sent);
    if (r.status !== "pending") return r;
    if (d.now() - started + PREPARE_POLL_MS > PREPARE_WAIT_MS) return r;
    await d.sleep(PREPARE_POLL_MS);
  }
}

/** GET ?run=<id>: a preparation the page is still waiting for → its answer, pending, or the failure */
export async function preparedOfRun(userId: string, runId: string, given: Partial<PrepareDeps> = {}): Promise<PrepareResult | ImagePrepareResult> {
  const d: PrepareDeps = { ...DEFAULT_DEPS, ...given };
  if (!UUID_RE.test(runId)) throw new PrepareError(404, "No such run.");
  const view = await viewOf(d, userId, runId.toLowerCase());
  const wf = isObj(view.workflow) ? view.workflow : {};
  if (wf.slug === "image" || wf.slug === IMAGE_WORKFLOW || isImageEditRef(wf.slug)) {
    const inputs = isObj(view.inputs) ? view.inputs : {};
    const workflow: ImageWorkflow = isImageEditRef(wf.slug) ? IMAGE_EDIT_WORKFLOW : IMAGE_WORKFLOW;
    return imageResultOf(view, { pictures: isObj(inputs.refAssets) ? (inputs.refAssets as ImagePrepareBody["pictures"]) : {}, outfitId: typeof inputs.outfitId === "string" ? inputs.outfitId : null }, workflow);
  }
  const m = studioModelOfWorkflow(typeof wf.slug === "string" ? wf.slug : null);
  if (!m) throw new PrepareError(400, "That run is not a preparation of Wan 3.0 Prime or Seedance 2.5.");
  const inputs = isObj(view.inputs) ? view.inputs : {};
  const person = Array.isArray(inputs.characters) && isObj(inputs.characters[0]) ? inputs.characters[0] : {};
  const pictures = isObj(person.refAssets) ? (person.refAssets as PrepareBody["pictures"]) : {};
  return resultOf(m, view, { pictures });
}

/** GET ?run=<id>&steps=1: a preparation's step statuses while the page waits (the run's row is written a moment after
 *  the POST — its trim, the definition read; before that the answer is an empty list, never a 404 the console logs) */
export async function prepareStepsOf(userId: string, runId: string, given: Partial<PrepareDeps> = {}): Promise<{ steps: { key: string; title: string; status: string }[] }> {
  const d: PrepareDeps = { ...DEFAULT_DEPS, ...given };
  if (!UUID_RE.test(runId)) return { steps: [] };
  const res = await d.getRun(new Request(`http://local/api/workflows/runs/${runId}`), ctxOf(runId.toLowerCase()), asUser(userId));
  if (res.status === 404) return { steps: [] };
  const v = await answerOf(res);
  const steps = Array.isArray(v.steps) ? (v.steps as Obj[]) : [];
  return { steps: steps.map((x) => ({ key: String(x.key ?? ""), title: String(x.title ?? ""), status: String(x.status ?? "") })) };
}

// ── the Image built-in (ST3) ─────────────────────────────────────────────────────────────────────────────────────
export type ImagePrepareResult =
  | ({ status: "paused" } & ReturnType<typeof imagePreparedOf>)
  | { status: "pending"; pending: true; run_id: string; workflow: ImageWorkflow; notes: string[] }
  | { status: "dry_run"; dry_run: true; workflow: ImageWorkflow; stop_after: string; inputs: Obj; estimate: unknown; steps: unknown };
const LABEL_URL = "must be one of your files on our storage";
/** the Image body → the request, or the refusal in words (pure; the pictures' owner is checked by the engine). AR2:
 *  builtin:image-edit takes `model` (one of the three edit models) and its `settings`; the face may be left out too */
export function readImagePrepareBody(v: unknown): { ok: true; body: ImagePrepareBody } | { ok: false; error: string } {
  if (!isObj(v) || (v.workflow !== IMAGE_WORKFLOW && v.workflow !== IMAGE_EDIT_WORKFLOW)) return { ok: false, error: "workflow is builtin:image or builtin:image-edit." };
  const edit = v.workflow === IMAGE_EDIT_WORKFLOW;
  const em = edit ? editModelOf(typeof v.model === "string" ? v.model : null) : null;
  if (edit && !em) return { ok: false, error: `model is one of ${EDIT_MODELS.map((m) => m.id).join(", ")}.` };
  if (edit && v.settings !== undefined && v.settings !== null && !isObj(v.settings)) return { ok: false, error: "settings is an object of the model's own settings." };
  const photo = strOrNull(v.photo);
  if (!photo) return { ok: false, error: "Pick a photo first." };
  if (!isOwnStorageUrl(photo)) return { ok: false, error: `The photo ${LABEL_URL} (a History picture, a copied post, an upload).` };
  const cid = typeof v.character_id === "string" ? v.character_id.trim().toLowerCase() : "";
  if (!UUID_RE.test(cid)) return { ok: false, error: "character_id is one of your characters' ids." };
  if (v.outfit_id !== null && v.outfit_id !== undefined && (typeof v.outfit_id !== "string" || !UUID_RE.test(v.outfit_id))) return { ok: false, error: "outfit_id is an outfit's id, or null." };
  if (v.id !== undefined && v.id !== null && (typeof v.id !== "string" || !UUID_RE.test(v.id))) return { ok: false, error: "id is a UUID." };
  const pics = isObj(v.pictures) ? v.pictures : {};
  const pictures: ImagePrepareBody["pictures"] = {};
  // AR1: every slot a choice — an id / a URL, or null = not sent (the face cannot be for Qwen: its head swap is built on
  // it; AR2: for the edit models it can). EX1: any picture of hers in any slot (the engine checks she owns it).
  for (const role of ["face", "body", "expressions"] as const) {
    const u = strOrNull(pics[role]);
    if (u) pictures[role] = u;
    else if (pics[role] === null && (role !== "face" || edit)) pictures[role] = null;
  }
  // EX1: her extras by id
  const her = Array.isArray(v.extra_assets) ? v.extra_assets.filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim().toLowerCase()) : [];
  if (her.some((x) => !UUID_RE.test(x))) return { ok: false, error: "extra_assets are ids of her extra pictures." };
  const extras = Array.isArray(v.extras) ? v.extras.filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim()) : [];
  if (extras.length + her.length > EXTRAS_MAX) return { ok: false, error: `Extras: at most ${EXTRAS_MAX} pictures (hers and the others together).` };
  if (extras.some((x) => !isOwnStorageUrl(x))) return { ok: false, error: `Every extra ${LABEL_URL}.` };
  const task = typeof v.task === "string" ? v.task.trim() : "";
  if (task.length > TASK_MAX) return { ok: false, error: `The notes are at most ${TASK_MAX} characters.` };
  return {
    ok: true,
    body: {
      workflow: edit ? IMAGE_EDIT_WORKFLOW : IMAGE_WORKFLOW, photo, character_id: cid, outfit_id: typeof v.outfit_id === "string" ? v.outfit_id.toLowerCase() : null, pictures,
      ...(her.length ? { extra_assets: [...new Set(her)] } : {}), extras,
      ...(task ? { task } : {}), ...(typeof v.id === "string" ? { id: v.id.toLowerCase() } : {}), ...(v.dry_run === true ? { dry_run: true } : {}),
      ...(em ? { model: em.id, settings: editSettingsBody(em, isObj(v.settings) ? v.settings : null) } : {}),
    },
  };
}
function imageResultOf(view: Obj, sent: { pictures: ImagePrepareBody["pictures"]; outfitId: string | null }, workflow: ImageWorkflow = IMAGE_WORKFLOW): ImagePrepareResult {
  const v = view as unknown as Parameters<typeof imagePreparedOf>[0];
  const status = String(view.status ?? "");
  if (status === "paused" || status === "done") return { status: "paused", ...imagePreparedOf(v, sent, workflow) };
  if (status === "failed" || status === "cancelled") throw new PrepareError(422, preparedErrorOf(v), { run_id: v.id });
  return { status: "pending", pending: true, run_id: v.id, workflow, notes: [] };
}
/** the Image built-in's Prepare (see the header) — AR2: and builtin:image-edit's (body.workflow) */
export async function prepareImage(userId: string, body: ImagePrepareBody, given: Partial<PrepareDeps> = {}): Promise<ImagePrepareResult> {
  const d: PrepareDeps = { ...DEFAULT_DEPS, ...given };
  const started = d.now();
  const ref: ImageWorkflow = body.workflow;
  const def = await definitionOf(d, userId, ref);
  const stopAfter = prepareStopOf(def);
  if (!stopAfter) throw new PrepareError(500, "This workflow has no paid step to stop before.");
  const runBody = {
    inputs: imageWorkflowInputsOf(body),
    characterId: body.character_id,
    stopAfter,
    note: PREPARE_NOTE,
    ...(body.dry_run ? { dryRun: true } : { id: body.id ?? d.newId() }),
  };
  const a = await answerOf(await d.runRoute(new Request("http://local/run", { method: "POST", body: JSON.stringify(runBody) }), ctxOf(ref), asUser(userId)));
  if (a.dryRun === true) {
    return { status: "dry_run", dry_run: true, workflow: ref, stop_after: String(a.stopAfter ?? stopAfter), inputs: isObj(a.inputs) ? a.inputs : {}, estimate: a.estimate ?? null, steps: a.steps ?? null };
  }
  const runId = String(a.id ?? "").toLowerCase();
  if (!UUID_RE.test(runId)) throw new PrepareError(500, "The preparation was not started.");
  const sent = { pictures: body.pictures, outfitId: body.outfit_id };
  for (;;) {
    const r = imageResultOf(await viewOf(d, userId, runId), sent, ref);
    if (r.status !== "pending") return r;
    if (d.now() - started + PREPARE_POLL_MS > PREPARE_WAIT_MS) return r;
    await d.sleep(PREPARE_POLL_MS);
  }
}

// ── the reel → our stored copy ───────────────────────────────────────────────────────────────────────────────────
export type ReelClip = { reel_id: string; url: string; seconds: number; handle: string; network: string; poster: string | null };
export async function reelClip(userId: string, reelId: string): Promise<ReelClip> {
  const [{ getSource }, { copyMany }] = await Promise.all([import("@/lib/trending/source"), import("@/lib/trending/copy")]);
  const item = await getSource(userId).get(reelId);
  if (!item) throw new PrepareError(404, "This reel is gone from the feed (deleted, or no longer listed).");
  const media = item.media[0];
  if (item.type !== "reel" || media?.kind !== "video") throw new PrepareError(400, `${item.author_handle}: only a reel goes into Video mode.`);
  const [file] = await copyMany(userId, [{ item, which: [0] }]);
  if (!file?.url) throw new PrepareError(502, "The reel could not be copied to our storage.");
  return {
    reel_id: item.id,
    url: file.url,
    seconds: media.duration_seconds ?? file.seconds ?? 0,
    handle: item.author_handle,
    network: String(item.network ?? ""),
    poster: media.poster_url ?? null,
  };
}
