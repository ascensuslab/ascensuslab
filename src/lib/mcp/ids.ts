// The app's short ids, taken by the MCP tools (R1, 2026-10-15 — the review of Daniel's 14–15 Oct session: "ids in three
// forms"; brief §2.2 (b)). The ids people see (src/lib/displayIds.ts): a run = the first 4 hex of its uuid ("5e35"), an
// output = "{run}/c-NNN" (a clip) or "{run}/p-NNN" (a picture) — NNN = the item's place in its batch (History's and the
// Feed's rule: item_index + 1); a single-output run is its run id alone; a job outside any run = its own first 4 hex.
// The tools take any of: the whole uuid, 4–32 hex of it (dashes allowed), or an output id ("5e35/c-005", also
// "5e35/output_5"). Resolved scoped to the user; a prefix that matches two of his runs / jobs is refused in words.
import type { SupabaseClient } from "@supabase/supabase-js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OUTPUT_RE = /^([0-9a-f-]{4,36})\/(?:[cp]-|output_?|#)?0*(\d{1,4})$/i;
const dashed = (h: string) => `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;

export type IdRef = { kind: "uuid"; uuid: string } | { kind: "hex"; hex: string } | { kind: "output"; hex: string; n: number };

/** An id as given → its form; null = not an id the app uses. Pure. */
export function parseIdRef(raw: string): IdRef | null {
  const t = String(raw ?? "").trim().toLowerCase();
  if (UUID_RE.test(t)) return { kind: "uuid", uuid: t };
  const out = OUTPUT_RE.exec(t);
  if (out) {
    const hex = out[1]!.replace(/-/g, "");
    const n = Number(out[2]);
    if (/^[0-9a-f]{4,32}$/.test(hex) && n >= 1) return { kind: "output", hex, n };
    return null;
  }
  const hex = t.replace(/-/g, "");
  return /^[0-9a-f]{4,32}$/.test(hex) ? { kind: "hex", hex } : null;
}

/** a hex prefix → the uuid range it covers (the primary key serves it — phase-av: no id::text index). Pure. */
export function prefixRange(hex: string): { from: string; to: string } {
  const h = hex.toLowerCase().replace(/[^0-9a-f]/g, "").slice(0, 32);
  return { from: dashed(h.padEnd(32, "0")), to: dashed(h.padEnd(32, "f")) };
}

/** The words (the agent reads them; each says what to give instead). */
export const ID_WORDS = {
  notAnId: (what: "run" | "job", raw: string) =>
    `"${raw}" is not a ${what} id — give the uuid, its first 4+ hex ("5e35") or an output id ("5e35/c-005").`,
  noRun: (raw: string) => `No run "${raw}" in this account (list_runs has yours).`,
  noJob: (raw: string) => `No job "${raw}" in this account (list_jobs has yours).`,
  ambiguous: (raw: string, ids: readonly string[], what: "runs" | "jobs") =>
    `"${raw}" matches ${ids.length} of your ${what} (${ids.map((i) => i.replace(/-/g, "").slice(0, 8)).join(" · ")}) — give more of the id.`,
  noItem: (raw: string, run: string, n: number, items: number) =>
    `Run ${run} has ${items} item${items === 1 ? "" : "s"} — there is no item ${n} ("${raw}").`,
  notBatch: (raw: string, run: string) => `Run ${run} is not a batch — "${raw}" names an item; give the run id alone.`,
  noOutputYet: (raw: string) => `"${raw}" has no job yet (its paid step has not started) — get_run shows where it is.`,
  manyOutputs: (raw: string, run: string, n: number) =>
    `Run ${run} has ${n} outputs — give one of them: ${Array.from({ length: Math.min(n, 3) }, (_, i) => `${run}/c-${String(i + 1).padStart(3, "0")}`).join(", ")}${n > 3 ? " …" : ""}.`,
} as const;

export class IdError extends Error {}

/** the user's top-level runs whose id starts with `hex`, newest first (≤ 3 — enough to say "ambiguous") */
export async function findRunsByPrefix(admin: SupabaseClient, userId: string, hex: string): Promise<{ id: string; created_at: string }[]> {
  const r = prefixRange(hex);
  const { data, error } = await admin
    .from("workflow_runs")
    .select("id, created_at")
    .eq("user_id", userId)
    .is("parent_run_id", null)
    .gte("id", r.from)
    .lte("id", r.to)
    .order("created_at", { ascending: false })
    .limit(3);
  if (error) throw new Error(`workflow_runs read: ${error.message}`);
  return (data ?? []) as { id: string; created_at: string }[];
}

/** a run's item n (1-based) → the child run's id; null = no such item */
async function childAt(admin: SupabaseClient, parentId: string, n: number): Promise<{ id: string | null; items: number }> {
  const { data, error } = await admin.from("workflow_runs").select("id, item_index").eq("parent_run_id", parentId).order("item_index", { ascending: true });
  if (error) throw new Error(`workflow_runs read: ${error.message}`);
  const rows = (data ?? []) as { id: string; item_index: number | null }[];
  return { id: rows.find((c) => (c.item_index ?? -1) === n - 1)?.id ?? null, items: rows.length };
}

/** A run reference → the run's uuid (a top-level run, or a batch's item for "5e35/c-005"). Throws IdError in words. */
export async function resolveRunRef(admin: SupabaseClient, userId: string, raw: string, find = findRunsByPrefix): Promise<string> {
  const ref = parseIdRef(raw);
  if (!ref) throw new IdError(ID_WORDS.notAnId("run", raw));
  if (ref.kind === "uuid") return ref.uuid;
  const runs = await find(admin, userId, ref.hex);
  if (runs.length === 0) throw new IdError(ID_WORDS.noRun(raw));
  if (runs.length > 1) throw new IdError(ID_WORDS.ambiguous(raw, runs.map((r) => r.id), "runs"));
  const run = runs[0]!.id;
  if (ref.kind === "hex") return run;
  const short = run.replace(/-/g, "").slice(0, 4);
  const c = await childAt(admin, run, ref.n);
  if (c.id) return c.id;
  if (c.items === 0) {
    if (ref.n === 1) return run; // a single run's one output is the run itself
    throw new IdError(ID_WORDS.notBatch(raw, short));
  }
  throw new IdError(ID_WORDS.noItem(raw, short, ref.n, c.items));
}

/** the jobs a run's steps linked, in step order (a job once) */
async function linkedJobs(admin: SupabaseClient, runId: string): Promise<string[]> {
  const { data, error } = await admin
    .from("workflow_steps")
    .select("run_id, generation_id, generation_ids, created_at")
    .eq("run_id", runId)
    .order("created_at", { ascending: true })
    .limit(500);
  if (error) throw new Error(`workflow_steps read: ${error.message}`);
  const out: string[] = [];
  for (const r of (data ?? []) as { generation_id: string | null; generation_ids: string[] | null }[]) {
    for (const g of [...(r.generation_id ? [r.generation_id] : []), ...(Array.isArray(r.generation_ids) ? r.generation_ids : [])]) if (!out.includes(g)) out.push(g);
  }
  return out;
}

/** A job reference → the job's (generations row's) uuid: a uuid; 4–32 hex of a job's id; a run's id when the run made
 *  exactly one job; an output id "5e35/c-005" (the batch item's job; a single run's n-th job). Throws IdError in words. */
export async function resolveJobRef(admin: SupabaseClient, userId: string, raw: string): Promise<string> {
  const ref = parseIdRef(raw);
  if (!ref) throw new IdError(ID_WORDS.notAnId("job", raw));
  if (ref.kind === "uuid") return ref.uuid;
  if (ref.kind === "output") {
    const runs = await findRunsByPrefix(admin, userId, ref.hex);
    if (runs.length === 0) throw new IdError(ID_WORDS.noRun(raw));
    if (runs.length > 1) throw new IdError(ID_WORDS.ambiguous(raw, runs.map((r) => r.id), "runs"));
    const run = runs[0]!.id;
    const short = run.replace(/-/g, "").slice(0, 4);
    const c = await childAt(admin, run, ref.n);
    if (c.id) {
      const jobs = await linkedJobs(admin, c.id);
      if (!jobs.length) throw new IdError(ID_WORDS.noOutputYet(raw));
      return jobs[jobs.length - 1]!; // the item's last job is its output (an earlier one fed it)
    }
    if (c.items > 0) throw new IdError(ID_WORDS.noItem(raw, short, ref.n, c.items));
    const jobs = await linkedJobs(admin, run);
    const job = jobs[ref.n - 1];
    if (!job) throw new IdError(jobs.length ? ID_WORDS.noItem(raw, short, ref.n, jobs.length) : ID_WORDS.noOutputYet(raw));
    return job;
  }
  // a bare prefix: a job's own id, or a run's that made one job
  const r = prefixRange(ref.hex);
  const [{ data, error }, runs] = await Promise.all([
    admin.from("generations").select("id").eq("user_id", userId).gte("id", r.from).lte("id", r.to).limit(3),
    findRunsByPrefix(admin, userId, ref.hex),
  ]);
  if (error) throw new Error(`generations read: ${error.message}`);
  const jobs = ((data ?? []) as { id: string }[]).map((x) => x.id);
  if (jobs.length > 1) throw new IdError(ID_WORDS.ambiguous(raw, jobs, "jobs"));
  if (runs.length > 1) throw new IdError(ID_WORDS.ambiguous(raw, runs.map((x) => x.id), "runs"));
  let fromRun: string | null = null;
  if (runs.length === 1) {
    const run = runs[0]!.id;
    const short = run.replace(/-/g, "").slice(0, 4);
    const c = await childAt(admin, run, 1);
    const linked = c.items ? null : await linkedJobs(admin, run);
    if (c.items > 1 || (linked && linked.length > 1)) {
      if (!jobs.length) throw new IdError(ID_WORDS.manyOutputs(raw, short, c.items || linked!.length));
    } else if (c.items === 1 && c.id) {
      const j = await linkedJobs(admin, c.id);
      fromRun = j[j.length - 1] ?? null;
    } else if (linked && linked.length === 1) fromRun = linked[0]!;
  }
  if (jobs.length === 1 && fromRun && fromRun !== jobs[0]) throw new IdError(ID_WORDS.ambiguous(raw, [jobs[0]!, runs[0]!.id], "jobs"));
  const id = jobs[0] ?? fromRun;
  if (!id) throw new IdError(runs.length ? ID_WORDS.noOutputYet(raw) : ID_WORDS.noJob(raw));
  return id;
}
