// Reviews — the store (Hairline A1, 2026-10-12). SERVER ONLY (the service-role client, every read and write scoped to the
// user). One module for both doors: the MCP tools (src/lib/mcp/tools/reviews.ts — present / get / list / close) and the
// app's routes (src/app/api/reviews/** — the board, the marks, Send, Queue). The table is supabase/phase-au-reviews.sql.
//   createReview     present_review: validates the items of the kind, the character is the user's, number = max + 1 per
//                    (user, kind) — the unique index decides a clash, retried
//   patchReview      the marks (merged; null clears one) + the settings changes while the review is waiting; a field that
//                    `reprices` asks the engine again (estimate_factor); marked_at
//   sendReview       the other kinds: status marked, locked (CHANGES §5 "Acted on")
//   queueReview      a plan: LOCKED FIRST (conditional on waiting — two clicks start one run), then ONE workflow run with the
//                    approved items through the engine's run route (the UI's own entry: its validation, its estimate, the
//                    worker's wake); the run's id → run_ids; a refused run unlocks the review again (D16: no confirm)
//   closeReview      close_review: done / cancelled (+ run ids)
//   afterRunSettled  the settle hook (src/lib/workflows/settleHook.ts): a queued plan whose run ended → done, and the app
//                    makes the Results review for that run (created_by 'app', the same run id in run_ids; made once)
//   settleDue        the same check on read (the board, get_review): a run that ended outside a settle (an LLM step
//                    failing in the tick) still closes its plan
// The engine is reached through ReviewsDeps (the golden swaps in a fake): its run route for a run, its store's reads for
// the run's children and their jobs. Nothing here writes a run, a step or a job.
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  Decisions as DecisionsSchema,
  REVIEW_COLUMNS,
  REVIEW_LIMITS,
  isUuid,
  validateItems,
  type CustomItem,
  type Decisions,
  type DecisionsPatch,
  type ItemDecision,
  type PlanItem,
  type PresentInput,
  type ResultOutput,
  type ResultsItem,
  type ReviewItem,
  type ReviewKind,
  type ReviewRow,
  type ReviewStatus,
  type Settings,
} from "@/lib/reviews/types";
import { capFit, columnOf, countsOf, customDone, effectiveOutfit, fieldsNow, markKeys, markOf, planEstimate, KIND_LABEL, shortRun } from "@/lib/reviews/logic";
import { runShortId } from "@/lib/displayIds";
import { avatarOf, slotFaces } from "@/lib/characterAvatarServer";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** A refusal with an HTTP status (the routes answer it; the MCP tool turns it into words). */
export class ReviewError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "ReviewError";
    this.status = status;
  }
}

// ── the engine, behind a seam ─────────────────────────────────────────────────────────────────────────────────────
export type RunStart = { workflow: string; inputs: Obj; items: Obj[]; characterId: string | null; note: string; stopAfter?: string };
/** SD1 (2026-10-15 — docs/SEEDANCE25_HANDOFF.md §6 rule 1, "the human checkpoint stays"): the step a queued plan's run
 *  pauses after, per workflow — Video · Seedance 2.5 stops once its prompt is written and patched, so it is read before
 *  anything is paid (the run view's Continue / the agent's continue_run go on) */
export const PLAN_STOP_AFTER: Readonly<Record<string, string>> = { "builtin:seedance": "patches" };
export type RunState = { id: string; status: string; parentRunId: string | null; items: number; itemsDone: number; paidUsd: number; estimatedUsd: number };
export type ChildResult = { itemIndex: number; status: string; error: string | null; outputs: { url: string | null; posterUrl: string | null; status: string; error: string | null }[] };
export type ReviewsDeps = {
  /** start ONE run (a batch with items) → its id, or a refusal in words */
  startRun: (admin: SupabaseClient, userId: string, run: RunStart) => Promise<{ id: string } | { error: string; status: number }>;
  /** the engine's estimate of one item at these inputs (null = it cannot price it) */
  estimateOne: (admin: SupabaseClient, userId: string, workflow: string, inputs: Obj, item: Obj) => Promise<number | null>;
  /** the workflow's input keys (null = no such workflow) */
  workflowInputs: (admin: SupabaseClient, userId: string, workflow: string) => Promise<string[] | null>;
  readRun: (admin: SupabaseClient, userId: string, runId: string) => Promise<RunState | null>;
  readChildren: (admin: SupabaseClient, userId: string, runId: string) => Promise<ChildResult[]>;
  now: () => number;
};

async function handlersModule() {
  return import("@/app/api/workflows/_lib/handlers");
}
/** call one of the workflow routes' handlers as this user (the session is the caller's own — the route checked it) */
async function asUser(userId: string, path: string, method: string, body: Obj | null, id: string, which: "run" | "get"): Promise<{ status: number; body: Obj }> {
  const h = await handlersModule();
  const req = new Request(`http://reviews.local${path}`, {
    method,
    headers: { "content-type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const ctx = { params: Promise.resolve({ id }) };
  // advanceRun: a no-op here — the run is created and woken; the browser nudges it through /api/workflows/advance (that
  // route carries the ffmpeg + sharp tracing a measure step needs) and the minute tick takes what is left
  const given = { requireUser: async () => ({ id: userId }), ...(which === "run" ? { advanceRun: async () => ({}) as never } : {}) };
  const res = which === "run" ? await h.runWorkflowRoute(req, ctx, given) : await h.getWorkflowRoute(req, ctx, given);
  const out = (await res.json().catch(() => ({}))) as Obj;
  return { status: res.status, body: out };
}

const DEFAULT_DEPS: ReviewsDeps = {
  startRun: async (_admin, userId, run) => {
    const r = await asUser(userId, `/api/workflows/${encodeURIComponent(run.workflow)}/run`, "POST", {
      inputs: run.inputs,
      items: run.items,
      ...(run.characterId ? { characterId: run.characterId } : {}),
      note: run.note,
      ...(run.stopAfter ? { stopAfter: run.stopAfter } : {}),
    }, run.workflow, "run");
    if (r.status >= 400 || typeof r.body.id !== "string") return { error: String(r.body.error ?? `the run was not started (HTTP ${r.status})`), status: r.status >= 400 ? r.status : 500 };
    return { id: r.body.id };
  },
  estimateOne: async (_admin, userId, workflow, inputs, item) => {
    const r = await asUser(userId, `/api/workflows/${encodeURIComponent(workflow)}/run`, "POST", { inputs, items: [item], dryRun: true }, workflow, "run");
    const usd = isObj(r.body.estimate) ? Number(r.body.estimate.usd) : NaN;
    return r.status < 400 && Number.isFinite(usd) ? usd : null;
  },
  workflowInputs: async (_admin, userId, workflow) => {
    const r = await asUser(userId, `/api/workflows/${encodeURIComponent(workflow)}`, "GET", null, workflow, "get");
    const inputs = isObj(r.body.definition) && Array.isArray(r.body.definition.inputs) ? r.body.definition.inputs : null;
    return r.status < 400 && inputs ? inputs.map((i) => (isObj(i) ? String(i.key) : "")).filter(Boolean) : null;
  },
  readRun: async (admin, userId, runId) => {
    const store = await import("@/lib/workflows/store");
    const r = await store.getRun(admin, userId, runId);
    if (!r) return null;
    const counts = (r.counts ?? {}) as Obj;
    const cost = (r.cost ?? {}) as Obj;
    return {
      id: r.id,
      status: r.status,
      parentRunId: r.parent_run_id ?? null,
      items: Number(counts.items ?? 0) || 0,
      itemsDone: Number(counts.itemsDone ?? 0) || 0,
      paidUsd: Number(cost.paidUsd ?? 0) + Number(cost.llmUsd ?? 0) || 0,
      estimatedUsd: Number(cost.estimatedUsd ?? 0) || 0,
    };
  },
  readChildren: async (admin, userId, runId) => {
    const store = await import("@/lib/workflows/store");
    const kids = await store.listChildren(admin, runId);
    const links = kids.length ? await store.readChildLinks(admin, kids.map((k) => k.id)) : new Map<string, string[]>();
    const ids = [...links.values()].flat();
    const jobs = ids.length ? await store.readJobBriefs(admin, userId, ids) : new Map();
    return kids.map((k) => ({
      itemIndex: Number(k.item_index ?? 0),
      status: String(k.status),
      error: typeof k.error === "string" ? k.error : null,
      outputs: (links.get(k.id) ?? []).map((g) => {
        const j = jobs.get(g);
        return { url: j?.url ?? null, posterUrl: j?.posterUrl ?? null, status: j?.status ?? "gone", error: j?.error ?? null };
      }),
    }));
  },
  now: () => Date.now(),
};
let overrides: Partial<ReviewsDeps> | null = null;
/** The golden: a fake engine (null = the real one). */
export function setReviewsDeps(d: Partial<ReviewsDeps> | null): void {
  overrides = d;
}
const deps = (): ReviewsDeps => ({ ...DEFAULT_DEPS, ...(overrides ?? {}) });

// ── rows ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const EMPTY_DECISIONS: Decisions = { items: {}, settings_changes: {} };
export function normRow(raw: Obj): ReviewRow {
  const d = DecisionsSchema.safeParse(raw.decisions ?? {});
  return {
    ...(raw as unknown as ReviewRow),
    settings: (isObj(raw.settings) ? raw.settings : {}) as Settings,
    items: (Array.isArray(raw.items) ? raw.items : []) as ReviewItem[],
    decisions: d.success ? d.data : { ...EMPTY_DECISIONS },
    run_ids: Array.isArray(raw.run_ids) ? (raw.run_ids as string[]) : [],
  };
}
const iso = (ms: number) => new Date(ms).toISOString();
const dbErr = (what: string, e: { message?: string; code?: string }) => {
  const missing = e.code === "42P01" || e.code === "PGRST205";
  return new ReviewError(missing ? `${what}: the reviews table is missing — run supabase/phase-au-reviews.sql` : `${what}: ${e.message ?? "database error"}`, 500);
};

export async function readReview(admin: SupabaseClient, userId: string, id: string): Promise<ReviewRow | null> {
  if (!isUuid(id)) return null;
  const { data, error } = await admin.from("reviews").select(REVIEW_COLUMNS).eq("id", id.toLowerCase()).eq("user_id", userId).maybeSingle();
  if (error) throw dbErr("reviews read", error);
  return data ? normRow(data as Obj) : null;
}
async function mustRead(admin: SupabaseClient, userId: string, id: string): Promise<ReviewRow> {
  const r = await readReview(admin, userId, id);
  if (!r) throw new ReviewError(`No review "${id}" in this account (list_reviews has them).`, 404);
  return r;
}
/** a conditional update: only while the row still has `status` (null = it moved under us) */
async function writeIf(admin: SupabaseClient, r: ReviewRow, statuses: ReviewStatus[], patch: Obj, sameVersion = false): Promise<ReviewRow | null> {
  let q = admin
    .from("reviews")
    .update({ ...patch, updated_at: iso(Math.max(deps().now(), Date.parse(r.updated_at) + 1)) })
    .eq("id", r.id)
    .eq("user_id", r.user_id)
    .in("status", statuses);
  // the marks: only over the version they were merged into (two PATCHes at once must not lose one)
  if (sameVersion) q = q.eq("updated_at", r.updated_at);
  const { data, error } = await q.select(REVIEW_COLUMNS);
  if (error) throw dbErr("reviews write", error);
  const row = (data ?? [])[0];
  return row ? normRow(row as Obj) : null;
}

// ── create ────────────────────────────────────────────────────────────────────────────────────────────────────────
export async function createReview(
  admin: SupabaseClient,
  userId: string,
  input: PresentInput,
  opts: { createdBy?: "agent" | "app"; runIds?: string[]; titleOf?: (n: number) => string } = {},
): Promise<ReviewRow> {
  const v = validateItems(input.kind, input.items);
  if (!v.ok) throw new ReviewError(`Not presented — fix these:\n${v.problems.slice(0, 20).map((p) => `- ${p}`).join("\n")}${v.problems.length > 20 ? `\n- … ${v.problems.length - 20} more` : ""}`);
  if (input.character_id) {
    const { data, error } = await admin.from("characters").select("id").eq("id", input.character_id.toLowerCase()).eq("user_id", userId).maybeSingle();
    if (error) throw dbErr("characters read", error);
    if (!data) throw new ReviewError(`No character "${input.character_id}" in this account (list_characters has them). Not presented.`, 404);
  }
  const fields = input.settings?.fields ?? [];
  const fieldKeys = fields.map((f) => f.key);
  if (new Set(fieldKeys).size !== fieldKeys.length) throw new ReviewError("settings.fields: every field has its own key. Not presented.");
  for (const f of fields) {
    if (f.kind === "seg" && !(f.options ?? []).some((o) => o === f.value)) throw new ReviewError(`settings.fields "${f.key}": a seg field's value is one of its options. Not presented.`);
  }
  if (input.kind === "plan" && !input.workflow_id) throw new ReviewError("A plan names the workflow its Queue runs (workflow_id: builtin:video, builtin:image or a workflow id). Not presented.");
  for (let attempt = 0; attempt < 6; attempt++) {
    const { data: top, error: e1 } = await admin
      .from("reviews")
      .select("number")
      .eq("user_id", userId)
      .eq("kind", input.kind)
      .order("number", { ascending: false })
      .limit(1);
    if (e1) throw dbErr("reviews read", e1);
    const number = (Number((top ?? [])[0]?.number) || 0) + 1;
    const now = iso(deps().now());
    const row = {
      user_id: userId,
      number,
      kind: input.kind,
      title: opts.titleOf ? opts.titleOf(number) : input.title,
      character_id: input.character_id?.toLowerCase() ?? null,
      workflow_id: input.workflow_id ?? null,
      model: input.model ?? null,
      settings: input.settings ?? {},
      items: v.items,
      decisions: EMPTY_DECISIONS,
      status: "waiting",
      run_ids: opts.runIds ?? [],
      note: input.note?.trim() ? input.note.trim() : null,
      created_by: opts.createdBy ?? "agent",
      created_at: now,
      updated_at: now,
    };
    const { data, error } = await admin.from("reviews").insert(row).select(REVIEW_COLUMNS);
    if (error?.code === "23505") continue; // another review took that number: take the next
    if (error) throw dbErr("reviews insert", error);
    return normRow((data ?? [])[0] as Obj);
  }
  throw new ReviewError("Could not number the review (too many at once) — try again.", 409);
}

// ── list ──────────────────────────────────────────────────────────────────────────────────────────────────────────
export type ListOpts = { status?: ReviewStatus | ReviewStatus[]; kind?: ReviewKind; limit?: number; cursor?: string | null };
/** newest first; cursor = the last row's created_at (the next page is older). */
export async function listReviews(admin: SupabaseClient, userId: string, o: ListOpts = {}): Promise<{ reviews: ReviewRow[]; next_cursor: string | null }> {
  const limit = Math.max(1, Math.min(REVIEW_LIMITS.listLimit * 4, Math.round(o.limit ?? REVIEW_LIMITS.listLimit)));
  let q = admin.from("reviews").select(REVIEW_COLUMNS).eq("user_id", userId);
  if (o.status) q = Array.isArray(o.status) ? q.in("status", o.status) : q.eq("status", o.status);
  if (o.kind) q = q.eq("kind", o.kind);
  if (o.cursor) q = q.lt("created_at", o.cursor);
  const { data, error } = await q.order("created_at", { ascending: false }).limit(limit + 1);
  if (error) throw dbErr("reviews list", error);
  const rows = (data ?? []).map((r) => normRow(r as Obj));
  const more = rows.length > limit;
  const page = rows.slice(0, limit);
  return { reviews: page, next_cursor: more ? page[page.length - 1].created_at : null };
}

// ── the marks ─────────────────────────────────────────────────────────────────────────────────────────────────────
/** Check one item's (or output's) mark against the review: the key exists, the words fit the kind, picks are options. */
function checkMark(r: ReviewRow, key: string, m: ItemDecision): string | null {
  const keys = new Set(markKeys(r.kind, r.items));
  if (!keys.has(key)) return `"${key}" is not an item of this review`;
  if (r.kind === "results") {
    const o = (r.items as ResultsItem[]).flatMap((it) => it.outputs).find((x) => x.id === key);
    if (o?.status === "failed" && m.decision) return `${key} failed — a failed output cannot be marked`;
    if (m.decision && m.decision !== "yes" && m.decision !== "no") return `${key}: yes or no`;
  }
  if (r.kind === "plan" && m.decision && m.decision !== "approved" && m.decision !== "rejected") return `${key}: approved or rejected`;
  if (r.kind === "sources" && m.decision && m.decision !== "use" && m.decision !== "skip") return `${key}: use or skip`;
  if (r.kind === "compare" && m.pick && !["before", "after", "neither"].includes(m.pick)) return `${key}: before, after or neither`;
  if (r.kind === "custom") {
    const it = r.items.find((x) => x.key === key) as CustomItem | undefined;
    // R1: a mark item takes good / fix / skip (+ a note); the other custom choices never take those words
    if (it?.choice === "mark" && m.decision && !["good", "fix", "skip"].includes(m.decision)) return `${key}: good, fix or skip`;
    if (it && it.choice !== "mark" && (m.decision === "good" || m.decision === "fix")) return `${key}: good / fix is for a mark item`;
    const ids = new Set(it ? (it.options ?? []).map((x) => x.id) : []);
    if (m.pick && !ids.has(m.pick)) return `${key}: "${m.pick}" is not one of its options`;
    if (m.rank && m.rank.some((x) => !ids.has(x))) return `${key}: the ranking names an option it does not have`;
    if (m.rank && new Set(m.rank).size !== m.rank.length) return `${key}: an option is ranked twice`;
  }
  return null;
}

/** The marks + the settings changes (CHANGES §5 "Behaviour (frame)"), while the review waits. Merged into the row as
 *  read and written only over that version (updated_at) — a clash (another mark landed meanwhile) merges again. */
export async function patchReview(admin: SupabaseClient, userId: string, id: string, patch: DecisionsPatch): Promise<ReviewRow> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const r = await mustRead(admin, userId, id);
    if (r.status !== "waiting" || r.locked_at) throw new ReviewError(`This review is ${r.status === "waiting" ? "locked" : r.status} — the marks can no longer change.`, 409);
    const items: Record<string, ItemDecision> = { ...(r.decisions.items ?? {}) };
    const problems: string[] = [];
    for (const [k, m] of Object.entries(patch.items ?? {})) {
      if (m === null) {
        delete items[k];
        continue;
      }
      const p = checkMark(r, k, m);
      if (p) problems.push(p);
      else {
        const clean = Object.fromEntries(Object.entries(m).filter(([, v]) => v !== undefined)) as ItemDecision;
        if (Object.keys(clean).length) items[k] = clean;
        else delete items[k];
      }
    }
    const changes = { ...(r.decisions.settings_changes ?? {}) };
    let reprice = false;
    for (const [k, v] of Object.entries(patch.settings_changes ?? {})) {
      const f = (r.settings.fields ?? []).find((x) => x.key === k);
      if (!f) {
        problems.push(`settings: no field "${k}"`);
        continue;
      }
      if (f.kind !== "seg") {
        problems.push(`settings "${k}": only a seg field can be changed here`);
        continue;
      }
      if (!(f.options ?? []).some((o) => o === v)) {
        problems.push(`settings "${k}": one of ${(f.options ?? []).join(", ")}`);
        continue;
      }
      if (v === f.value) delete changes[k];
      else changes[k] = v;
      if (f.reprices && (changes[k] ?? f.value) !== (r.decisions.settings_changes?.[k] ?? f.value)) reprice = true;
    }
    if (problems.length) throw new ReviewError(`Not saved — ${problems.join("; ")}.`);
    const next: Decisions = { ...r.decisions, items, settings_changes: changes };
    if (reprice) next.estimate_factor = await repriceFactor(admin, userId, r, changes);
    const out = await writeIf(admin, r, ["waiting"], { decisions: next, marked_at: iso(deps().now()) }, true);
    if (out) return out;
  }
  throw new ReviewError("This review changed meanwhile — the marks were not saved; try again.", 409);
}

/** The engine's estimate of the first item at the new settings ÷ at the presented ones (1 when nothing reprices any
 *  more; null when the engine cannot price either — then no price is shown). */
async function repriceFactor(admin: SupabaseClient, userId: string, r: ReviewRow, changes: Record<string, unknown>): Promise<number | null> {
  const fields = r.settings.fields ?? [];
  if (!fields.some((f) => f.reprices && f.key in changes)) return 1;
  if (r.kind !== "plan" || !r.workflow_id) return null;
  const first = r.items[0] as PlanItem | undefined;
  if (!first) return 1;
  const d = deps();
  const keys = await d.workflowInputs(admin, userId, r.workflow_id).catch(() => null);
  if (!keys) return null;
  const base = sharedInputs(fields, {}, keys);
  const now = sharedInputs(fields, changes, keys);
  const item = itemInputs(r, first, {}, keys);
  const [a, b] = await Promise.all([
    d.estimateOne(admin, userId, r.workflow_id, base, item).catch(() => null),
    d.estimateOne(admin, userId, r.workflow_id, now, item).catch(() => null),
  ]);
  if (a == null || b == null || !(a > 0)) return null;
  return Math.round((b / a) * 1e6) / 1e6;
}

// ── Send / Queue / close ──────────────────────────────────────────────────────────────────────────────────────────
/** Send (sources · results · compare · custom): status marked, locked. */
export async function sendReview(admin: SupabaseClient, userId: string, id: string): Promise<ReviewRow> {
  const r = await mustRead(admin, userId, id);
  if (r.kind === "plan") throw new ReviewError("A plan is queued, not sent.", 400);
  if (r.status !== "waiting" || r.locked_at) throw new ReviewError(`This review is ${r.status} — it was already acted on.`, 409);
  if (countsOf(r).yes === 0) throw new ReviewError("Nothing is picked yet — nothing was sent.", 400);
  const now = iso(deps().now());
  const out = await writeIf(admin, r, ["waiting"], { status: "marked", locked_at: now, marked_at: now });
  if (!out) throw new ReviewError("This review was acted on meanwhile.", 409);
  return out;
}

/** the shared inputs: every field whose key is an input of the workflow (the user's changes over the agent's values) */
function sharedInputs(fields: Settings["fields"], changes: Record<string, unknown>, keys: readonly string[]): Obj {
  const out: Obj = {};
  for (const f of fieldsNow(fields, { items: {}, settings_changes: changes as Decisions["settings_changes"] })) if (keys.includes(f.key)) out[f.key] = f.value;
  return out;
}
/** One approved item → its values for the run (the item's own `inputs`, else derived for the system workflows), the
 *  outfit decision applied (a Video's characters[0].outfitId, an Image's outfitId; own clothes = none sent). */
export function itemInputs(r: Pick<ReviewRow, "workflow_id" | "character_id">, it: PlanItem, d: ItemDecision, keys: readonly string[]): Obj {
  const base: Obj = it.inputs ? structuredClone(it.inputs) : {};
  const outfit = effectiveOutfit(it, d);
  if (!it.inputs) {
    if (keys.includes("clip") && it.source.kind === "clip") base.clip = it.source.url;
    if (keys.includes("photo")) base.photo = it.source.url;
    if (keys.includes("characters") && r.character_id) base.characters = [{ characterId: r.character_id }];
    if (keys.includes("characterId") && r.character_id) base.characterId = r.character_id;
    if (keys.includes("promptOverride") && it.prompt) base.promptOverride = it.prompt;
    if (keys.includes("prompt") && it.prompt && !keys.includes("promptOverride")) base.prompt = it.prompt;
  }
  if (Array.isArray(base.characters) && isObj(base.characters[0])) {
    const c0 = { ...(base.characters[0] as Obj) };
    if (outfit?.id) c0.outfitId = outfit.id;
    else delete c0.outfitId;
    base.characters = [c0, ...(base.characters as unknown[]).slice(1)];
  } else if (keys.includes("outfitId")) {
    if (outfit?.id) base.outfitId = outfit.id;
    else delete base.outfitId;
  }
  return base;
}

/** Queue (a plan): lock, then ONE run of the approved items (over the cap: the first that fit), run_ids, queued. */
export async function queueReview(admin: SupabaseClient, userId: string, id: string): Promise<{ review: ReviewRow; runId: string }> {
  const r = await mustRead(admin, userId, id);
  if (r.kind !== "plan") throw new ReviewError("Only a plan is queued; the other reviews are sent.", 400);
  if (r.status !== "waiting" || r.locked_at) throw new ReviewError(`This plan is ${r.status} — it was already acted on.`, 409);
  if (!r.workflow_id) throw new ReviewError("This plan names no workflow — nothing was run.", 400);
  const items = r.items as PlanItem[];
  const fit = capFit(items, r.decisions, r.settings.budget_cap_usd);
  const keysToRun = fit.keys;
  if (!keysToRun.length) throw new ReviewError(fit.over ? "Not even the first approved item fits under the cap — nothing was run." : "Nothing is approved — nothing was run.", 400);
  const d = deps();
  const inputKeys = await d.workflowInputs(admin, userId, r.workflow_id);
  if (!inputKeys) throw new ReviewError(`No workflow "${r.workflow_id}" in this account — nothing was run.`, 404);
  // lock first (two clicks, two tabs: one run)
  const now = iso(d.now());
  const locked = await writeIf(admin, r, ["waiting"], { status: "queued", locked_at: now, decisions: { ...r.decisions, queued_keys: keysToRun } });
  if (!locked) throw new ReviewError("This plan was acted on meanwhile — nothing more was run.", 409);
  const byKey = new Map(items.map((it) => [it.key, it]));
  const runItems = keysToRun.map((k) => itemInputs(r, byKey.get(k)!, r.decisions.items[k] ?? {}, inputKeys));
  const started = await d
    .startRun(admin, userId, {
      workflow: r.workflow_id,
      inputs: sharedInputs(r.settings.fields, r.decisions.settings_changes ?? {}, inputKeys),
      items: runItems,
      characterId: r.character_id,
      note: `${KIND_LABEL.plan} ${r.number} · ${r.title}`.slice(0, 200),
      ...(PLAN_STOP_AFTER[r.workflow_id] ? { stopAfter: PLAN_STOP_AFTER[r.workflow_id] } : {}),
    })
    .catch((e: unknown) => ({ error: e instanceof Error ? e.message : String(e), status: 500 }));
  if ("error" in started) {
    // not run: the plan waits again, as it was (the marks kept)
    await writeIf(admin, locked, ["queued"], { status: "waiting", locked_at: null, decisions: r.decisions });
    throw new ReviewError(`Not queued — ${started.error}`, started.status >= 400 && started.status < 500 ? started.status : 502);
  }
  const out = await writeIf(admin, locked, ["queued"], { run_ids: [started.id] });
  return { review: out ?? { ...locked, run_ids: [started.id] }, runId: started.id };
}

/** close_review: the agent ends a review (done / cancelled), with the run ids it produced. */
export async function closeReview(admin: SupabaseClient, userId: string, id: string, status: "done" | "cancelled", runIds: string[] = []): Promise<ReviewRow> {
  const r = await mustRead(admin, userId, id);
  if (r.status === "done" || r.status === "cancelled") {
    if (r.status === status && !runIds.length) return r;
    throw new ReviewError(`This review is ${r.status} already.`, 409);
  }
  const ids = [...new Set([...r.run_ids, ...runIds])];
  const now = iso(deps().now());
  const out = await writeIf(admin, r, ["waiting", "marked", "queued"], { status, run_ids: ids, locked_at: r.locked_at ?? now });
  if (!out) throw new ReviewError("This review changed meanwhile — read it again.", 409);
  return out;
}

// ── after a run: done + the app's Results review ──────────────────────────────────────────────────────────────────
const ENDED = new Set(["done", "failed", "cancelled"]);

/** The settle hook's entry: a run (or a batch child) settled. A queued plan whose run has ENDED becomes done, and the app
 *  presents the Results review for that run. Idempotent (a second call finds the plan done and the review made). */
export async function afterRunSettled(admin: SupabaseClient, userId: string, runId: string): Promise<{ closed: string[]; made: string[] }> {
  const out = { closed: [] as string[], made: [] as string[] };
  // the cheap read first (most settles belong to no review): this user's queued plans
  const { data, error } = await admin.from("reviews").select(REVIEW_COLUMNS).eq("user_id", userId).eq("status", "queued").eq("kind", "plan").limit(50);
  if (error) throw dbErr("reviews read", error);
  if (!(data ?? []).length) return out;
  const d = deps();
  const run = await d.readRun(admin, userId, runId);
  if (!run) return out;
  const top = run.parentRunId ? await d.readRun(admin, userId, run.parentRunId) : run;
  if (!top || !ENDED.has(top.status)) return out;
  for (const raw of data ?? []) {
    const plan = normRow(raw as Obj);
    if (!plan.run_ids.includes(top.id)) continue;
    const r = await finishPlan(admin, userId, plan, top);
    out.closed.push(...r.closed);
    out.made.push(...r.made);
  }
  return out;
}

async function finishPlan(admin: SupabaseClient, userId: string, plan: ReviewRow, top: RunState): Promise<{ closed: string[]; made: string[] }> {
  const out = { closed: [] as string[], made: [] as string[] };
  const done = await writeIf(admin, plan, ["queued"], { status: "done" });
  if (done) out.closed.push(plan.id);
  // made once: an app review that already holds this run id
  const { data: had, error } = await admin.from("reviews").select("id").eq("user_id", userId).eq("kind", "results").eq("created_by", "app").contains("run_ids", [top.id]).limit(1);
  if (error) throw dbErr("reviews read", error);
  if ((had ?? []).length) return out;
  const items = await resultsItemsFor(admin, userId, plan, top);
  if (!items.length) return out;
  const outs = items.flatMap((it) => it.outputs);
  const spentUsd = Math.round(top.paidUsd * 100) / 100;
  const fin = outs.filter((o) => o.status === "done").length;
  const bad = outs.filter((o) => o.status === "failed").length;
  const made = await createReview(
    admin,
    userId,
    {
      kind: "results",
      title: `Results · run ${shortRun(top.id)}`,
      ...(plan.character_id ? { character_id: plan.character_id } : {}),
      ...(plan.workflow_id ? { workflow_id: plan.workflow_id } : {}),
      ...(plan.model ? { model: plan.model } : {}),
      settings: { fields: spentUsd > 0 ? [{ key: "spent_usd", label: "Spent", kind: "value", value: spentUsd }] : [] },
      items: items as unknown as Obj[],
      // the thread's line (CHANGES §4, Agent 23:58: "Run fde5 settled: 26 finished, 2 failed, $19.84.")
      note: `Run ${shortRun(top.id)} settled: ${fin} finished${bad ? `, ${bad} failed` : ""}${spentUsd > 0 ? `, $${spentUsd.toFixed(2)}` : ""}.`,
    },
    // "Results 3 · run 41d2" (CHANGES §6 Results "Copy")
    { createdBy: "app", runIds: [top.id], titleOf: (n) => `Results ${n} · run ${shortRun(top.id)}` },
  );
  out.made.push(made.id);
  return out;
}

/** The run's children → Results items: child i = the plan's queued_keys[i]; each output = a job its steps linked. */
export async function resultsItemsFor(admin: SupabaseClient, userId: string, plan: ReviewRow, top: RunState): Promise<ResultsItem[]> {
  const kids = await deps().readChildren(admin, userId, top.id);
  const keys = plan.decisions.queued_keys ?? (plan.items as PlanItem[]).filter((it) => columnOf("plan", plan.decisions.items[it.key]) === "yes").map((it) => it.key);
  const byKey = new Map((plan.items as PlanItem[]).map((it) => [it.key, it]));
  const short = runShortId(top.id);
  const totalOutputs = kids.reduce((s, k) => s + Math.max(1, k.outputs.length), 0);
  let n = 0;
  const items: ResultsItem[] = [];
  for (const k of [...kids].sort((a, b) => a.itemIndex - b.itemIndex)) {
    const it = byKey.get(keys[k.itemIndex] ?? "");
    if (!it) continue;
    const picture = it.source.kind === "frame";
    const outs = k.outputs.length ? k.outputs : [{ url: null, posterUrl: null, status: k.status === "done" ? "completed" : "failed", error: k.error }];
    const outputs: ResultOutput[] = outs.map((o) => {
      n++;
      const id = totalOutputs > 1 ? `${short}/${picture ? "p" : "c"}-${String(n).padStart(3, "0")}` : short;
      const ok = o.status === "completed" && !!o.url;
      return ok
        ? { id, url: o.url, ...(o.posterUrl ? { poster: o.posterUrl } : {}), status: "done" as const }
        : { id, url: null, status: "failed" as const, error: (o.error ?? k.error ?? "Nothing was generated.").slice(0, 500) };
    });
    items.push({ key: it.key, label: it.label, source: { url: it.source.url, poster: it.source.poster ?? it.source.url }, outputs, choice: "yes_no" });
  }
  return items;
}

/** On read: queued plans whose run ended outside a settle (the tick failed a step) are closed now. Best effort. */
export async function settleDue(admin: SupabaseClient, userId: string, rows: readonly ReviewRow[]): Promise<boolean> {
  let changed = false;
  for (const r of rows) {
    if (r.kind !== "plan" || r.status !== "queued" || !r.run_ids[0]) continue;
    try {
      const top = await deps().readRun(admin, userId, r.run_ids[0]);
      if (top && ENDED.has(top.status)) {
        const x = await finishPlan(admin, userId, r, top);
        changed = changed || x.closed.length > 0 || x.made.length > 0;
      }
    } catch (e) {
      console.error(`reviews: settleDue ${r.id}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return changed;
}

/** The runs a queued / done plan names → their state (the board's "run c1e4 · 1 of 3 finished", "$0.76 so far"). */
export async function runStates(admin: SupabaseClient, userId: string, rows: readonly ReviewRow[]): Promise<Record<string, RunState>> {
  const ids = [...new Set(rows.filter((r) => r.kind === "plan" && r.run_ids[0]).map((r) => r.run_ids[0]))].slice(0, 40);
  const out: Record<string, RunState> = {};
  await Promise.all(
    ids.map(async (id) => {
      const s = await deps().readRun(admin, userId, id).catch(() => null);
      if (s) out[id] = s;
    }),
  );
  return out;
}

// ── what the agent reads back ─────────────────────────────────────────────────────────────────────────────────────
/** get_review's answer: the review with its decisions, per item the effective marks (a plan: the outfit it goes with
 *  now), the counts and the estimate. Short fields only (ids, words) — the media URLs stay in the review. */
export function agentView(r: ReviewRow): Obj {
  const c = countsOf(r);
  const d = r.decisions;
  const per = (key: string) => d.items?.[key] ?? {};
  let items: Obj[];
  if (r.kind === "plan") {
    items = (r.items as PlanItem[]).map((it) => {
      const m = per(it.key);
      const of = effectiveOutfit(it, m);
      return {
        key: it.key,
        label: it.label,
        decision: m.decision ?? null,
        outfit: of ? of.id : null,
        keep_own_clothes: of === null,
        ...(m.note ? { note: m.note } : {}),
      };
    });
  } else if (r.kind === "results") {
    items = (r.items as ResultsItem[]).map((it) => ({
      key: it.key,
      label: it.label,
      outputs: it.outputs.map((o) => ({
        id: o.id,
        status: o.status,
        // "everything not picked is a no" (the Agent brief §4.3.3): once sent, an unmarked output reads no
        decision: o.status === "failed" ? "failed" : (per(o.id).decision ?? (r.status === "waiting" ? null : "no")),
        ...(per(o.id).note ? { note: per(o.id).note } : {}),
      })),
    }));
  } else if (r.kind === "custom") {
    items = r.items.map((it) => {
      const m = per(it.key);
      const c = it as CustomItem;
      // R1: a mark item answers its mark (good · fix · skip, null while unmarked) and the owner's note
      if (c.choice === "mark") return { key: c.key, label: c.label, mark: markOf(m), done: markOf(m) !== null, ...(m.note ? { note: m.note } : {}) };
      return { key: it.key, label: it.label, ...(m.rank ? { rank: m.rank } : {}), ...(m.pick ? { pick: m.pick } : {}), ...(m.decision ? { decision: m.decision } : {}), done: customDone(c, m), ...(m.note ? { note: m.note } : {}) };
    });
  } else {
    items = r.items.map((it) => {
      const m = per(it.key);
      return { key: it.key, label: it.label, ...(r.kind === "compare" ? { pick: m.pick ?? null } : { decision: m.decision ?? null }), ...(m.note ? { note: m.note } : {}) };
    });
  }
  const est = r.kind === "plan" ? planEstimate(r.items as PlanItem[], d) : null;
  return {
    review_id: r.id,
    number: r.number,
    kind: r.kind,
    title: r.title,
    status: r.status,
    url: `/reviews/${r.id}`,
    character_id: r.character_id,
    workflow_id: r.workflow_id,
    model: r.model,
    counts: { to_mark: c.todo, yes: c.yes, no: c.no, failed: c.failed, total: c.total },
    ...(est != null && est > 0 ? { estimate_usd: est } : {}),
    // U10: a Sources review's picks in its order — the ids to copy (copy_trending_media items) once it is sent
    ...(r.kind === "sources" ? { picked: r.items.filter((it) => per(it.key).decision === "use").map((it) => it.key) } : {}),
    settings_changes: d.settings_changes ?? {},
    items,
    run_ids: r.run_ids,
    created_by: r.created_by,
    created_at: r.created_at,
    marked_at: r.marked_at,
    locked_at: r.locked_at,
    ...(r.note ? { note: r.note } : {}),
  };
}

// ── what the app's views carry beside the rows ────────────────────────────────────────────────────────────────────
export type ReviewNamesMap = {
  characters: Record<string, { name: string; avatar: string | null }>;
  workflows: Record<string, string>;
  runs: Record<string, RunState>;
};
/** The names the cards print (the character + avatar, the workflow's name) and the runs' states — one read each. UI4
 *  (2026-11-11 — DECISIONS 6): the avatar is lib/characters characterAvatar's rule — slot 01's original, else avatar_url, else
 *  null (src/lib/characterAvatarServer.ts, the read ⌘K shares). */
export async function namesFor(admin: SupabaseClient, userId: string, rows: readonly ReviewRow[]): Promise<ReviewNamesMap> {
  const charIds = [...new Set(rows.map((r) => r.character_id).filter((x): x is string => !!x))];
  const wfRefs = [...new Set(rows.map((r) => r.workflow_id).filter((x): x is string => !!x))];
  const out: ReviewNamesMap = { characters: {}, workflows: {}, runs: {} };
  const [chars, faces, runs] = await Promise.all([
    charIds.length
      ? admin.from("characters").select("id, name, avatar_url").eq("user_id", userId).in("id", charIds)
      : Promise.resolve({ data: [] as Obj[], error: null }),
    slotFaces(admin, userId, charIds),
    runStates(admin, userId, rows),
  ]);
  if (!chars.error) for (const c of (chars.data ?? []) as Obj[]) out.characters[String(c.id)] = { name: String(c.name ?? ""), avatar: avatarOf(faces.get(String(c.id)), c.avatar_url) };
  out.runs = runs;
  const builtin = wfRefs.filter((x) => x.startsWith("builtin:"));
  if (builtin.length) {
    const { BUILTINS } = await import("@/lib/workflows/builtins");
    for (const ref of builtin) {
      const def = (BUILTINS as Record<string, { name: string } | undefined>)[ref.slice("builtin:".length)];
      if (def) out.workflows[ref] = def.name;
    }
  }
  const saved = wfRefs.filter((x) => isUuid(x));
  if (saved.length) {
    const { data } = await admin.from("workflows").select("id, name").eq("user_id", userId).in("id", saved);
    for (const w of (data ?? []) as Obj[]) out.workflows[String(w.id)] = String(w.name ?? "");
  }
  return out;
}
