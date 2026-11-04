// Queue from Trending (slice H2, 2026-10-14 — design/handoff-trending-2026-10-14/CHANGES.md §4 "Queue",
// reference-data/copy-request.json; docs/TRENDING_HUB_PLAN.md "The contract", Fable's call 3). SERVER-ONLY.
// POST /api/trending/copy-run (copy-request.json's shape):
//   { workflow: { id: "builtin:video" | "system/video-wan-3.0" | <a saved workflow's id>, presetId? }, character: { id },
//     items: [{ reel_id, outfit: { mode: pick|own|none, outfit_id? }, note? }], dryRun?, id? }
//   dryRun → the PRICE: the run route's own dry run of ONE run on the stand-in clip (the engine's estimate — never a second
//     price formula) + the paid steps' names + the clip input's max seconds → { steps, names, capSeconds, settings,
//     workflow }; the sheet folds it per reel with the Run popover's maths (copyModel.priceOf). Items are not needed.
//   else → the RUN: for every item our copy of the reel (copy.ts copyMany — the store's shared copy when it landed), a
//     reel over the clip cap trimmed to its first `cap` seconds through the existing trim path (trimServer.trimClip — the
//     /api/video/trim core; the original copy is kept), then ONE call of the run route (runWorkflowRoute, in-process, the
//     session's user) on the workflow with `items` = one per reel (copyModel.runItemOf: the clip, the character + its
//     outfit, the note → the `extra` input), concurrency 8, note "Copied from Trending"; then one trending_copies row per
//     item (queued; the child runs' ids are childRunId(batch, i) — store.ts inserts them with the batch). The run route's
//     refusal (its status and words — the spend guard's, a missing key's, a bad value's) is the answer as it came.
//     → { run_id, items: [{ reel_id, run_id }] }. Nothing else spends.
// V1 (2026-10-14, the one-call Video): each item gets its character's saved look (the body inputs) — the run route
// fills it (bodyLook.ts withSavedLooks: an item that gives no body input itself takes its character's look, none saved
// = picture only; the preset's values never override it), so the items here carry none; the dry run's echo of the
// inputs shows it, and the settings line says it ("body: massive, thin, wide, big" / "body: picture only").
// CP1 (2026-10-17, docs/TRENDING.md "Copies on demand (CP1)"): a reel USED here is the store's to copy — in store mode
// its shared copy is made in place first (storeCopy.copyStoredNow: a lazy library row too, the row done), so copyMany
// answers from it with no per-user download; that copy failing changes nothing (copyMany copies as before).
// AN1 (2026-10-29, Daniel: "We don't need the guessing of the outfits"): the outfit is Pick… (an outfit_id — her ★ default
// outfit or one picked in the Library) · Own clothes · None; there is no Auto mode and no pick to wait for. A mode left out
// reads pick when an outfit_id is given, else none; "auto" is refused like any unknown mode. trending_copies.pick_id is
// never written again (the column stays).

import type { SupabaseClient } from "@supabase/supabase-js";
import { BRAND } from "@/lib/brand";
import { getWorkflowRoute, runWorkflowRoute } from "@/app/api/workflows/_lib/handlers";
import { bodyWordsOf } from "@/lib/bodyLook";
import { getCatalogEntry } from "@/lib/models/catalog";
import { getLlmModel } from "@/lib/workflows/llmCatalog";
import { childRunId } from "@/lib/workflows/ids";
import { trimClip } from "@/lib/trimServer";
import { videoSeconds } from "@/lib/videoSeconds";
import { parallel } from "@/lib/parallel";
import { copyMany } from "@/lib/trending/copy";
import { getSource, usesStore } from "@/lib/trending/source";
import { copyStoredNow } from "@/lib/trending/storeCopy";
import { postKeyOfItem, trendingKey } from "@/lib/trending/marks";
import { ITEM_ID_RE } from "@/lib/trending/shape";
import { shortModelName } from "@/components/workflows/libraryView";
import { COPY_RUN_NOTE, OUTFIT_MODES, copyInputsOf, isTrimmed, runItemOf, type CopyInputs, type DryPrice, type OutfitMode } from "@/components/trending/copy/copyModel";
import type { EstStep, LineStep } from "@/components/run/popoverView";
import type { TrendingItem } from "@/lib/trending/types";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** the Run popover's stand-in clip (RunPopover.tsx STAND_IN_CLIP — a client file; the same URL): the dry run prices one
 *  run without a real clip (the clip's own URL never changes the price) */
export const STAND_IN_CLIP = `${BRAND.storageUrl}/estimate/stand-in.mp4`;
export const COPY_CONCURRENCY = 8;
/** at most this many reels per Queue (the sheet's set; the copy route's batch cap) */
export const COPY_MAX_ITEMS = 50;
const TRIM_LANES = 3;

export class CopyRunError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly more: Obj = {},
  ) {
    super(message);
  }
}

export type CopyItemReq = { reel_id: string; mode: OutfitMode; outfit_id: string | null; note: string };
export type CopyReq = { workflow: string; presetId: string | null; characterId: string; items: CopyItemReq[]; dryRun: boolean; id: string | null };

/** "system/video-wan-3.0" (copy-request.json's) → "builtin:video"; a builtin ref / a uuid as given */
export function workflowRefOf(v: unknown): string | null {
  if (v === undefined || v === null || v === "") return "builtin:video";
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (s === "system/video-wan-3.0") return "builtin:video";
  if (/^builtin:[a-z0-9-]{1,40}$/.test(s) || UUID_RE.test(s)) return s.toLowerCase();
  return null;
}

/** the body → the request, or the refusal in words (pure) */
export function readCopyReq(v: unknown): { ok: true; req: CopyReq } | { ok: false; error: string } {
  if (!isObj(v)) return { ok: false, error: "Send the copy as { workflow, character, items }." };
  const wf = isObj(v.workflow) ? v.workflow : {};
  const workflow = workflowRefOf(wf.id);
  if (!workflow) return { ok: false, error: "workflow.id is builtin:video or one of your workflows' ids." };
  const presetId = typeof wf.presetId === "string" && UUID_RE.test(wf.presetId) ? wf.presetId.toLowerCase() : null;
  const ch = isObj(v.character) ? v.character : {};
  if (typeof ch.id !== "string" || !UUID_RE.test(ch.id)) return { ok: false, error: "character.id is one of your characters' ids." };
  const dryRun = v.dryRun === true;
  const raw = Array.isArray(v.items) ? v.items : [];
  if (!dryRun && raw.length === 0) return { ok: false, error: "Nothing to queue: items is empty." };
  if (raw.length > COPY_MAX_ITEMS) return { ok: false, error: `At most ${COPY_MAX_ITEMS} reels per queue.` };
  const items: CopyItemReq[] = [];
  for (const [i, it] of raw.entries()) {
    if (!isObj(it) || typeof it.reel_id !== "string" || !ITEM_ID_RE.test(it.reel_id)) return { ok: false, error: `items[${i}].reel_id is a feed item's id.` };
    const o = isObj(it.outfit) ? it.outfit : {};
    const outfitId = typeof o.outfit_id === "string" && UUID_RE.test(o.outfit_id) ? o.outfit_id.toLowerCase() : null;
    const mode = (typeof o.mode === "string" ? o.mode : outfitId ? "pick" : "none") as OutfitMode;
    if (!OUTFIT_MODES.includes(mode)) return { ok: false, error: `items[${i}].outfit.mode is pick, own or none.` };
    if (mode === "pick" && !outfitId) return { ok: false, error: `items[${i}]: no outfit picked — pick one first.` };
    const note = typeof it.note === "string" ? it.note.replace(/\s+/g, " ").trim() : "";
    if (note.length > 1000) return { ok: false, error: `items[${i}].note is at most 1000 characters.` };
    items.push({ reel_id: it.reel_id, mode, outfit_id: outfitId, note });
  }
  if (new Set(items.map((x) => x.reel_id)).size !== items.length) return { ok: false, error: "A reel is listed twice." };
  const id = typeof v.id === "string" && UUID_RE.test(v.id) ? v.id.toLowerCase() : null;
  return { ok: true, req: { workflow, presetId, characterId: ch.id.toLowerCase(), items, dryRun, id } };
}

// ── the workflow (its definition through the run route's own GET) ──────────────────────────────────────────────
type Def = { name: string; inputs: { key: string; type: string; item?: string; widget?: string; maxSeconds?: number; default?: unknown }[]; steps: { key: string; kind: string; title?: string; with?: Obj }[] };

const ctxOf = (id: string) => ({ params: Promise.resolve({ id }) });
const asUser = (userId: string) => ({ requireUser: async () => ({ id: userId }) });
async function answerOf(res: Response): Promise<Obj> {
  const d = (await res.json().catch(() => null)) as Obj | null;
  if (!res.ok || !d) throw new CopyRunError(res.status || 500, typeof d?.error === "string" ? d.error : `The run route answered ${res.status}.`, d && Array.isArray(d.errors) ? { errors: d.errors } : {});
  return d;
}

async function definitionOf(userId: string, ref: string): Promise<{ ref: string; name: string; def: Def; keys: CopyInputs }> {
  const d = await answerOf(await getWorkflowRoute(new Request(`http://local/api/workflows/${encodeURIComponent(ref)}`), ctxOf(ref), asUser(userId)));
  const def = d.definition as Def;
  const keys = isObj(def) && Array.isArray(def.inputs) ? copyInputsOf(def.inputs) : null;
  if (!keys || (!keys.people && !keys.character)) throw new CopyRunError(400, "This workflow has no clip and character inputs — pick Video · Wan 3.0 Prime or a workflow that takes a clip.");
  return { ref: String(d.ref ?? ref), name: String(d.name ?? def.name ?? ref), def, keys };
}

const literal = (v: unknown): string | null => {
  const x = isObj(v) && "$literal" in v ? v.$literal : v;
  return typeof x === "string" && x && !x.startsWith("$") ? x : null;
};
/** the paid steps as the lines name them (Editor.tsx lineStepsOf's rules, on the server's catalogs): an llm step → its
 *  model's name ("Gemini 3.8 Flash"), a model step → the catalog's short name ("Wan 3.0 Prime"), billed by the clip's
 *  seconds when its duration comes from the graph */
export function lineStepsOf(def: Def, defaultLlm = "google/gemini-3.8-flash"): LineStep[] {
  const out: LineStep[] = [];
  for (const s of def.steps) {
    const w = s.with ?? {};
    if (s.kind === "llm") out.push({ key: s.key, kind: s.kind, name: getLlmModel(literal(w.model) ?? defaultLlm)?.name ?? "LLM" });
    else if (s.kind === "model") {
      const id = literal(w.model);
      const e = id ? getCatalogEntry(id) : null;
      const dur = w.duration;
      const bySeconds = (typeof dur === "string" && dur.startsWith("$")) || (dur === undefined && typeof (w.budget as Obj | undefined)?.duration === "number");
      const name = e ? shortModelName(e.name).replace(/([A-Za-z0-9])-(?=\d|[A-Z])/g, "$1 ") : (s.title ?? "Model");
      out.push({ key: s.key, kind: s.kind, name, bySeconds });
    } else if (s.kind === "gpu") out.push({ key: s.key, kind: s.kind, name: (s.title ?? "GPU").replace(/ swap$/, "") });
  }
  return out;
}
/** the clip input's max seconds: the Measure step's, else the input's own (Editor.tsx capOf) */
export function capOf(def: Def, clipKey: string): number | null {
  const m = def.steps.find((s) => s.kind === "measure" && s.with?.video === `$inputs.${clipKey}`);
  const v = m?.with?.maxSeconds;
  if (typeof v === "number" && v > 0) return v;
  const i = def.inputs.find((x) => x.key === clipKey)?.maxSeconds;
  return typeof i === "number" && i > 0 ? i : null;
}

/** "480p · sound on" — the run's resolution + sound, as the workflow / preset sets them (the sheet never picks one);
 *  V1 (2026-10-14): + the one-call Video's body as the run takes it — "body: massive, thin, wide, big" or "body: picture
 *  only" (the character's saved look, filled by the run route: bodyLook.ts withSavedLooks — the dry run echoes it) */
export function settingsWords(values: Obj): string {
  const parts: string[] = [];
  if (typeof values.resolution === "string" && values.resolution) parts.push(values.resolution);
  if (typeof values.audio === "boolean") parts.push(values.audio ? "sound on" : "sound off");
  const body = bodyWordsOf(values);
  if (body) parts.push(`body: ${body}`);
  return parts.join(" · ");
}

const peopleOf = (keys: CopyInputs, characterId: string): Obj =>
  keys.people ? { [keys.people]: [{ characterId }] } : keys.character ? { [keys.character]: characterId } : {};

/** the price (see the header) */
export async function copyPrice(userId: string, req: CopyReq): Promise<DryPrice & { settings: string; workflow: { ref: string; name: string } }> {
  const wf = await definitionOf(userId, req.workflow);
  const body = { inputs: { [wf.keys.clip]: STAND_IN_CLIP, ...peopleOf(wf.keys, req.characterId) }, ...(req.presetId ? { presetId: req.presetId } : {}), characterId: req.characterId, dryRun: true };
  const d = await answerOf(await runWorkflowRoute(new Request("http://local/run", { method: "POST", body: JSON.stringify(body) }), ctxOf(wf.ref), asUser(userId)));
  const est = isObj(d.estimate) ? d.estimate : {};
  const steps = (Array.isArray(est.steps) ? est.steps : []) as EstStep[];
  return { steps, names: lineStepsOf(wf.def), capSeconds: capOf(wf.def, wf.keys.clip), settings: settingsWords(isObj(d.inputs) ? d.inputs : {}), workflow: { ref: wf.ref, name: wf.name } };
}

/** the source key a Done mark for this item goes under (marks.ts: its post first) */
export const sourceKeyOf = (item: Pick<TrendingItem, "id" | "original_url">): string => postKeyOfItem(item) ?? trendingKey(item.id);

/** the run (see the header). TM1: `queuedBy` = the person who queued it → trending_copies.queued_by (absent / null = not
 *  written — team.ts actorOf); the run itself is signed and capped by the run route (its actorOf / memberCap). */
export async function copyRun(admin: SupabaseClient, userId: string, req: CopyReq, queuedBy: string | null = null): Promise<{ run_id: string; items: { reel_id: string; run_id: string }[] }> {
  const wf = await definitionOf(userId, req.workflow);
  const cap = capOf(wf.def, wf.keys.clip);
  const source = getSource(userId);
  const found = await source.getMany(req.items.map((x) => x.reel_id));
  for (const x of req.items) {
    const it = found.get(x.reel_id);
    if (!it) throw new CopyRunError(404, "This reel is gone from the feed (deleted, or no longer listed).", { id: x.reel_id });
    if (it.type !== "reel" || it.media[0]?.kind !== "video") throw new CopyRunError(400, `${it.author_handle}: only reels can be copied this round.`, { id: x.reel_id });
  }
  const items = req.items.map((x) => found.get(x.reel_id)!);
  // CP1: the store's shared copies first (store mode — the rows done; never throws)
  if (usesStore()) await copyStoredNow(admin, items.map((it) => it.id));
  // our copies (the first failure fails the queue — nothing is run)
  const files = await copyMany(userId, items.map((item) => ({ item, which: [0] })));
  // a reel over the cap → its first `cap` seconds (the original copy stays)
  const clips: string[] = files.map((f) => f.url);
  const failures: string[] = [];
  await parallel(files, TRIM_LANES, async (f, i) => {
    try {
      let seconds = items[i]!.media[0]!.duration_seconds ?? f.seconds ?? 0;
      if (!(seconds > 0) && cap) seconds = await videoSeconds(f.url);
      if (cap && isTrimmed(seconds, cap)) clips[i] = (await trimClip({ userId, url: f.url, start: 0, seconds: cap, requireVideo: true })).url;
    } catch (e) {
      failures.push(`${items[i]!.author_handle}: not trimmed (${e instanceof Error ? e.message : String(e)})`);
    }
  });
  if (failures.length) throw new CopyRunError(502, failures[0]!);
  const runItems = req.items.map((x, i) => runItemOf(wf.keys, { clip: clips[i]!, characterId: req.characterId, mode: x.mode, outfitId: x.outfit_id, note: x.note }));
  const body = {
    items: runItems,
    concurrency: Math.min(COPY_CONCURRENCY, Math.max(1, runItems.length)),
    ...(req.presetId ? { presetId: req.presetId } : {}),
    characterId: req.characterId,
    note: COPY_RUN_NOTE,
    ...(req.id ? { id: req.id } : {}),
  };
  const d = await answerOf(await runWorkflowRoute(new Request("http://local/run", { method: "POST", body: JSON.stringify(body) }), ctxOf(wf.ref), asUser(userId)));
  const batch = String(d.id ?? "").toLowerCase();
  if (!UUID_RE.test(batch)) throw new CopyRunError(500, "The run was not created.");
  const out = req.items.map((x, i) => ({ reel_id: x.reel_id, run_id: childRunId(batch, i) }));
  const rows = req.items.map((x, i) => ({
    user_id: userId,
    item_id: x.reel_id,
    source_key: sourceKeyOf(items[i]!),
    character_id: req.characterId,
    run_id: out[i]!.run_id,
    batch_id: batch,
    outfit_mode: x.mode,
    outfit_id: x.mode === "pick" ? x.outfit_id : null,
    note: x.note,
    status: "queued",
    ...(queuedBy ? { queued_by: queuedBy } : {}),
  }));
  const { error } = await admin.from("trending_copies").insert(rows);
  if (error) console.error(`trending copy-run ${batch}: the copy rows were not written: ${error.message}`);
  return { run_id: batch, items: out };
}
