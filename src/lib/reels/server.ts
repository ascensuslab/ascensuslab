// The Reels page's server side (RP1, 2026-11-30). SERVER ONLY (the service role; the routes under /api/reels gate the
// session and pass the account). The page's rules are src/lib/reels/pageModel.ts; the runs are the reel workflow's
// (src/lib/reels/definition.ts, a batch paused after the cut-out) and the outfit change's (src/lib/reels/outfit.ts).
//   readReels      the setups, the last reel batches with a card per reel, the prices
//   saveSetup      a character's four reel pictures (+ her look in words), one preset per character ("reels:setup")
//   reelsBody      the batch's run body: the setup, one item per reel (its clip on our storage), paused after the cut-out
//   setCheck       OK / Skip / undo, and which swap the video uses (the first, or an outfit change)
//   outfitBody     an outfit change's run body: the reel's depth map, pictures and swap prompt + the outfit
//   makeVideos     the OK'd reels → their swap and cut-out put in (an outfit kept), the resolution set, continued (Wan);
//                  the skipped ones closed (cancelled: nothing more is spent)
import type { SupabaseClient } from "@supabase/supabase-js";
import { isOwnStorageUrl } from "@/lib/media";
import { REEL_MAX_SECONDS } from "./definition";
import { REEL_RESOLUTIONS, reelPricesOf, type ReelPrices, type ReelResolution } from "./estimate";
import { OUTFIT_MAX, outfitPrompt } from "./outfit";
import {
  cardOf, readyForVideo, reelsParams, skipped, videoPrice,
  type CheckVerdict, type OutfitTry, type ReelBatch, type ReelCard, type ReelSetup, type ReelsAnswer, type RunLite, type SetupOrigin, type StepLite,
} from "./pageModel";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** the preset slug a character's reel pictures are kept under (workflow_presets, one per character) */
export const SETUP_SLUG = "reels:setup";
/** the page shows this many batches, newest first */
export const BATCHES_SHOWN = 8;
/** the steps the cards read */
const CARD_STEPS = ["keyframe", "depth", "picked", "cutout", "video", "sceneCheck", "swapPrompt", "trim", "scene", "describe", "clip", "motion", "swaps", "judge", "videoPrompt", "export", "descCheck", "motionCheck"];
/** the look's words a setup may carry (src/lib/reels/prompts.ts ReelLook) */
const LOOK_KEYS = ["describe", "hair", "hairVideo", "figure", "tattoos", "age"] as const;

export class ReelsError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

// ── setups ──────────────────────────────────────────────────────────────────────────────────────────────────────
/** a setup as sent or stored → checked (our storage only, 1–4 body pictures, the look's words ≤ 400 each), else null */
export function readSetup(v: unknown): ReelSetup | null {
  if (!isObj(v)) return null;
  const face = str(v.face).trim();
  const expressions = str(v.expressions).trim();
  const bodyRefs = Array.isArray(v.bodyRefs) ? v.bodyRefs.map((x) => str(x).trim()).filter(Boolean) : [];
  if (!isOwnStorageUrl(face) || !isOwnStorageUrl(expressions)) return null;
  if (!bodyRefs.length || bodyRefs.length > 4 || !bodyRefs.every((u) => isOwnStorageUrl(u))) return null;
  let look: Record<string, string> | null = null;
  if (isObj(v.look)) {
    const l: Record<string, string> = {};
    for (const k of LOOK_KEYS) {
      const w = str(v.look[k]).trim();
      if (w) l[k] = w.slice(0, 400);
    }
    look = Object.keys(l).length ? l : null;
  }
  return { face, expressions, bodyRefs, ...(look ? { look } : {}) };
}

async function readSetups(admin: SupabaseClient, userId: string): Promise<Map<string, ReelSetup & { origin: SetupOrigin; presetId?: string }>> {
  const out = new Map<string, ReelSetup & { origin: SetupOrigin; presetId?: string }>();
  const { data, error } = await admin.from("workflow_presets").select("id, character_id, values, updated_at")
    .eq("user_id", userId).eq("workflow_slug", SETUP_SLUG).order("updated_at", { ascending: false });
  if (error) throw new Error(`reels setups read: ${error.message}`);
  for (const r of (data ?? []) as Obj[]) {
    const cid = str(r.character_id);
    const s = readSetup(r.values);
    if (cid && s && !out.has(cid)) out.set(cid, { ...s, origin: "saved", presetId: str(r.id) });
  }
  return out;
}

/** a character's four reel pictures, kept as her one "reels:setup" preset (an update when she has one) */
export async function saveSetup(admin: SupabaseClient, userId: string, characterId: string, v: unknown): Promise<ReelSetup> {
  if (!UUID.test(characterId)) throw new ReelsError(400, "Pick a character.");
  const setup = readSetup(v);
  if (!setup) throw new ReelsError(400, "Her face, her expressions and one to four body pictures are needed, each a picture on our storage.");
  const { data: ch } = await admin.from("characters").select("id").eq("id", characterId).eq("user_id", userId).maybeSingle();
  if (!ch) throw new ReelsError(404, "No character with that id.");
  const now = new Date().toISOString();
  const { data: had } = await admin.from("workflow_presets").select("id").eq("user_id", userId).eq("workflow_slug", SETUP_SLUG).eq("character_id", characterId).limit(1);
  const id = (had ?? [])[0]?.id as string | undefined;
  const { error } = id
    ? await admin.from("workflow_presets").update({ values: setup, updated_at: now }).eq("id", id)
    : await admin.from("workflow_presets").insert({ user_id: userId, workflow_slug: SETUP_SLUG, character_id: characterId, name: "Reel pictures", values: setup });
  if (error) throw new Error(`reels setup save: ${error.message}`);
  return setup;
}

/** a character's setup: saved, else the pictures her last reel batch ran with (Aria's launcher batches) */
export async function setupOf(admin: SupabaseClient, userId: string, characterId: string): Promise<ReelSetup | null> {
  const saved = (await readSetups(admin, userId)).get(characterId);
  if (saved) return saved;
  const { data } = await admin.from("workflow_runs").select("inputs").eq("user_id", userId).eq("workflow_slug", "reel").is("parent_run_id", null)
    .eq("params->>characterId", characterId).order("created_at", { ascending: false }).limit(1);
  const inputs = (data ?? [])[0]?.inputs;
  return readSetup(inputs);
}

// ── the page's answer ───────────────────────────────────────────────────────────────────────────────────────────
const inChunks = async <T>(ids: string[], size: number, read: (chunk: string[]) => Promise<T[]>): Promise<T[]> => {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += size) out.push(...(await read(ids.slice(i, i + size))));
  return out;
};

/** the prices the page shows (the reel workflow's estimate at 480p and 720p) */
export async function reelPrices(): Promise<ReelPrices> {
  const [{ reelWorkflow }, { estimateRun }, { registry }] = await Promise.all([
    import("./workflow"), import("@/lib/workflows/estimate"), import("@/lib/workflows/nodes"),
  ]);
  const def = reelWorkflow().definition;
  const u = "https://storage.ascensuslab.com/reels/estimate.png";
  const est = (resolution: ReelResolution) =>
    estimateRun(def, { clip: "https://storage.ascensuslab.com/reels/estimate.mp4", face: u, expressions: u, bodyRefs: [u, u], resolution, takes: 1 }, [], registry);
  return reelPricesOf(def.steps.map((s) => s.key), { "480p": est("480p"), "720p": est("720p") }, REEL_MAX_SECONDS);
}

export async function readReels(admin: SupabaseClient, userId: string): Promise<ReelsAnswer> {
  const [setups, prices] = await Promise.all([readSetups(admin, userId), reelPrices()]);
  // the batches: the reel workflow's batch runs (the page's and the launcher's), newest first
  const { data: bRows, error: bErr } = await admin.from("workflow_runs")
    .select("id, status, created_at, params, inputs")
    .eq("user_id", userId).eq("workflow_slug", "reel").is("parent_run_id", null).not("items", "is", null)
    .order("created_at", { ascending: false }).limit(BATCHES_SHOWN);
  if (bErr) throw new Error(`reels batches read: ${bErr.message}`);
  const batches = (bRows ?? []) as Obj[];
  // a character with no saved setup takes her last batch's pictures
  for (const b of batches) {
    const cid = str(isObj(b.params) ? b.params.characterId : "");
    const s = cid && !setups.has(cid) ? readSetup(b.inputs) : null;
    if (cid && s) setups.set(cid, { ...s, origin: "last-run" });
  }
  const bIds = batches.map((b) => str(b.id));
  const kids = await inChunks(bIds, 4, async (chunk) => {
    const { data, error } = await admin.from("workflow_runs")
      .select("id, parent_run_id, item_index, status, error, params, resolution:inputs->>resolution, cost")
      .in("parent_run_id", chunk).order("item_index", { ascending: true }).limit(1000);
    if (error) throw new Error(`reels children read: ${error.message}`);
    return (data ?? []) as Obj[];
  });
  const kidIds = kids.map((k) => str(k.id));
  // the outfit changes of those reels (their own runs, params.reelOf = the reel's run)
  const outfitRows = await inChunks(kidIds, 100, async (chunk) => {
    const { data, error } = await admin.from("workflow_runs")
      .select("id, status, error, params, outputs, created_at, picture:inputs->>outfitPicture")
      .eq("user_id", userId).eq("workflow_slug", "reel-outfit").in("params->>reelOf", chunk).order("created_at", { ascending: true });
    if (error) throw new Error(`reels outfits read: ${error.message}`);
    return (data ?? []) as Obj[];
  });
  const outfitIds = outfitRows.map((o) => str(o.id));
  const steps = await inChunks([...kidIds, ...outfitIds], 60, async (chunk) => {
    const { data, error } = await admin.from("workflow_steps").select("run_id, key, status, outputs, error")
      .in("run_id", chunk).is("map_index", null).in("key", [...CARD_STEPS, "swap"]).limit(2000);
    if (error) throw new Error(`reels steps read: ${error.message}`);
    return (data ?? []) as Obj[];
  });
  const stepsOf = new Map<string, StepLite[]>();
  for (const s of steps) {
    const rid = str(s.run_id);
    const list = stepsOf.get(rid) ?? [];
    list.push({ key: str(s.key), status: str(s.status), outputs: isObj(s.outputs) ? s.outputs : null, error: s.error ? str(s.error) : null });
    stepsOf.set(rid, list);
  }
  const outfitsOf = new Map<string, OutfitTry[]>();
  for (const o of outfitRows) {
    const p = isObj(o.params) ? o.params : {};
    const of = str(p.reelOf);
    const so = new Map((stepsOf.get(str(o.id)) ?? []).map((s) => [s.key, s]));
    const url = (k: string) => {
      const s = so.get(k);
      return s && s.status === "done" && isObj(s.outputs) ? str(s.outputs.url) || null : null;
    };
    const list = outfitsOf.get(of) ?? [];
    list.push({
      id: str(o.id), outfit: str(p.outfit), picture: str(o.picture) || null, status: str(o.status),
      swap: url("swap"), cutout: url("cutout"), error: o.error ? str(o.error).replace(/^Step "[^"]+":\s*/, "") : null, at: str(o.created_at),
    });
    outfitsOf.set(of, list);
  }
  const cardsOf = new Map<string, ReelCard[]>();
  for (const k of kids) {
    const p = isObj(k.params) ? k.params : {};
    const cost = isObj(k.cost) ? k.cost : {};
    const run: RunLite = {
      id: str(k.id), parentId: str(k.parent_run_id), status: str(k.status), error: k.error ? str(k.error) : null,
      label: str(p.label) || null, resolution: k.resolution, reels: p.reels, spent: num(cost.paidUsd) + num(cost.llmUsd),
    };
    const list = cardsOf.get(run.parentId) ?? [];
    list.push(cardOf(run, stepsOf.get(run.id) ?? [], outfitsOf.get(run.id) ?? []));
    cardsOf.set(run.parentId, list);
  }
  const out: ReelBatch[] = batches.map((b) => ({
    id: str(b.id), createdAt: str(b.created_at), status: str(b.status),
    characterId: str(isObj(b.params) ? b.params.characterId : "") || null,
    cards: cardsOf.get(str(b.id)) ?? [],
  }));
  const setupsOut: ReelsAnswer["setups"] = {};
  for (const [cid, s] of setups) {
    setupsOut[cid] = { face: s.face, expressions: s.expressions, bodyRefs: s.bodyRefs, ...(s.look ? { look: s.look } : {}), origin: s.origin };
  }
  return { setups: setupsOut, batches: out, prices };
}

// ── start ───────────────────────────────────────────────────────────────────────────────────────────────────────
/** a reel's label on its card: its post id and account ("DUGb_lpjdil · @hyerks") */
export function reelLabelOf(reelId: string, handle: string): string {
  const code = reelId.split(":").pop() || reelId;
  const h = handle.replace(/^@/, "");
  return h ? `${code} · @${h}` : code;
}

/** the batch's run body: the setup shared, one item per reel, paused after the cut-out, 8 at a time */
export function reelsBody(characterId: string, setup: ReelSetup, clips: { url: string; label: string }[]) {
  return {
    body: {
      inputs: {
        face: setup.face, expressions: setup.expressions, bodyRefs: setup.bodyRefs, characterId,
        resolution: "480p", takes: 1, ...(setup.look ? { look: setup.look } : {}),
      },
      items: clips.map((c) => ({ clip: c.url })),
      concurrency: 8,
      stopAfter: "cutout",
      characterId,
      note: `Reels · ${clips.length} · until the cut-out`,
    },
    itemMeta: clips.map((c) => ({ label: c.label, keys: ["clip"] })),
  };
}

// ── the check ───────────────────────────────────────────────────────────────────────────────────────────────────
type ReelRun = { id: string; user_id: string; status: string; parent_run_id: string | null; params: Obj; inputs: Obj; workflow_slug: string | null };

async function reelRunOf(admin: SupabaseClient, userId: string, runId: string): Promise<ReelRun> {
  if (!UUID.test(runId)) throw new ReelsError(404, "No reel with that id.");
  const { data } = await admin.from("workflow_runs").select("id, user_id, status, parent_run_id, params, inputs, workflow_slug").eq("id", runId).maybeSingle();
  const r = data as ReelRun | null;
  if (!r || r.user_id !== userId || r.workflow_slug !== "reel" || !r.parent_run_id) throw new ReelsError(404, "No reel with that id.");
  return { ...r, params: isObj(r.params) ? r.params : {}, inputs: isObj(r.inputs) ? r.inputs : {} };
}

/** OK / Skip / undo (null), and the swap the video uses: `use` = an outfit run of this reel that is done, null = her
 *  first; absent = unchanged */
export async function setCheck(admin: SupabaseClient, userId: string, runId: string, verdict: CheckVerdict | null, use?: string | null, by?: string | null): Promise<void> {
  const r = await reelRunOf(admin, userId, runId);
  if (r.status !== "paused") throw new ReelsError(409, r.status === "running" || r.status === "queued" ? "This reel is still being made." : "This reel is past the check.");
  const prev = isObj(r.params.reels) ? r.params.reels : {};
  let useId = reelsParams(prev).use;
  if (use !== undefined) {
    if (use === null) useId = null;
    else {
      const { data } = await admin.from("workflow_runs").select("id, status, params").eq("id", use).eq("user_id", userId).eq("workflow_slug", "reel-outfit").maybeSingle();
      const o = data as { id: string; status: string; params: Obj } | null;
      if (!o || str(o.params?.reelOf) !== runId) throw new ReelsError(404, "No outfit change of this reel with that id.");
      if (o.status !== "done") throw new ReelsError(409, "That outfit is not finished yet.");
      useId = o.id;
    }
  }
  const reels = { ...prev, check: verdict, use: useId, at: new Date().toISOString(), ...(by ? { by } : {}) };
  const { error } = await admin.from("workflow_runs").update({ params: { ...r.params, reels } }).eq("id", r.id).eq("status", "paused");
  if (error) throw new Error(`reels check write: ${error.message}`);
}

// ── an outfit change ────────────────────────────────────────────────────────────────────────────────────────────
/** the outfit change's run body for one reel at its check: the reel's depth map, face, body pictures and swap prompt */
export async function outfitBody(admin: SupabaseClient, userId: string, runId: string, outfit: string, picture: string | null) {
  const r = await reelRunOf(admin, userId, runId);
  if (r.status !== "paused") throw new ReelsError(409, "Her outfit can change only at the check, before the video.");
  const words = outfit.trim().replace(/\s+/g, " ");
  if (!words && !picture) throw new ReelsError(400, "Say what she wears, or pick a picture of the outfit.");
  if (words.length > OUTFIT_MAX) throw new ReelsError(400, `The outfit is at most ${OUTFIT_MAX} characters.`);
  if (picture && !isOwnStorageUrl(picture)) throw new ReelsError(400, "The outfit picture must be one of ours (Library or an upload).");
  const { data } = await admin.from("workflow_steps").select("key, status, outputs").eq("run_id", runId).is("map_index", null).in("key", ["depth", "swapPrompt"]);
  const by = new Map(((data ?? []) as Obj[]).map((s) => [str(s.key), s]));
  const depth = isObj(by.get("depth")?.outputs) ? str((by.get("depth")!.outputs as Obj).url) : "";
  const prompt = isObj(by.get("swapPrompt")?.outputs) ? str((by.get("swapPrompt")!.outputs as Obj).prompt) : "";
  if (!depth || !prompt) throw new ReelsError(409, "This reel has no depth map or swap prompt to start from.");
  const bodyRefs = Array.isArray(r.inputs.bodyRefs) ? r.inputs.bodyRefs.map(str).filter(Boolean) : [];
  const characterId = str(r.params.characterId) || str(r.inputs.characterId) || null;
  return {
    body: {
      inputs: { prompt: outfitPrompt(prompt, words, !!picture), depth, face: str(r.inputs.face), bodyRefs, ...(picture ? { outfitPicture: picture } : {}) },
      ...(characterId ? { characterId } : {}),
      note: `Outfit · ${str(r.params.label) || runId.slice(0, 8)}`,
    },
    params: { reelOf: runId, outfit: words },
  };
}

// ── the videos ──────────────────────────────────────────────────────────────────────────────────────────────────
/** put a kept outfit's swap and cut-out on the reel's run (its `picked` and `cutout` steps; the reel's own stay as
 *  `first`), so the video (and the 1×4 export) take them when the run goes on */
async function applyOutfit(admin: SupabaseClient, userId: string, runId: string, outfitId: string | null): Promise<void> {
  const { data } = await admin.from("workflow_steps").select("id, key, outputs").eq("run_id", runId).is("map_index", null).in("key", ["picked", "cutout"]);
  const rows = ((data ?? []) as Obj[]).map((s) => ({ id: str(s.id), key: str(s.key), outputs: isObj(s.outputs) ? s.outputs : {} }));
  let swap: string | null = null;
  let cutout: string | null = null;
  if (outfitId) {
    const { data: o } = await admin.from("workflow_steps").select("key, status, outputs").eq("run_id", outfitId).eq("user_id", userId).is("map_index", null).in("key", ["swap", "cutout"]);
    const ob = new Map(((o ?? []) as Obj[]).map((s) => [str(s.key), isObj(s.outputs) ? str(s.outputs.url) : ""]));
    swap = ob.get("swap") || null;
    cutout = ob.get("cutout") || null;
    if (!swap || !cutout) throw new ReelsError(409, "The outfit kept has no swap or cut-out.");
  }
  for (const s of rows) {
    const first = str(s.outputs.first) || str(s.outputs.url);
    const url = outfitId ? (s.key === "picked" ? swap : cutout) : first;
    if (!url || url === str(s.outputs.url)) continue;
    const outputs = { ...s.outputs, url, first, outfitRun: outfitId };
    const { error } = await admin.from("workflow_steps").update({ outputs, updated_at: new Date().toISOString() }).eq("id", s.id);
    if (error) throw new Error(`reels outfit write: ${error.message}`);
  }
}

export type VideoPlan = { runs: ReelCard[]; skip: ReelCard[]; usd: number; resolution: ReelResolution };

/** what "Make videos" will do for these cards (the OK'd ones of the batch, or the ids given) */
export function videoPlan(cards: readonly ReelCard[], resolution: ReelResolution, prices: ReelPrices, ids?: readonly string[] | null): VideoPlan {
  const pick = (cs: ReelCard[]) => (ids && ids.length ? cs.filter((c) => ids.includes(c.id)) : cs);
  const runs = pick(readyForVideo(cards));
  return { runs, skip: pick(skipped(cards)), usd: videoPrice(runs, resolution, prices, REEL_MAX_SECONDS), resolution };
}

export function readResolution(v: unknown): ReelResolution | null {
  return REEL_RESOLUTIONS.includes(v as ReelResolution) ? (v as ReelResolution) : null;
}

/** continue the OK'd reels to their video (the outfit kept put in, the resolution set) and close the skipped ones */
export async function makeVideos(admin: SupabaseClient, userId: string, plan: VideoPlan): Promise<{ started: number; closed: number; failed: string[] }> {
  const [{ continueRun, cancelRun }] = await Promise.all([import("@/lib/workflows/cancel")]);
  let started = 0;
  let closed = 0;
  const failed: string[] = [];
  for (const c of plan.runs) {
    try {
      const r = await reelRunOf(admin, userId, c.id);
      if (r.status !== "paused") throw new ReelsError(409, "not at the check");
      await applyOutfit(admin, userId, c.id, c.use);
      const { error } = await admin.from("workflow_runs").update({ inputs: { ...r.inputs, resolution: plan.resolution } }).eq("id", c.id).eq("status", "paused");
      if (error) throw new Error(error.message);
      const res = await continueRun(admin, userId, c.id);
      if (!res.ok) throw new ReelsError(res.status, res.error);
      started++;
    } catch (e) {
      failed.push(`${c.label}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  for (const c of plan.skip) {
    const res = await cancelRun(admin, userId, c.id);
    if (res.ok) closed++;
  }
  return { started, closed, failed };
}
