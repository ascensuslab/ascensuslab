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
//   saveCleanRun(admin, runId)          the auto-save of ONE finished child: saveDecisionOf → a CLAIM (a conditional
//                                       update: still done, not saved, no live lease — only one saver wins; the targets
//                                       fixed at the first claim) → Save to Library's own code (saveOutputsToLibrary: copy,
//                                       row, link, made_from, the pairs cache, the raw → raw/done for every model holding
//                                       it in Raw) once per target → the destination's follower link → saved_at +
//                                       clean_item_ids (only while the lease is still ours). A failure → save_error, the
//                                       lease freed; the raw has not moved (it moves only inside a save that filed its
//                                       Clean). Never throws.
//   saveDueCleanRuns(admin, opts)       the catch-up: finished children with autoClean, not saved, fewer than 5 claims,
//                                       finished ≥ minAgeMs ago → saveCleanRun each, within a budget. Called by the minute
//                                       tick (/api/workflows/tick, minAge 60 s) and, for one account, by GET /active once
//                                       the answer is sent (minAge 0: a watched batch saves within its poll).
//   readCleanActive(admin, accountId)   GET /active's answer: the account's clean children of the last 7 days (ONE read on
//                                       (user_id, created_at)) → cleanActiveOf.
// Why not in the Trigger worker at the end of runRecipe: the save needs saved/store (next/server) and the pairs cache
// lives in the Vercel instance; the worker imports none of this (docs/changes/2026-12-07-rd2-clean-batch.md).

import type { SupabaseClient } from "@supabase/supabase-js";
import { runDefinitionFor } from "@/app/api/workflows/_lib/handlers";
import { getModel } from "@/lib/models/catalog";
import { modelDefinition } from "@/lib/workflows/oneStep";
import { autoDurationOf, sentSettings, studioNoteOf, studioStarts, STUDIO_DEFAULT_MODEL } from "@/lib/studio/play";
import { toModelPrompt } from "@/lib/studio/tags";
import { buildStudioInputs } from "@/lib/studio/studioInputs";
import { readOutfitTemplate } from "@/lib/studio/outfitTemplateServer";
import { probePicture } from "@/lib/picturePreflight";
import { ownerIdsOf } from "@/lib/storageOwners";
import { linksOf, readAccountCharacter, writeCharacterLinks } from "@/lib/wardrobeLinks";
import { readOutfitIndex, readUnlinked } from "@/lib/wardrobeOutfitIndexServer";
import { isStudioCopyUrl } from "@/lib/wardrobeAllOutfits";
import { saveOutputsToLibrary } from "@/lib/wardrobeFromOutputsServer";
import { warmDisplayVariants } from "@/lib/thumb";
import {
  CLEAN_ACTIVE_DAYS,
  CLEAN_BATCH_CONCURRENCY,
  CLEAN_SAVE_LEASE_MS,
  CLEAN_SAVE_TRIES,
  CLEAN_WORDS,
  busyItemsOf,
  characterOfPick,
  checkCleanSettings,
  cleanActiveOf,
  cleanSettingsOf,
  cleanDraftOf,
  cleanLabelOf,
  cleanStampOf,
  extractedRawsOf,
  followerLinkOf,
  outputUrlsOf,
  planCleanBatch,
  readAutoClean,
  readCleanBatchBody,
  saveDecisionOf,
  saveTargetsOf,
  type CleanActive,
  type CleanBatchDryRun,
  type CleanBatchLaunched,
  type CleanCandidate,
  type CleanResolution,
  type CleanRunRow,
  type CleanSettings,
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
    const { data, error } = await admin.from("wardrobe_items").select("id, url, name, description, width, height").eq("user_id", accountId).in("id", part);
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
  const req = read.ok;
  // the template and the engine
  const got = await readOutfitTemplate(admin, user.id, req.templateId);
  if (!got) return { status: 404, body: { error: CLEAN_WORDS.noTemplate } };
  const tpl = got.template;
  const modelId = req.model ?? got.model ?? STUDIO_DEFAULT_MODEL.image;
  const model = await getModel(modelId);
  if (!model || model.kind !== "image") return { status: 400, body: { error: CLEAN_WORDS.badModel } };
  if (req.destination && !(await readAccountCharacter(admin, user.id, req.destination.character_id))) return { status: 404, body: { error: "character not found" } };
  // RD2c: the engine's settings — the request's (each one of the engine's own), the resolution at 2K unless set
  const badSettings = req.settings ? checkCleanSettings(model.fields, req.settings) : null;
  if (badSettings) return { status: 400, body: { error: badSettings } };
  const { settings: batchSettings, resolution: res } = cleanSettingsOf(model.fields, req.settings);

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
  const template = { id: tpl.id, name: tpl.name };
  if (!picks.length) {
    if (req.dryRun) return { status: 200, body: { template, model: model.id, unit_usd: 0, total_usd: 0, count: 0, skipped, settings: batchSettings, resolution: res ? { field: res.field, value: batchSettings[res.field], options: res.options.map((o) => ({ ...o, unit_usd: null })) } : null } satisfies CleanBatchDryRun };
    return { status: 400, body: { error: CLEAN_WORDS.nothing, skipped } };
  }

  // each photo's Generate, as the Studio builds it (StudioPlay's press: settings → sentSettings → toModelPrompt → inputs)
  const firstOf = new Map<string, { w: number; h: number } | null>();
  const buildOne = async (p: CleanCandidate, set: CleanSettings): Promise<{ ok: true; inputs: Obj; params: Obj; label: string } | { ok: false; error: string }> => {
    const characterId = characterOfPick(req.destination, p.links);
    const draft = cleanDraftOf(tpl, model.id, p, characterId, set);
    const settings = { ...studioStarts(model.fields, "image"), ...(draft.settings[model.id] ?? {}) };
    if (!firstOf.has(p.id)) firstOf.set(p.id, p.width && p.height ? { w: p.width, h: p.height } : await probePicture(p.url).then((f) => (f?.width && f.height ? { w: f.width, h: f.height } : null), () => null));
    const sent = sentSettings(model.fields, autoDurationOf([], settings, false).sent, firstOf.get(p.id) ?? null, "image");
    const b = buildStudioInputs(model.fields, toModelPrompt(draft.prompt, model.id, "image"), sent.settings, [{ url: p.url, kind: "image" }]);
    if (!b.ok) return { ok: false, error: `Not run: ${b.error}` };
    return { ok: true, inputs: b.inputs, params: { studio: cleanStampOf(draft, tpl), characterId, autoClean: { item_id: p.id, destination: req.destination } }, label: cleanLabelOf(p) };
  };
  const items: Obj[] = [];
  const itemParams: Obj[] = [];
  const itemLabels: string[] = [];
  for (const p of picks) {
    const one = await buildOne(p, batchSettings);
    if (!one.ok) return { status: 400, body: { error: one.error } };
    items.push(one.inputs);
    itemParams.push(one.params);
    itemLabels.push(one.label);
  }
  const bodyOf = (its: Obj[], labels: string[]): Obj => ({
    definition: modelDefinition(model, { advanced: true }),
    inputs: {},
    items: its,
    itemLabels: labels,
    concurrency: CLEAN_BATCH_CONCURRENCY,
    ...(req.destination ? { characterId: req.destination.character_id } : {}),
    note: studioNoteOf(model.name, tpl.name),
    stamp: { model: model.id, provider: "atlas" },
    ...(req.dryRun ? { dryRun: true } : {}),
  });
  const deps = { ...(runDeps ?? {}), requireUser: async () => user };
  const usdOf = (out: Obj): number => (isObj(out.estimate) && typeof out.estimate.usd === "number" ? out.estimate.usd : 0);
  const extraParams = { source: "studio", cleanBatch: { v: 1, template, model: model.id, destination: req.destination, settings: batchSettings, count: picks.length } };
  // RD2c: a dry run also prices each other resolution choice — the same order on the first photo alone, that choice set
  const others = req.dryRun && res ? res.options.filter((o) => String(o.value) !== String(batchSettings[res.field])) : [];
  const [answer, ...priced] = await Promise.all([
    runDefinitionFor(bodyOf(items, itemLabels), { extraParams, itemParams }, deps),
    ...others.map(async (o): Promise<number | null> => {
      try {
        const one = await buildOne(picks[0], { ...batchSettings, [res!.field]: o.value });
        if (!one.ok) return null;
        const r = await runDefinitionFor(bodyOf([one.inputs], [one.label]), { extraParams, itemParams: [one.params] }, deps);
        const out = (await r.json().catch(() => ({}))) as Obj;
        const usd = usdOf(out);
        return r.ok && usd > 0 ? Math.round(usd * 1e6) / 1e6 : null;
      } catch {
        return null;
      }
    }),
  ]);
  const out = (await answer.json().catch(() => ({}))) as Obj;
  if (!answer.ok) return { status: answer.status, body: out }; // 400 · 402 · 404 · 428 · 503 as the run route answers them
  if (req.dryRun) {
    const usd = usdOf(out);
    const unit = Math.round((usd / picks.length) * 1e6) / 1e6;
    const missing = Array.isArray(out.missing) ? out.missing.filter((x): x is string => typeof x === "string") : [];
    const resolution: CleanResolution | null = res
      ? {
          field: res.field,
          value: batchSettings[res.field],
          options: res.options.map((o) => {
            const at = others.indexOf(o);
            return { ...o, unit_usd: at < 0 ? (usd > 0 ? unit : null) : priced[at] };
          }),
        }
      : null;
    return {
      status: 200,
      body: { template, model: model.id, unit_usd: unit, total_usd: usd, count: picks.length, skipped, ...(missing.length ? { missing } : {}), settings: batchSettings, resolution } satisfies CleanBatchDryRun,
    };
  }
  return { status: 200, body: { batch_id: String(out.id), count: picks.length, skipped } satisfies CleanBatchLaunched };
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

export async function readCleanActive(admin: SupabaseClient, accountId: string, now = Date.now()): Promise<CleanActive> {
  return cleanActiveOf(await readCleanRuns(admin, accountId, now), now);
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
    if (!run || !params || !ac) return { run: runId, outcome: "not_clean" };
    const decision = saveDecisionOf(String(run.status), ac, now);
    if (decision !== "save") return { run: runId, outcome: decision, ...(ac.clean_item_ids ? { clean_item_ids: ac.clean_item_ids } : {}) };
    const accountId = String(run.user_id);
    const actor = typeof run.started_by === "string" ? run.started_by : null;

    // the claim: only one saver wins (the conditional update is re-checked on the row's latest version)
    const targets = ac.targets ?? saveTargetsOf(ac.destination, (await linksOf(admin, accountId, [ac.item_id])).get(ac.item_id) ?? []);
    const lease = iso(now + CLEAN_SAVE_LEASE_MS);
    const claimed = { ...(params.autoClean as Obj), targets, tries: (ac.tries ?? 0) + 1, lease_until: lease };
    const { data: won, error: cErr } = await admin
      .from("workflow_runs")
      .update({ params: { ...params, autoClean: claimed } })
      .eq("id", runId)
      .eq("status", "done")
      .is("params->autoClean->>saved_at", null)
      .or(`params->autoClean->>lease_until.is.null,params->autoClean->>lease_until.lt."${iso(now)}"`)
      .select("id");
    if (cErr) throw new Error(`clean claim: ${cErr.message}`);
    if (!(won ?? []).length) return { run: runId, outcome: "busy" };
    const release = async (patch: Obj) => {
      const { error: rErr } = await admin
        .from("workflow_runs")
        .update({ params: { ...params, autoClean: { ...claimed, lease_until: null, ...patch } } })
        .eq("id", runId)
        .eq("params->autoClean->>lease_until", lease);
      if (rErr) console.error(`[clean-batch] run ${runId}: the save's record failed: ${rErr.message}`);
    };

    try {
      const urls = outputUrlsOf(run.outputs);
      if (!urls.length) throw new Error(CLEAN_WORDS.noOutput);
      const account = { id: accountId, ownerIds: await ownerIdsOf(admin, accountId), actor };
      const ids: string[] = [];
      // Save to Library's own code, once per target (the first files the copy, links it and moves the raw to Done for
      // every model holding it in Raw; the next ones meet the same copy and link it to their model)
      for (const t of targets) {
        const out = await saveOutputsToLibrary(admin, account, { urls, characterId: t.character, path: t.path });
        if ("error" in out) throw new Error(out.error);
        for (const it of out.items) if (!ids.includes(it.id.toLowerCase())) ids.push(it.id.toLowerCase());
      }
      const follow = followerLinkOf(ac.destination, (await linksOf(admin, accountId, [ac.item_id])).get(ac.item_id) ?? []);
      if (follow) {
        const w = await writeCharacterLinks(admin, accountId, actor, { itemIds: [ac.item_id], characterId: follow.character, on: true, path: follow.path });
        if ("notFound" in w) console.warn(`[clean-batch] run ${runId}: the raw's Done link skipped: ${w.notFound}`);
      }
      await release({ saved_at: iso(Date.now()), clean_item_ids: ids, save_error: null });
      void warmDisplayVariants(urls).catch(() => undefined);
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
