// RS1 (2026-12-08, Adam: some pictures arrive in Raw although they are already clean product pictures — clothes alone,
// no person; they belong in Clean and must never go through « Clean outfits », a paid extraction) · Raw sort on the
// server — SERVER ONLY (Vercel). The reader runs in the Trigger worker (the system workflow "raw-sort",
// src/lib/recipes/rawSort.ts); the filing runs here. The rules: src/lib/rawSort/{decide,file}.ts (pure).
//
//   startRawSort(admin, user, ids)   once per picture, when it first becomes a raw (POST /api/wardrobe/links on, at "raw",
//                                    for the pictures never Clean / Done before — rawSort/file.ts firstRawIdsOf; every
//                                    picture of the agency's intake, POST /api/agency/raw-outfits, linked or not). The
//                                    pictures already sorted (labels.sort) and those with a Raw sort still on its way are
//                                    left out; the rest → ONE run of "raw-sort" (one picture) or one batch (several,
//                                    ≤ 100 a run) through THE ORDER (handlers.ts runSystemFor: the account's OpenRouter
//                                    key — none → 428 → nothing, silently: the picture stays Raw —, the member's cap, the
//                                    worker). Each run carries params.rawSort { item_id }. Never throws; called in
//                                    after(), so the answer never waits for it.
//                                    Also POST /api/wardrobe/raw-sort (pictures already in the Library, picked by
//                                    rawSort/pick.ts): it answers `left` / `refusal` per picture.
//   fileRawSortRun(admin, runId)     a finished run → the item: its answer stored as labels.sort { person_visible,
//                                    clothes_shown, why, at, model } (only when none is stored yet — a conditional
//                                    update); a « product » (no person, clothes shown) → each of its links in Raw (raw or
//                                    a raw folder, never raw/done) moved to "clean" by compare-and-set
//                                    (wardrobeLinks.casRevertLinks — a link moved meanwhile stays put); an UNASSIGNED
//                                    picture needs no move: All outfits reads labels.sort (wardrobeAllOutfits.ts
//                                    outfitStatusOf). A failed run or an unclear answer stores nothing and moves nothing
//                                    (it stays Raw). The bytes and the url never change. A claim (tries + 1, conditional)
//                                    makes one filer win; then params.rawSort.filed_at. Never throws.
//   fileDueRawSorts(admin, opts)     the catch-up: finished Raw sort runs not filed yet (fewer than 5 tries, last 3 days)
//                                    → fileRawSortRun each, within a budget. The minute tick calls it
//                                    (/api/workflows/tick), so a sorted picture moves ≈ a minute after its run ends.
//   fileProductLinks(admin, acc, id) the « product » move alone — « Clean outfits »' safety net (wardrobeCleanBatchServer:
//                                    a picked raw already sorted « product » is filed in Clean, nothing generated).
// Why the filing is not in the worker: the recipe only reads (as Clean outfits' save, the Library's writes stay on Vercel).

import type { SupabaseClient } from "@supabase/supabase-js";
import { runSystemFor } from "@/app/api/workflows/_lib/handlers";
import { MODELS } from "@/lib/llm-models";
import { definition as rawSortDefinition } from "@/lib/rawSort/definition";
import { isProductAnswer, isSorted, readSortAnswer, sortLabelOf, sortOfLabels, RAW_SORT_LABEL_KEY } from "@/lib/rawSort/decide";
import { RAW_SORT_DAYS, RAW_SORT_FILE_TRIES, productMovesOf, rawSortStampOf } from "@/lib/rawSort/file";
import { systemWorkflow } from "@/lib/workflows/system";
import { WORKFLOW_LIMITS } from "@/lib/workflows/types";
import { casRevertLinks, linksOf } from "@/lib/wardrobeLinks";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const iso = (ms: number) => new Date(ms).toISOString();
const DAY = 86_400_000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const chunk = <T,>(xs: readonly T[], n: number): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

/** who starts the run: the account (id), the person (actorId), their role — handlers.ts RouteUser */
export type SortUser = { id: string; actorId?: string; actorColumns?: boolean; role?: "owner" | "manager" };
/** at most this many pictures in one run (a batch's items) */
export const RAW_SORT_BATCH_MAX = WORKFLOW_LIMITS.maxItems;

// ── the start ───────────────────────────────────────────────────────────────────────────────────────────────────
/** the account's pictures of these ids not sorted yet: { id, url } */
async function unsortedOf(admin: SupabaseClient, accountId: string, ids: readonly string[]): Promise<{ id: string; url: string }[]> {
  const out: { id: string; url: string }[] = [];
  for (const part of chunk(ids, 100)) {
    const { data, error } = await admin.from("wardrobe_items").select("id, url, raw_sort:labels->sort").eq("user_id", accountId).in("id", part);
    if (error) throw new Error(`wardrobe_items read: ${error.message}`);
    for (const r of (data ?? []) as Obj[]) {
      if (isSorted({ labels: { [RAW_SORT_LABEL_KEY]: r.raw_sort } })) continue;
      if (typeof r.url === "string" && r.url) out.push({ id: String(r.id).toLowerCase(), url: r.url });
    }
  }
  return out;
}

/** of these ids, those with a Raw sort on its way (a run of the last days, not failed / cancelled, not filed yet) */
async function sortingOf(admin: SupabaseClient, accountId: string, ids: readonly string[], now: number): Promise<Set<string>> {
  const out = new Set<string>();
  for (const part of chunk(ids, 100)) {
    const { data, error } = await admin
      .from("workflow_runs")
      .select("item:params->rawSort->>item_id")
      .eq("user_id", accountId)
      .gte("created_at", iso(now - RAW_SORT_DAYS * DAY))
      .in("params->rawSort->>item_id", part)
      .is("params->rawSort->>filed_at", null)
      .not("status", "in", "(failed,cancelled)");
    if (error) throw new Error(`workflow_runs read: ${error.message}`);
    for (const r of (data ?? []) as Obj[]) if (typeof r.item === "string") out.add(r.item.toLowerCase());
  }
  return out;
}

/** `left`: the asked pictures not started, with why (already sorted / not the account's, or a sort on its way);
 *  `refusal`: the run order's refusal (428 no OpenRouter key, 402 the cap, 503 the worker …), for a caller that answers it */
export type SortStart = {
  started: number;
  runs: string[];
  skipped?: string;
  left?: { id: string; reason: "sorted" | "sorting" }[];
  refusal?: { status: number; error: string; code?: string };
};

/** Start the Raw sort of these pictures (see the header). `runDeps` = the run order's deps over its defaults (a golden's).
 *  Never throws: a refusal (no OpenRouter key, the cap, the worker) or an error → nothing started, said in `skipped`. */
export async function startRawSort(
  admin: SupabaseClient,
  user: SortUser,
  itemIds: readonly string[],
  opts: { now?: number; runDeps?: Obj } = {},
): Promise<SortStart> {
  const now = opts.now ?? Date.now();
  try {
    const ids = [...new Set(itemIds.map((x) => String(x).toLowerCase()).filter((x) => UUID_RE.test(x)))];
    if (!ids.length) return { started: 0, runs: [] };
    const unsorted = await unsortedOf(admin, user.id, ids);
    const open = new Set(unsorted.map((p) => p.id));
    const left: NonNullable<SortStart["left"]> = ids.filter((id) => !open.has(id)).map((id) => ({ id, reason: "sorted" as const }));
    if (!unsorted.length) return { started: 0, runs: [], skipped: "sorted", left };
    const busy = await sortingOf(admin, user.id, unsorted.map((p) => p.id), now);
    for (const p of unsorted) if (busy.has(p.id)) left.push({ id: p.id, reason: "sorting" });
    const todo = unsorted.filter((p) => !busy.has(p.id));
    if (!todo.length) return { started: 0, runs: [], skipped: "sorting", left };
    const wf = systemWorkflow(rawSortDefinition);
    // the person is known: no session read (an intake has none) — the run order's actorOf answers the user as given
    const deps = { requireUser: async () => user, actorOf: async (u: SortUser) => u, ...(opts.runDeps ?? {}) };
    const runs: string[] = [];
    let started = 0;
    let skipped: string | undefined;
    let refusal: SortStart["refusal"];
    for (const part of chunk(todo, RAW_SORT_BATCH_MAX)) {
      const one = part.length === 1;
      const body: Obj = one
        ? { inputs: { photo: part[0].url }, note: "Raw sort" }
        : { inputs: {}, items: part.map((p) => ({ photo: p.url })), concurrency: Math.min(WORKFLOW_LIMITS.maxConcurrency, part.length), note: "Raw sort" };
      // source "library" (not the Playground's — its pages and the LLM model page list "playground" runs; History hides
      // the slug "raw-sort"); a batch's children inherit the parent's params, each with its own rawSort
      const extra = one
        ? { extraParams: { source: "library", rawSort: { item_id: part[0].id } } }
        : { extraParams: { source: "library", rawSortBatch: { count: part.length } }, itemParams: part.map((p) => ({ rawSort: { item_id: p.id } })) };
      const answer = await runSystemFor(wf, MODELS.rawSortReader, body, extra, deps as never);
      const out = (await answer.json().catch(() => ({}))) as Obj;
      if (answer.status >= 200 && answer.status < 300 && typeof out.id === "string") {
        runs.push(out.id);
        started += part.length;
      } else {
        // 428 (no OpenRouter key), 402 (the cap), 503 (the worker) …: the pictures stay Raw, silently
        skipped = `${answer.status}${typeof out.code === "string" ? ` ${out.code}` : ""}`;
        refusal = { status: answer.status, error: typeof out.error === "string" ? out.error : "The Raw sort was not started.", ...(typeof out.code === "string" ? { code: out.code } : {}) };
        if (answer.status !== 428) console.warn(`[raw-sort] not started (${skipped}): ${typeof out.error === "string" ? out.error : ""}`);
        break;
      }
    }
    return { started, runs, ...(skipped ? { skipped } : {}), ...(left.length ? { left } : {}), ...(refusal ? { refusal } : {}) };
  } catch (e) {
    console.error(`[raw-sort] the start failed: ${errText(e)}`);
    return { started: 0, runs: [], skipped: "error" };
  }
}

// ── the filing ──────────────────────────────────────────────────────────────────────────────────────────────────
/** Move a « product » picture's Raw links to "clean" (compare-and-set). → how many links moved. Throws on a database error. */
export async function fileProductLinks(admin: SupabaseClient, accountId: string, itemId: string): Promise<number> {
  const id = itemId.toLowerCase();
  const links = (await linksOf(admin, accountId, [id])).get(id) ?? [];
  const moves = productMovesOf(id, links);
  if (!moves.length) return 0;
  return (await casRevertLinks(admin, accountId, moves)).size;
}

export type FileOutcome = { run: string; outcome: "filed" | "already" | "busy" | "not_sort" | "failed"; product?: boolean; moved?: number; error?: string };

/** File ONE finished Raw sort run (see the header). Idempotent; never throws. */
export async function fileRawSortRun(admin: SupabaseClient, runId: string, now = Date.now()): Promise<FileOutcome> {
  try {
    const { data: run, error } = await admin.from("workflow_runs").select("id, user_id, status, outputs, params").eq("id", runId).maybeSingle();
    if (error) throw new Error(`workflow_runs read: ${error.message}`);
    const params = isObj(run?.params) ? (run.params as Obj) : null;
    const stamp = rawSortStampOf(params?.rawSort);
    if (!run || !params || !stamp) return { run: runId, outcome: "not_sort" };
    if (stamp.filed_at) return { run: runId, outcome: "already" };
    const status = String(run.status);
    if (status !== "done" && status !== "failed" && status !== "cancelled") return { run: runId, outcome: "busy" };
    const accountId = String(run.user_id);

    // the claim: the try counted first, conditional on the count read (two filers: one wins)
    const tries = stamp.tries + 1;
    let q = admin.from("workflow_runs").update({ params: { ...params, rawSort: { ...(params.rawSort as Obj), tries } } }).eq("id", runId).is("params->rawSort->>filed_at", null);
    q = stamp.tries ? q.eq("params->rawSort->>tries", String(stamp.tries)) : q.is("params->rawSort->>tries", null);
    const { data: won, error: cErr } = await q.select("id");
    if (cErr) throw new Error(`raw sort claim: ${cErr.message}`);
    if (!(won ?? []).length) return { run: runId, outcome: "busy" };
    const record = async (patch: Obj) => {
      const { error: rErr } = await admin.from("workflow_runs").update({ params: { ...params, rawSort: { ...(params.rawSort as Obj), tries, ...patch } } }).eq("id", runId);
      if (rErr) console.error(`[raw-sort] run ${runId}: the record failed: ${rErr.message}`);
    };

    try {
      const outputs = isObj(run.outputs) ? (run.outputs as Obj) : {};
      const answer = status === "done" ? readSortAnswer(outputs.sort) : null;
      let product = false;
      let moved = 0;
      if (answer) {
        // the item's stored answer: written only when none is there yet; the stored one decides (a first answer stays)
        const { data: item, error: iErr } = await admin.from("wardrobe_items").select("id, labels").eq("id", stamp.item_id).eq("user_id", accountId).maybeSingle();
        if (iErr) throw new Error(`wardrobe_items read: ${iErr.message}`);
        if (item) {
          const labels = isObj(item.labels) ? (item.labels as Obj) : {};
          let stored = sortOfLabels(labels);
          if (!stored) {
            const label = sortLabelOf(answer, iso(now), typeof outputs.model === "string" ? outputs.model : MODELS.rawSortReader);
            const { data: w, error: wErr } = await admin
              .from("wardrobe_items")
              .update({ labels: { ...labels, [RAW_SORT_LABEL_KEY]: label } })
              .eq("id", stamp.item_id)
              .eq("user_id", accountId)
              .is(`labels->${RAW_SORT_LABEL_KEY}`, null)
              .select("labels");
            if (wErr) throw new Error(`wardrobe_items write: ${wErr.message}`);
            const after = ((w ?? []) as Obj[])[0];
            stored = after ? sortOfLabels(after.labels) : null;
            if (!stored) {
              // another write stored one first: read it back
              const { data: again } = await admin.from("wardrobe_items").select("labels").eq("id", stamp.item_id).eq("user_id", accountId).maybeSingle();
              stored = sortOfLabels(again?.labels);
            }
          }
          product = isProductAnswer(stored);
          if (product) moved = await fileProductLinks(admin, accountId, stamp.item_id);
        }
      }
      await record({ filed_at: iso(Date.now()), product, moved, error: null });
      return { run: runId, outcome: "filed", product, moved };
    } catch (e) {
      await record({ error: errText(e) });
      return { run: runId, outcome: "failed", error: errText(e) };
    }
  } catch (e) {
    console.error(`[raw-sort] run ${runId}: the filing failed: ${errText(e)}`);
    return { run: runId, outcome: "failed", error: errText(e) };
  }
}

/** The catch-up (see the header): finished Raw sort runs not filed yet → fileRawSortRun each (fewest tries, then the
 *  oldest), within `budgetMs`. Never throws. */
export async function fileDueRawSorts(
  admin: SupabaseClient,
  opts: { accountId?: string; limit?: number; budgetMs?: number; now?: number } = {},
): Promise<{ looked: number; filed: number; products: number; failed: number }> {
  const started = Date.now();
  const now = opts.now ?? started;
  const tally = { looked: 0, filed: 0, products: 0, failed: 0 };
  try {
    let q = admin
      .from("workflow_runs")
      .select("id")
      .in("status", ["done", "failed", "cancelled"])
      .gte("created_at", iso(now - RAW_SORT_DAYS * DAY))
      .not("params->rawSort", "is", null)
      .is("params->rawSort->>filed_at", null)
      .or(`params->rawSort->>tries.is.null,params->rawSort->>tries.lt.${RAW_SORT_FILE_TRIES}`)
      .order("created_at", { ascending: true })
      .limit(opts.limit ?? 50);
    if (opts.accountId) q = q.eq("user_id", opts.accountId);
    const { data, error } = await q;
    if (error) throw new Error(`workflow_runs read: ${error.message}`);
    for (const r of (data ?? []) as { id: string }[]) {
      if (opts.budgetMs !== undefined && Date.now() - started > opts.budgetMs) break;
      tally.looked++;
      const o = await fileRawSortRun(admin, String(r.id), now);
      if (o.outcome === "filed") tally.filed++;
      if (o.product) tally.products++;
      if (o.outcome === "failed") tally.failed++;
    }
  } catch (e) {
    console.error(`[raw-sort] catch-up failed: ${errText(e)}`);
  }
  return tally;
}
