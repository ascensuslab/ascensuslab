// RD2a (2026-12-07, Adam) · the Library's « Clean outfits » on the server — SERVER ONLY (Vercel: the save goes through
// wardrobeFromOutputsServer.ts, which reads saved/store → next/server). The rules and the contract: wardrobeCleanBatch.ts.
//
//   startCleanBatch(admin, user, req)   the press. The template (readOutfitTemplate: the given id, else the account's
//                                       extraction template), the engine (given, else its last try's, else the Image
//                                       Studio's default; a picture model of the catalog), the photos read (rows + links,
//                                       the Trash's unlinked only when one has no link) and planned (planCleanBatch: busy =
//                                       an unfinished clean run, /active's read). Then ONE run through THE ORDER of
//                                       /api/workflows/run-definition (handlers.ts runDefinitionFor — the same checks: keys
//                                       428, the member's cap 402, the worker 503, the estimate): the model's one-step
//                                       definition, one ITEM per photo (its inputs built as the Studio's Generate builds
//                                       them: studioStarts → sentSettings with the photo's size → toModelPrompt →
//                                       buildStudioInputs), concurrency 8; each child's own params = the Studio's stamp of
//                                       that try (cleanStampOf = play.ts stampOf), its character, autoClean { item_id,
//                                       destination }. The note = studioNoteOf (History reads normal Studio tries). The
//                                       parent: source "studio", no studio stamp (it is no try of its own), cleanBatch.
//                                       RD2c: the request's `settings` checked against the engine's own (400 otherwise),
//                                       the resolution at 2K unless set (cleanSettingsOf) — the try's hand-set settings,
//                                       so each child's stamp carries them; a dry run also prices each resolution choice
//                                       (one one-photo dry run of the same order per other choice, in parallel).
//                                       OC1 (2026-12-07, Adam): the press now starts ONE run of the system workflow « Clean
//                                       outfit » per photo (handlers.ts runSystemFor — runSystemRoute's path with the
//                                       parent's / each item's own params; the same checks: keys 428 — OpenRouter too, the
//                                       readers —, the member's cap 402 — OC2b: each photo's worst case, the panel's « up to »
//                                       (cleanCapOf: the reader + two tries at the dearer engine + two checks) —, the worker 503). The pair (readOutfitPair: « Outfit · Front » + « Outfit ·
//                                       Front + back », else the one extraction template twice) and its four prompts are
//                                       the batch's `inputs`; each item = { photo, characterId }; each child's own params =
//                                       the Studio's stamp of a Seedream 5.5 Edit try of « Front + back » on that photo,
//                                       its character, autoClean; the parent's cleanBatch keeps the pair (ids, names,
//                                       texts) for the save. The request's model / settings / template_id are ignored; the
//                                       dry run names the pair and prices ≈ and "up to" per photo (cleanPriceOf; OC2: a
//                                       try at the dearer engine's price).
//   saveCleanRun(admin, runId)          the auto-save of ONE finished child: saveDecisionOf → a CLAIM (a conditional
//                                       update: still done, not saved, no live lease — only one saver wins; the targets
//                                       fixed at the first claim) → Save to Library's own code (saveOutputsToLibrary: copy,
//                                       row, link, made_from, the pairs cache, the raw → raw/done for every model holding
//                                       it in Raw) once per target → the destination's follower link → saved_at +
//                                       clean_item_ids (only while the lease is still ours). OC1: the claim also patches
//                                       params.studio to the template and engine the run used (cleanStampPatchOf on
//                                       outputs.clean), so the save — and History — read the real try. A failure → save_error, the
//                                       lease freed; the raw has not moved (it moves only inside a save that filed its
//                                       Clean). Never throws.
//   saveDueCleanRuns(admin, opts)       the catch-up: finished children with autoClean, not saved, fewer than 5 claims,
//                                       finished ≥ minAgeMs ago → saveCleanRun each, within a budget. Called by the minute
//                                       tick (/api/workflows/tick, minAge 60 s) and, for one account, by GET /active once
//                                       the answer is sent (minAge 0: a watched batch saves within its poll).
//   readCleanActive(admin, accountId)   GET /active's answer: the account's clean children of the last 7 days (ONE read on
//                                       (user_id, created_at)) → cleanActiveOf. OC1: with { trace: true } (the route),
//                                       one more read of the listed runs' steps (read · first · plan · verdict; OC2: with
//                                       the model each sent) → withCleanTrace (view, engine, attempt, checked, OC2 review;
//                                       a failed verdict's words).
// Why not in the Trigger worker at the end of runRecipe: the save needs saved/store (next/server) and the pairs cache
// lives in the Vercel instance; the worker imports none of this (docs/changes/2026-12-07-rd2-clean-batch.md).

import type { SupabaseClient } from "@supabase/supabase-js";
import { runSystemFor } from "@/app/api/workflows/_lib/handlers";
import { studioNoteOf } from "@/lib/studio/play";
import { readOutfitPair } from "@/lib/studio/outfitTemplateServer";
import { definition as outfitCleanDefinition, OUTFIT_ENGINES } from "@/lib/outfitClean/definition";
import { systemWorkflow } from "@/lib/workflows/system";
import { ownerIdsOf } from "@/lib/storageOwners";
import { linksOf, readAccountCharacter, writeCharacterLinks } from "@/lib/wardrobeLinks";
import { readOutfitIndex, readUnlinked } from "@/lib/wardrobeOutfitIndexServer";
import { isStudioCopyUrl } from "@/lib/wardrobeAllOutfits";
import { saveOutputsToLibrary } from "@/lib/wardrobeFromOutputsServer";
import { warmDisplayVariants } from "@/lib/thumb";
import { fileProductLinks } from "@/lib/rawSortServer";
import {
  CLEAN_ACTIVE_DAYS,
  CLEAN_BATCH_CONCURRENCY,
  CLEAN_SAVE_LEASE_MS,
  CLEAN_SAVE_TRIES,
  CLEAN_TRACE_KEYS,
  CLEAN_WORDS,
  busyItemsOf,
  characterOfPick,
  cleanActiveOf,
  cleanDraftOf,
  cleanLabelOf,
  cleanPairRefsOf,
  cleanPairStampOf,
  cleanCapOf,
  cleanPriceOf,
  cleanStampOf,
  cleanStampPatchOf,
  extractedRawsOf,
  outfitEngineSettingsOf,
  followerLinkOf,
  outputUrlsOf,
  planCleanBatch,
  readAutoClean,
  launchWithClaim,
  readCleanBatchBody,
  retryPlanOf,
  saveDecisionOf,
  saveTargetsOf,
  withCleanTrace,
  type CleanActive,
  type CleanBatchDryRun,
  type CleanBatchLaunched,
  type CleanCandidate,
  type CleanRunRow,
  type CleanSkip,
  type CleanStepRow,
  type SaveDecision,
} from "@/lib/wardrobeCleanBatch";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const iso = (t: number) => new Date(t).toISOString();
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 300);
const chunk = <T,>(xs: readonly T[], n: number): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
const DAY = 24 * 60 * 60_000;

/** the person pressing: the account (user.id), its owner ids, the session's person — handlers.ts RouteUser */
export type CleanUser = { id: string; actorId?: string; actorColumns?: boolean; role?: "owner" | "manager" };
export type CleanAnswer = { status: number; body: CleanBatchDryRun | CleanBatchLaunched | Obj };

// ── the press ───────────────────────────────────────────────────────────────────────────────────────────────────
/** the account's pictures with these ids, with their links (id → candidate) */
async function readCandidates(admin: SupabaseClient, accountId: string, ids: readonly string[]): Promise<Map<string, CleanCandidate>> {
  const out = new Map<string, CleanCandidate>();
  for (const part of chunk(ids, 100)) {
    const { data, error } = await admin.from("wardrobe_items").select("id, url, name, description, width, height, raw_sort:labels->sort").eq("user_id", accountId).in("id", part);
    if (error) throw new Error(`wardrobe_items read: ${error.message}`);
    for (const r of (data ?? []) as Obj[]) {
      const id = String(r.id).toLowerCase();
      out.set(id, {
        id,
        url: String(r.url),
        links: [],
        name: typeof r.name === "string" ? r.name : null,
        description: typeof r.description === "string" ? r.description : null,
        width: typeof r.width === "number" ? r.width : null,
        height: typeof r.height === "number" ? r.height : null,
        // RS1: the Raw sort's stored answer only (a « product » is never extracted: already_clean)
        ...(r.raw_sort ? { labels: { sort: r.raw_sort } } : {}),
      });
    }
  }
  if (!out.size) return out;
  const links = await linksOf(admin, accountId, [...out.keys()]);
  for (const [id, c] of out) out.set(id, { ...c, links: (links.get(id) ?? []).map((l) => ({ character: l.character.toLowerCase(), path: l.path })) });
  return out;
}

/** POST /api/wardrobe/clean-batch (see the header). `raw` = the request's JSON. → the status and the answer. `runDeps` =
 *  the run order's deps over its defaults (the golden's: the same service client, its writes refused). */
export async function startCleanBatch(admin: SupabaseClient, user: CleanUser, raw: unknown, runDeps?: { admin?: () => SupabaseClient }): Promise<CleanAnswer> {
  const read = readCleanBatchBody(raw);
  if ("error" in read) return { status: read.status, body: { error: read.error } };
  let req = read.ok;
  // OP5b (LIB-7): Retry by reference — the failed child's own photo and destination, not the tab's memory
  if (req.retryOf) {
    const plan = retryPlanOf(await readCleanRun(admin, user.id, req.retryOf), Date.now());
    if ("error" in plan) return { status: plan.status, body: { error: plan.error } };
    req = { ...req, itemIds: [plan.ok.itemId], destination: plan.ok.destination };
  }
  // OC1: the template pair (the reader picks one per photo) and the first engine; the request's model / settings /
  // template_id are accepted and ignored (the recipe decides)
  const pair = await readOutfitPair(admin, user.id);
  if (!pair) return { status: 404, body: { error: CLEAN_WORDS.noTemplate } };
  if (req.destination && !(await readAccountCharacter(admin, user.id, req.destination.character_id))) return { status: 404, body: { error: "character not found" } };
  const engine = OUTFIT_ENGINES.seedream;
  const templates = cleanPairRefsOf(pair);
  const template = templates.frontBack;

  // the photos: rows + links, the busy ones (an unfinished clean run), the Trash's unlinked only when needed
  const [found, active] = await Promise.all([readCandidates(admin, user.id, req.itemIds), readCleanActive(admin, user.id)]);
  const needUnlinked = [...found.values()].some((c) => !c.links.length && !isStudioCopyUrl(c.url));
  // RD5b: an unassigned raw (no link) already cleaned is Done → skipped not_raw — the account's outfit index (made_from
  // first), read only when one has no link
  const [unlinkedIds, index] = needUnlinked
    ? await Promise.all([readUnlinked(admin, user.id), ownerIdsOf(admin, user.id).then((owners) => readOutfitIndex(admin, user.id, owners))])
    : [[], { pairs: [] }];
  const unlinked = new Set(unlinkedIds.map((x) => x.toLowerCase()));
  const { picks, skipped } = planCleanBatch(req.itemIds, found, busyItemsOf(active), unlinked, extractedRawsOf(index.pairs));
  // RS1 (2026-12-08, Adam): a picked raw the Raw sort found to be a product (clothes alone) is filed in Clean now — its
  // Raw links moved to "clean", compare-and-set; an unassigned one needs no move (All outfits reads its labels.sort) —
  // and never extracted (skipped already_clean). On the dry run too: the panel's first answer files it (free, idempotent)
  await fileAlreadyClean(admin, user.id, skipped);
  const dryOf = (price: { unit_usd: number; unit_max_usd: number; total_usd: number }, count: number, missing: string[] = []): CleanBatchDryRun => ({
    template, templates, model: engine.id, ...price, count, skipped, ...(missing.length ? { missing } : {}), settings: {}, resolution: null,
  });
  if (!picks.length) {
    if (req.dryRun) return { status: 200, body: dryOf({ unit_usd: 0, unit_max_usd: 0, total_usd: 0 }, 0) };
    // OP5b: every photo held by a live run (another tab, a teammate) → 409 in words, as the claim answers it
    if (skipped.length && skipped.every((x) => x.reason === "running")) return { status: 409, body: { error: CLEAN_WORDS.taken, code: "clean_taken", skipped } };
    return { status: 400, body: { error: CLEAN_WORDS.nothing, skipped } };
  }

  // one Clean outfit run per photo: its inputs { photo, characterId } (the pair's prompts are the batch's shared inputs);
  // its own params = the Studio's stamp of a Seedream try of « Front + back » on it (the save patches the one used), her,
  // autoClean
  const settings = outfitEngineSettingsOf("seedream");
  const deps = { ...(runDeps ?? {}), requireUser: async () => user };
  const launch = async (chosen: readonly CleanCandidate[]) => {
    const items: Obj[] = [];
    const itemParams: Obj[] = [];
    const itemLabels: string[] = [];
    for (const p of chosen) {
      const characterId = characterOfPick(req.destination, p.links);
      const draft = cleanDraftOf(pair.frontBack, engine.id, p, characterId, settings);
      items.push({ photo: p.url, ...(characterId ? { characterId } : {}) });
      itemParams.push({ studio: cleanStampOf(draft, pair.frontBack), characterId, autoClean: { item_id: p.id, destination: req.destination } });
      itemLabels.push(cleanLabelOf(p));
    }
    const body: Obj = {
      // OP5b: the browser's batch id is the parent's run id (a retried request meets its own row: 409)
      ...(req.batchId && !req.dryRun ? { id: req.batchId } : {}),
      inputs: { prompts: pair.prompts },
      items,
      itemLabels,
      concurrency: CLEAN_BATCH_CONCURRENCY,
      ...(req.destination ? { characterId: req.destination.character_id } : {}),
      note: studioNoteOf(engine.name, pair.front.id === pair.frontBack.id ? pair.frontBack.name : `${pair.front.name} / ${pair.frontBack.name}`),
      ...(req.dryRun ? { dryRun: true } : {}),
    };
    const extraParams = { source: "studio", cleanBatch: { v: 2, templates: cleanPairStampOf(pair), model: engine.id, destination: req.destination, count: chosen.length } };
    // OC2b: the member's cap counts each photo's worst case (the panel's « up to »), not one try of each engine
    const capUsdOf = (estimate: unknown) => cleanCapOf(estimate, chosen.length);
    const answer = await runSystemFor(systemWorkflow(outfitCleanDefinition), engine.id, body, { extraParams, itemParams, capUsdOf }, deps);
    return { status: answer.status, body: (await answer.json().catch(() => ({}))) as Obj };
  };
  // OP5b (WS-4): the claim is the database's — a 409 (23505 on the live-claim index or the batch id) is answered, never a
  // 500 (launchWithClaim, wardrobeCleanBatch.ts)
  const claimed = req.dryRun
    ? { answer: await launch(picks), picks, skipped }
    : await launchWithClaim({
        picks,
        skipped,
        batchId: req.batchId ?? null,
        launch,
        busyNow: async () => busyItemsOf(await readCleanActive(admin, user.id)),
        batchExists: async (id) => !!(await readCleanRun(admin, user.id, id, { any: true })),
      });
  const out = claimed.answer.body;
  if (claimed.answer.status < 200 || claimed.answer.status >= 300) return { status: claimed.answer.status, body: out }; // 400 · 402 · 404 · 409 · 428 · 503
  if (req.dryRun) {
    const missing = Array.isArray(out.missing) ? out.missing.filter((x): x is string => typeof x === "string") : [];
    return { status: 200, body: dryOf(cleanPriceOf(out.estimate, picks.length), picks.length, missing) };
  }
  return { status: 200, body: { batch_id: String(out.id), count: claimed.picks.length, skipped: claimed.skipped } satisfies CleanBatchLaunched };
}

/** RS1: the picks skipped already_clean → their Raw links moved to Clean (rawSortServer.ts fileProductLinks). A failure is
 *  logged, never thrown: the photo is still not extracted, and the next press (or the Raw sort's own filing) moves it. */
async function fileAlreadyClean(admin: SupabaseClient, accountId: string, skipped: readonly CleanSkip[]): Promise<void> {
  for (const s of skipped) {
    if (s.reason !== "already_clean") continue;
    try {
      await fileProductLinks(admin, accountId, s.id);
    } catch (e) {
      console.error(`[clean-batch] ${s.id}: the already-clean move failed: ${errText(e)}`);
    }
  }
}

/** one run of the account as the claim and Retry read it (`any`: whatever it is — a batch id's existence) */
async function readCleanRun(
  admin: SupabaseClient,
  accountId: string,
  id: string,
  opts: { any?: boolean } = {},
): Promise<{ status: string; parent_run_id: string | null; autoClean: unknown } | null> {
  const { data, error } = await admin
    .from("workflow_runs")
    .select("id, status, parent_run_id, error, autoClean:params->autoClean")
    .eq("user_id", accountId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`workflow_runs read: ${error.message}`);
  if (!data) return null;
  const r = data as Obj;
  if (!opts.any && !r.autoClean) return null;
  return { status: String(r.status), parent_run_id: typeof r.parent_run_id === "string" ? r.parent_run_id : null, autoClean: r.autoClean, ...(typeof r.error === "string" ? { error: r.error } : {}) };
}

// ── /active ─────────────────────────────────────────────────────────────────────────────────────────────────────
/** the account's clean children of the last CLEAN_ACTIVE_DAYS days (one read on workflow_runs (user_id, created_at)) */
export async function readCleanRuns(admin: SupabaseClient, accountId: string, now = Date.now()): Promise<CleanRunRow[]> {
  const { data, error } = await admin
    .from("workflow_runs")
    .select("id, parent_run_id, status, created_at, error, autoClean:params->autoClean")
    .eq("user_id", accountId)
    .gte("created_at", iso(now - CLEAN_ACTIVE_DAYS * DAY))
    .not("params->autoClean", "is", null)
    .order("created_at", { ascending: false })
    .limit(2000);
  if (error) throw new Error(`workflow_runs read: ${error.message}`);
  return ((data ?? []) as Obj[]).map((r) => ({
    id: String(r.id),
    parent_run_id: typeof r.parent_run_id === "string" ? r.parent_run_id : null,
    status: String(r.status),
    created_at: String(r.created_at),
    error: typeof r.error === "string" ? r.error : null,
    autoClean: r.autoClean,
  }));
}

export async function readCleanActive(admin: SupabaseClient, accountId: string, opts: { now?: number; trace?: boolean } = {}): Promise<CleanActive> {
  const now = opts.now ?? Date.now();
  const active = cleanActiveOf(await readCleanRuns(admin, accountId, now), now);
  if (!opts.trace || !active.items.length) return active;
  return withCleanTrace(active, await readCleanSteps(admin, accountId, active.items.map((i) => i.run_id)));
}

/** OC1: the listed runs' trace steps (CLEAN_TRACE_KEYS, top-level rows) — one read per 100 runs, scoped by the account */
export async function readCleanSteps(admin: SupabaseClient, accountId: string, runIds: readonly string[]): Promise<CleanStepRow[]> {
  const out: CleanStepRow[] = [];
  for (const part of chunk([...new Set(runIds)], 100)) {
    const { data, error } = await admin
      .from("workflow_steps")
      .select("run_id, key, status, outputs, error, map_index, model:inputs->>model")
      .eq("user_id", accountId)
      .in("run_id", part)
      .in("key", [...CLEAN_TRACE_KEYS])
      .is("map_index", null);
    if (error) throw new Error(`workflow_steps read: ${error.message}`);
    for (const r of (data ?? []) as Obj[]) {
      out.push({ run_id: String(r.run_id), key: String(r.key), status: String(r.status), outputs: r.outputs, error: typeof r.error === "string" ? r.error : null, map_index: null, model: typeof r.model === "string" ? r.model : null });
    }
  }
  return out;
}

// ── the auto-save ───────────────────────────────────────────────────────────────────────────────────────────────
export type SaveOutcome = { run: string; outcome: SaveDecision | "not_clean" | "busy" | "saved_now" | "failed"; clean_item_ids?: string[]; error?: string };

/** Save ONE finished clean child's output to the Library (see the header). Idempotent; never throws. */
export async function saveCleanRun(admin: SupabaseClient, runId: string, now = Date.now()): Promise<SaveOutcome> {
  try {
    const { data: run, error } = await admin.from("workflow_runs").select("*").eq("id", runId).maybeSingle();
    if (error) throw new Error(`workflow_runs read: ${error.message}`);
    const params = isObj(run?.params) ? (run.params as Obj) : null;
    const ac = readAutoClean(params?.autoClean);
    if (!run || !params) return { run: runId, outcome: "not_clean" };
    if (!ac) {
      // OP5b (WS-6): a stamp that cannot be read would be picked by the catch-up every minute for 7 days — its tries are
      // used up once, so it leaves the head of the queue
      if (isObj(params.autoClean) && run.status === "done") {
        await admin
          .from("workflow_runs")
          .update({ params: { ...params, autoClean: { ...(params.autoClean as Obj), tries: CLEAN_SAVE_TRIES, save_error: "not a Clean outfits stamp" } } })
          .eq("id", runId)
          .is("params->autoClean->>saved_at", null);
      }
      return { run: runId, outcome: "not_clean" };
    }
    const decision = saveDecisionOf(String(run.status), ac, now);
    if (decision !== "save") return { run: runId, outcome: decision, ...(ac.clean_item_ids ? { clean_item_ids: ac.clean_item_ids } : {}) };
    const accountId = String(run.user_id);
    const actor = typeof run.started_by === "string" ? run.started_by : null;

    // the claim: only one saver wins (the conditional update is re-checked on the row's latest version). OP5b (WS-6): it is
    // the FIRST write and counts the try, so anything that fails after it (the links read, the save) uses up a try
    const lease = iso(now + CLEAN_SAVE_LEASE_MS);
    let claimed: Obj = { ...(params.autoClean as Obj), tries: (ac.tries ?? 0) + 1, lease_until: lease };
    // OC1: the stamp says the template and engine the run used (Save to Library reads it: the raw → Done, the pair)
    const studio = cleanStampPatchOf(params, run.outputs);
    const base: Obj = studio ? { ...params, studio } : params;
    const { data: won, error: cErr } = await admin
      .from("workflow_runs")
      .update({ params: { ...base, autoClean: claimed } })
      .eq("id", runId)
      .eq("status", "done")
      .is("params->autoClean->>saved_at", null)
      .or(`params->autoClean->>lease_until.is.null,params->autoClean->>lease_until.lt."${iso(now)}"`)
      .select("id");
    if (cErr) throw new Error(`clean claim: ${cErr.message}`);
    if (!(won ?? []).length) return { run: runId, outcome: "busy" };
    /** a write under our lease (nothing if another saver took the row over) */
    const underLease = async (autoClean: Obj, what: string) => {
      const { error: rErr } = await admin.from("workflow_runs").update({ params: { ...base, autoClean } }).eq("id", runId).eq("params->autoClean->>lease_until", lease);
      if (rErr) console.error(`[clean-batch] run ${runId}: ${what} failed: ${rErr.message}`);
    };
    const release = (patch: Obj) => underLease({ ...claimed, lease_until: null, ...patch }, "the save's record");

    try {
      // the save's targets, fixed at the first claim that reads them (a retry files to the same models even after the raw
      // moved) — written under the lease before anything is filed
      let targets = ac.targets;
      if (!targets) {
        targets = saveTargetsOf(ac.destination, (await linksOf(admin, accountId, [ac.item_id])).get(ac.item_id) ?? []);
        claimed = { ...claimed, targets };
        await underLease(claimed, "the save's targets");
      }
      const urls = outputUrlsOf(run.outputs);
      if (!urls.length) throw new Error(CLEAN_WORDS.noOutput);
      const account = { id: accountId, ownerIds: await ownerIdsOf(admin, accountId), actor };
      const ids: string[] = [];
      const filed: string[] = [];
      // Save to Library's own code, once per target (the first files the copy, links it and moves the raw to Done for
      // every model holding it in Raw; the next ones meet the same copy and link it to their model)
      for (const t of targets) {
        const out = await saveOutputsToLibrary(admin, account, { urls, characterId: t.character, path: t.path });
        if ("error" in out) throw new Error(out.error);
        for (const it of out.items) {
          if (!ids.includes(it.id.toLowerCase())) ids.push(it.id.toLowerCase());
          if (typeof it.url === "string" && !filed.includes(it.url)) filed.push(it.url);
        }
      }
      const follow = followerLinkOf(ac.destination, (await linksOf(admin, accountId, [ac.item_id])).get(ac.item_id) ?? []);
      if (follow) {
        const w = await writeCharacterLinks(admin, accountId, actor, { itemIds: [ac.item_id], characterId: follow.character, on: true, path: follow.path });
        if ("notFound" in w) console.warn(`[clean-batch] run ${runId}: the raw's Done link skipped: ${w.notFound}`);
      }
      await release({ saved_at: iso(Date.now()), clean_item_ids: ids, save_error: null });
      // OP5b (WS-8): warm the display variant of the Library COPIES just filed (what the Library and « See extracted
      // outfit » open), awaited once the save is recorded — never the Studio output's, never a floating promise
      await warmDisplayVariants(filed).catch(() => undefined);
      return { run: runId, outcome: "saved_now", clean_item_ids: ids };
    } catch (e) {
      await release({ save_error: errText(e) });
      return { run: runId, outcome: "failed", error: errText(e) };
    }
  } catch (e) {
    console.error(`[clean-batch] run ${runId}: the save failed: ${errText(e)}`);
    return { run: runId, outcome: "failed", error: errText(e) };
  }
}

/** The catch-up (see the header): finished, unsaved clean children → saveCleanRun each (oldest first), within `budgetMs`.
 *  Never throws. */
export async function saveDueCleanRuns(
  admin: SupabaseClient,
  opts: { accountId?: string; minAgeMs: number; limit?: number; budgetMs?: number; now?: number },
): Promise<{ looked: number; saved: number; failed: number }> {
  const started = Date.now();
  const now = opts.now ?? started;
  const tally = { looked: 0, saved: 0, failed: 0 };
  try {
    let q = admin
      .from("workflow_runs")
      .select("id")
      .eq("status", "done")
      .gte("created_at", iso(now - CLEAN_ACTIVE_DAYS * DAY))
      .lte("finished_at", iso(now - opts.minAgeMs))
      .not("params->autoClean", "is", null)
      .is("params->autoClean->>saved_at", null)
      .or(`params->autoClean->>tries.is.null,params->autoClean->>tries.lt.${CLEAN_SAVE_TRIES}`)
      // OP5b (WS-6): the fewest tries first, then the oldest — a row that keeps failing cannot hold the head of the queue
      .order("params->autoClean->tries", { ascending: true, nullsFirst: true })
      .order("finished_at", { ascending: true })
      .limit(opts.limit ?? 20);
    if (opts.accountId) q = q.eq("user_id", opts.accountId);
    const { data, error } = await q;
    if (error) throw new Error(`workflow_runs read: ${error.message}`);
    for (const r of (data ?? []) as { id: string }[]) {
      if (opts.budgetMs !== undefined && Date.now() - started > opts.budgetMs) break;
      tally.looked++;
      const o = await saveCleanRun(admin, String(r.id));
      if (o.outcome === "saved_now") tally.saved++;
      if (o.outcome === "failed") tally.failed++;
    }
  } catch (e) {
    console.error(`[clean-batch] catch-up failed: ${errText(e)}`);
  }
  return tally;
}
