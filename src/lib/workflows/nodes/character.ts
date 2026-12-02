// Workflows node `character` (docs/WORKFLOWS.md §4 NN, 2026-10-07) — instant, free, reads only: 1–3 of the user's
// characters (+ the clip, the background, the labelled references, the texts) → the Wan job, through the SAME builder
// the MCP's generate_video / write_video_prompt use (buildWanJob, src/lib/mcp/wanJobBuild.ts — characterToWan on the
// character's ★ default face / body / expression sheet or the per-role picks, the outfit (absent = the character's
// default, null = none), the wardrobe background, readWanProps' references, the character's saved notes / extra when
// blank, readWanJob + checkJob). One build per person (buildWanJob takes one); the people are joined in order, the
// clip / background / references / texts are the first build's. Every problem the caller can fix comes back as one
// 400 in buildWanJob's words; a database failure is a 500.
//   → job (the WanJob), characterId (Subject 1's — the row's character), characterIds (every person's, R15),
//     refs (the pictures in @ order: token, role, subject, url, label), settings (Subject 1's saved video settings:
//     resolution / ratio / describe — the Studio's applyCharacter defaults), refAssets (Subject 1's picture ids per
//     role, { face, body, expressions }: a picked id as given, a picked URL → that picture's id when it is one of the
//     user's, else the character's ★ default's — startSwapJob's params.swap.refAssets, so a raw Image run's row keeps
//     what Reuse restores; RB2). The pictures themselves: job.characters[0].face.url / .body.url / .expressions.url /
//     .outfit.url — what the Image and Carousel built-ins read. `need` (RB2): the roles Subject 1 must have a picture
//     for — the Image built-in needs all three (the swap's rule), so a missing one is refused HERE, before the prompt
//     writer is paid, in the swap's words ("Ana has no body picture yet — …").
// With several people the targets are the analysis's to fill: the joined job is checked as compose() will see it
// once they are (a stand-in target per person, as startWanJob does for a hand-edited prompt) — so the 10-picture
// cap and the rest are judged now, not at the paid step.
// The character's own pictures as typed media ports (slice AD, Daniel 2026-10-08 — the node's ports are what it holds):
// `image1` = Subject 1's face, `image2` = body, `image3` = expressions (own-storage URLs, type image; null when the
// character has none of that role), the same under the role names `face` / `body` / `expressions` — a definition wires
// either into a model's picture slot. Only the character's OWN pictures: the outfit and the background are not character
// outputs (they are image inputs of their own — wardrobe pictures — wired straight into the model; Daniel). Future: a
// `voice` / `audio1` port when characters get a voice — not built.
// Asset-backed values may come as an id OR one of the user's own storage URLs (a preset resolved at run time): a
// person's refAssets (buildWanJob reads both), an outfitId / backgroundId (a URL → the wardrobe item with that URL,
// else — still one of the user's files — that picture as it is). assetIdByUrl / wardrobeIdByUrl: the same reads,
// exported.
// `references` (E1, 2026-10-12): Subject 1's pictures as a job records them — face / body / expressions { assetId, url },
// the outfit { id, name, url } (an outfit given as a picture: id null), the labelled props { url, label } — the runner
// puts the ones a paid step sends on its row (params.references; get_job / get_run show them).
// References per use (E2, 2026-10-12): the node picks each role's picture FOR the paid step it feeds — the run's
// definition snapshot (workflow_runs.definition) is read, the steps reachable from this one through `$steps.<key>`
// references are followed, and the FIRST paid step among them in definition order is the consumer: a `model` step →
// its model id (a literal) and the catalog's kind for it; a `gpu` step → its worker id and the kind of the worker's
// outputs. Then pickAsset (src/lib/characters.ts): the picture tagged with that model, else with the kind, else the ★
// default. No paid step downstream, no run row, a model given by reference → no consumer → the ★ defaults (today's
// rule). The references say which picture won and why ({ assetId, url, for_use, rule }). consumerOf / knownForUse are
// exported for the MCP (character_asset_update checks a model tag against the catalog with knownForUse).
// EX1 (2026-10-25 — opus5-changes/2026-10-25-extras/BRIEFS.md "EX1"): a slot is a POSITION — refAssets { face, body,
// expressions } may name ANY picture of hers (an id, or one of the user's URLs) in any slot: her full-sheet extra may be
// the face. `kinds` says what each slot's picture is when it is one of hers (its kind, an extra's label) — the writers'
// sheets read it ("kind ≠ slot"). Her extras: a person's `extras` (ids of her extra pictures, in order) → `extras`
// [{ url, label, assetId }] (Subject 1's), appended by the built-ins before the run's own extras; references.extras and
// refAssets.extras record them. AR1's solo / full keys and outputs are gone (an old run's refAssets naming them is read
// without them — logged once).
// EX2 (2026-10-25 — opus5-changes/2026-10-25-extras/BRIEFS.md "EX2"): `extrasAsProps` (the Wan built-in sets it) puts
// Subject 1's extras into the JOB as its first labelled references — before the step's own `props`, within Wan's
// MAX_PROPS 6 — so an extra IS a prop to Wan (the PROP line carries its label; compose's numbering untouched). Off (the
// Image and Seedance built-ins): the job as before; the extras ride only in `extras` / `references.extras`.

import type { SupabaseClient } from "@supabase/supabase-js";
import { EXTRA_ROLE, assetById, assetByUrl, extraLabelOf, pickAsset, type AssetConsumer, type PickRule } from "@/lib/characters";
import { charactersDbError, getCharacterForUser, readUuid } from "@/lib/charactersServer";
import { buildWanJob, isUserFile, type WanJobInput } from "@/lib/mcp/wanJobBuild";
import { ownerSetOf } from "@/lib/storageOwners";
import { MAX_PEOPLE, PROP_LABEL_ERROR, checkJob, propLabelOk, uploads } from "@/lib/wan/compose";
import { CLIP_MISSING, readWanJob } from "@/lib/wan/request";
import { WanJobError, hasPic, picUrl, type WanJob } from "@/lib/wan/types";
import { getCatalogEntry, listCatalog } from "@/lib/models/catalog";
import { DEFAULT_RUNPOD_WORKER, RUNPOD_WORKERS, getRunpodWorker } from "@/lib/workflows/runpodWorkers";
import { isLiteralWrapper, type JobReferences, type NodeDef, type NodeInput, type NodeStartResult } from "@/lib/workflows/types";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const F = (name: string, kind: NodeInput["kind"], label: string, description: string, more: Partial<NodeInput> = {}): NodeInput =>
  ({ name, label, description, kind, required: false, ...more });

/** one person of the step: a character of the user's, its outfit (absent = its default, null = none), its picks (a
 *  slot absent = the picker's picture; a body / expressions given as null = none in that slot — ST4) */
export type CharacterPick = {
  characterId: string;
  outfitId?: string | null;
  /** EX1: the picture per SLOT — any picture of hers (an id, or one of the user's URLs), whatever its kind */
  refAssets?: { face?: string; body?: string | null; expressions?: string | null };
  /** EX1: her extras to send (ids of her extra pictures — or their URLs), in order; Subject 1's go out as `extras` */
  extras?: string[];
};
/** EX1: at most this many of her extras on one person (each model's own cap is checked where they are sent) */
export const PERSON_EXTRAS_MAX = 10;
/** EX1: AR1's sheet keys — an old run's refAssets naming them is read without them (said once in the log) */
const GONE_SHEET_KEYS = ["solo", "full"] as const;
let goneSheetsSaid = false;

/** the step's `characters` → the picks, or the refusal (pure) */
export function readPicks(v: unknown, fallbackId?: string | null): { ok: true; picks: CharacterPick[] } | { ok: false; error: string } {
  const list = v === undefined || v === null ? (fallbackId ? [{ characterId: fallbackId }] : []) : v;
  if (!Array.isArray(list) || !list.length) return { ok: false, error: "Pick a character (the step's `characters`)." };
  if (list.length > MAX_PEOPLE) return { ok: false, error: `Wan replaces at most ${MAX_PEOPLE} people per video.` };
  const picks: CharacterPick[] = [];
  for (const [i, raw] of list.entries()) {
    const item = typeof raw === "string" ? { characterId: raw } : raw;
    if (!isObj(item) || typeof item.characterId !== "string" || !item.characterId.trim()) {
      return { ok: false, error: `characters[${i}] must be { characterId, outfitId?, refAssets? }.` };
    }
    const pick: CharacterPick = { characterId: item.characterId.trim() };
    if (item.outfitId !== undefined) {
      if (item.outfitId !== null && typeof item.outfitId !== "string") return { ok: false, error: `characters[${i}].outfitId must be an id or null.` };
      pick.outfitId = item.outfitId === "" ? null : (item.outfitId as string | null);
    }
    if (item.refAssets !== undefined && item.refAssets !== null) {
      if (!isObj(item.refAssets)) return { ok: false, error: `characters[${i}].refAssets must be { face?, body?, expressions? }.` };
      const r: CharacterPick["refAssets"] = {};
      for (const role of ["face", "body", "expressions"] as const) {
        const x = item.refAssets[role];
        if (typeof x === "string" && x.trim()) r[role] = x.trim();
        // ST4 (2026-10-17, the Studio's "No picture"): null = no picture in that slot (body / expressions; the face is
        // required — a null face is ignored, her face goes as without a pick)
        else if (x === null && role !== "face") r[role] = null;
      }
      const given = item.refAssets as Obj;
      if (!goneSheetsSaid && GONE_SHEET_KEYS.some((k) => given[k] !== undefined && given[k] !== null)) {
        goneSheetsSaid = true;
        console.warn("[character] refAssets.solo / .full are read as absent since EX1 (2026-10-25): the sheets are her extras now.");
      }
      pick.refAssets = r;
    }
    if (item.extras !== undefined && item.extras !== null) {
      // CB4: an empty entry (an optional input left empty — the Carousel's `bust`) is no extra
      const given = Array.isArray(item.extras) ? item.extras.filter((x) => x !== null && x !== "") : null;
      if (!given || !given.every((x) => typeof x === "string" && x.trim())) {
        return { ok: false, error: `characters[${i}].extras must be a list of her extra pictures' ids.` };
      }
      const ids = [...new Set((given as string[]).map((x) => x.trim()))];
      if (ids.length > PERSON_EXTRAS_MAX) return { ok: false, error: `characters[${i}].extras: at most ${PERSON_EXTRAS_MAX} of her extras.` };
      if (ids.length) pick.extras = ids;
    }
    picks.push(pick);
  }
  return { ok: true, picks };
}

// ── an asset-backed value given as one of the user's URLs → its id ─────────────────────────────────────────────────
const isUrl = (v: unknown): v is string => typeof v === "string" && /^https?:\/\//i.test(v.trim());
async function firstId(q: PromiseLike<{ data: unknown; error: unknown }>): Promise<string | null> {
  const { data, error } = await q;
  if (error || !Array.isArray(data)) return null;
  const row = data[0] as { id?: unknown } | undefined;
  return row && typeof row.id === "string" ? row.id : null;
}
/** One of the user's character pictures by its URL (of `role` — null = any kind, EX1 —, of `characterId` when given) →
 *  its id; null = none. */
export async function assetIdByUrl(admin: SupabaseClient, userId: string, url: string, role: string | null, characterId?: string | null): Promise<string | null> {
  let q = admin.from("character_assets").select("id").eq("user_id", userId).eq("url", url.trim());
  if (role) q = q.eq("role", role);
  if (characterId) q = q.eq("character_id", characterId);
  return firstId(q.limit(1));
}
/** One of the user's wardrobe items by its URL (of `kind`) → its id; null = none. */
export async function wardrobeIdByUrl(admin: SupabaseClient, userId: string, url: string, kind: "outfit" | "background" | "misc"): Promise<string | null> {
  return firstId(admin.from("wardrobe_items").select("id").eq("user_id", userId).eq("kind", kind).eq("url", url.trim()).limit(1));
}
/** an id stays; a URL → the user's wardrobe item with that URL (its id), else — one of the account's own files (OF1:
 *  `owners` = its owner-id set) — the picture as it is (`{ url }`); anything else is handed on as it is (the builder
 *  answers it in its words) */
async function wardrobeValue(
  admin: SupabaseClient,
  userId: string,
  v: string,
  kind: "outfit" | "background",
  owners: readonly string[],
): Promise<{ id: string } | { url: string }> {
  if (!isUrl(v)) return { id: v };
  const id = await wardrobeIdByUrl(admin, userId, v, kind);
  if (id) return { id };
  return isUserFile(v.trim(), owners) ? { url: v.trim() } : { id: v };
}

// ── E2: the consumer of the pictures ──────────────────────────────────────────────────────────────────────────────
type Kind = NonNullable<AssetConsumer["kind"]>;
const kindOfOutputs = (types: readonly string[]): Kind | null =>
  types.includes("video") ? "video" : types.some((t) => t === "image" || t === "images") ? "image" : types.includes("audio") ? "audio" : null;

/** A model id (a catalog id, else a GPU worker id) → the consumer: the id and its kind (the catalog's output type, a
 *  worker's outputs); unknown → the id alone (only an exact tag can match it). */
export function consumerOf(modelId: string): AssetConsumer {
  const id = modelId.trim();
  if (!id) return {};
  const entry = getCatalogEntry(id);
  if (entry) return { model: id, kind: entry.kind === "video" || entry.kind === "image" || entry.kind === "audio" ? entry.kind : null };
  const worker = getRunpodWorker(id);
  if (worker) return { model: worker.id, kind: kindOfOutputs(worker.outputs.map((o) => String(o.type))) };
  return { model: id, kind: null };
}

/** A for_use model tag names something real: a catalog id or a family prefix of one on a "/" boundary (case-
 *  insensitive), or a GPU worker id. */
export function knownForUse(tag: string): boolean {
  const t = tag.trim().toLowerCase();
  if (!t) return false;
  if (Object.keys(RUNPOD_WORKERS).some((w) => w.toLowerCase() === t)) return true;
  return listCatalog({ all: true }).some((e) => {
    const id = e.id.toLowerCase();
    return id === t || id.startsWith(`${t}/`);
  });
}

const STEP_REF = /\$steps\.([A-Za-z0-9_-]+)/g;
/** every step key a value refers to (`$steps.<key>…` in any string, at any depth) */
function refsIn(v: unknown, out: Set<string>, depth = 0): void {
  if (typeof v === "string") for (const m of v.matchAll(STEP_REF)) out.add(m[1]);
  else if (depth < 8 && v && typeof v === "object") for (const x of Array.isArray(v) ? v : Object.values(v)) refsIn(x, out, depth + 1);
}

/** The first paid step downstream of `fromKey` in a definition → its consumer (pure; {} = none). A step's model given
 *  by reference (`$steps…`) is not known before the run — that step names no consumer and the next one is looked at. */
export function consumerInDefinition(def: unknown, fromKey: string): AssetConsumer {
  const steps = isObj(def) && Array.isArray(def.steps) ? (def.steps as unknown[]).filter(isObj) : [];
  const deps = new Map<string, Set<string>>();
  for (const st of steps) {
    if (typeof st.key !== "string") continue;
    const refs = new Set<string>();
    refsIn({ with: st.with, when: st.when, map: st.map, each: st.each }, refs);
    deps.set(st.key, refs);
  }
  // the steps that reach back to fromKey (to a fixpoint: a definition's order need not be topological)
  const reach = new Set<string>([fromKey]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const [key, refs] of deps) {
      if (reach.has(key)) continue;
      if ([...refs].some((r) => reach.has(r))) {
        reach.add(key);
        grew = true;
      }
    }
  }
  const lit = (v: unknown): unknown => (isLiteralWrapper(v) ? v.$literal : v);
  for (const st of steps) {
    if (typeof st.key !== "string" || st.key === fromKey || !reach.has(st.key)) continue;
    const w = isObj(st.with) ? st.with : {};
    if (st.kind === "model") {
      const m = lit(w.model);
      if (typeof m === "string" && m.trim() && !m.startsWith("$")) return consumerOf(m);
    } else if (st.kind === "gpu") {
      const wk = lit(w.worker);
      const id = wk === undefined || wk === null ? DEFAULT_RUNPOD_WORKER : wk;
      if (typeof id === "string" && !id.startsWith("$")) return consumerOf(id);
    }
  }
  return {};
}

/** The consumer of this step's pictures: the run's definition snapshot (one read; no row = none). */
async function consumerForStep(admin: SupabaseClient, userId: string, runId: string, stepKey: string): Promise<AssetConsumer> {
  if (!runId || !stepKey) return {};
  const { data, error } = await admin.from("workflow_runs").select("definition").eq("id", runId).eq("user_id", userId).maybeSingle();
  if (error) throw new Error(error.message);
  return isObj(data) ? consumerInDefinition(data.definition, stepKey) : {};
}

const PICTURE_ROLES = ["face", "body", "expressions"] as const;
/** Subject 1's picture ids per slot (startSwapJob's params.swap.refAssets): a picked id as given; a picked URL → the
 *  user's picture of hers with that URL (EX1: any kind — the slot is a position), none found → left out; no pick → the
 *  picker's for the consumer (E2; no consumer = the character's ★ default). */
async function pictureIds(admin: SupabaseClient, userId: string, characterId: string, pick: CharacterPick, use: AssetConsumer): Promise<Record<string, string>> {
  const character = characterId ? await getCharacterForUser(admin, userId, characterId) : null;
  const out: Record<string, string> = {};
  for (const role of PICTURE_ROLES) {
    const v = pick.refAssets?.[role];
    if (v === null) continue; // ST4: no picture of that role
    if (v) {
      const id = isUrl(v) ? await assetIdByUrl(admin, userId, v, null, characterId || null) : v;
      if (id) out[role] = id;
      continue;
    }
    const a = character ? (pickAsset(character, role, use)?.asset ?? null) : null;
    if (a) out[role] = a.id;
  }
  return out;
}

/** Subject 1's saved video settings (the character row's `settings`: resolution, ratio, describe). */
async function savedSettings(admin: SupabaseClient, userId: string, characterId: string): Promise<Obj> {
  const cid = readUuid(characterId);
  if (!cid) return {};
  const { data, error } = await admin.from("characters").select("settings").eq("id", cid).eq("user_id", userId).maybeSingle();
  if (error) throw charactersDbError(error);
  const s = isObj(data) && isObj(data.settings) ? data.settings : {};
  const out: Obj = {};
  if (typeof s.resolution === "string") out.resolution = s.resolution;
  if (typeof s.ratio === "string") out.ratio = s.ratio;
  if (typeof s.describe === "boolean") out.describe = s.describe;
  return out;
}

export const characterNode: NodeDef = {
  kind: "character",
  title: "Characters",
  description: "Builds the video job from 1–3 of your characters: their pictures (or the versions you pick), outfits, the "
    + "background, labelled references and their saved notes — the same job the Studio and the agent build. Free; reads only.",
  paid: false,
  timeoutS: 30,
  maxTimeoutS: 120,
  retryable: true,
  inputs: [
    F("characters", "json", "People", "1–3 entries { characterId, outfitId? (an id or the picture's URL; absent = the character's default, null = none), refAssets? { face?, body?, expressions? } (the picture per slot: any of hers — an id or a URL; null = none in that slot), extras? [ids of her extra pictures] }; empty = the run's character.", {
      minItems: 1,
      maxItems: MAX_PEOPLE,
      widget: "character",
    }),
    F("clip", "upload", "Clip", "The clip whose person is replaced (one of your files).", { accept: "video", nullable: true, widget: "clip" }),
    F("backgroundId", "text", "Background", "A wardrobe background (its id, or the picture's URL); empty = the clip's background stays.", { nullable: true, widget: "background" }),
    F("props", "json", "References", "Labelled pictures [{ url, label }] Wan keeps as pictured (≤ 6).", { nullable: true, maxItems: 6, widget: "misc" }),
    F("notes", "textarea", "Notes", "What the analysis should make happen or keep; empty = the character's saved notes.", { nullable: true, maxLength: 10_000, widget: "notes" }),
    F("extra", "textarea", "Extra instruction", "Appended to the prompt as written; empty = the character's saved one.", { nullable: true, maxLength: 10_000, widget: "extra" }),
    F("describe", "boolean", "Describe the clip", "Add the clip's description to the prompt; empty = the character's saved setting.", { nullable: true, widget: "checkbox" }),
    F("extrasAsProps", "boolean", "Her extras as references", "Subject 1's extras go into the job as its first labelled references (props), before `props` — Wan reads each as a picture with its label (the Wan built-in). Off = they ride in the `extras` output only.", { nullable: true, advanced: true }),
    F("need", "json", "Pictures needed", "The roles Subject 1 must have a picture for (face · body · expressions); a missing one is refused before anything is spent. The Image built-in needs the face only (AR1).", { nullable: true, maxItems: 3, advanced: true }),
  ],
  outputs: [
    { key: "job", type: "job", description: "the video job (every file one of yours)" },
    { key: "characterId", type: "text", description: "Subject 1's character" },
    { key: "characterIds", type: "json", description: "every person's character, in order" },
    { key: "refs", type: "json", description: "the pictures in @ order: token, role, subject, url, label" },
    { key: "settings", type: "json", description: "Subject 1's saved video settings" },
    { key: "refAssets", type: "json", description: "Subject 1's picture ids per role { face, body, expressions } (picked, else the ★ default)" },
    // the character's own pictures as media ports (slice AD): image1–3 in role order + the role names; null = none
    // (a future `voice` / `audio1` port goes here when characters get a voice)
    { key: "image1", type: "image", description: "Subject 1's face picture (the version picked, else the ★ default)" },
    { key: "image2", type: "image", description: "Subject 1's body picture" },
    { key: "image3", type: "image", description: "Subject 1's expression sheet" },
    { key: "face", type: "image", description: "= image1: Subject 1's face picture" },
    { key: "body", type: "image", description: "= image2: Subject 1's body picture" },
    { key: "expressions", type: "image", description: "= image3: Subject 1's expression sheet" },
    { key: "references", type: "json", description: "Subject 1's pictures as a job records them: face / body / expressions {assetId, url, for_use, rule}, outfit {id, name, url}, props [{url, label}], her extras [{assetId, url, label}]" },
    // EX1: what each slot holds, and her extras
    { key: "kinds", type: "json", description: "what Subject 1's picture in each slot is when it is one of hers: { face?, body?, expressions? } → { kind: face · body · expressions · extra, label? }" },
    { key: "extras", type: "json", description: "Subject 1's extras picked in `extras`, in order: [{ url, label, assetId }] ([] = none)" },
  ],
  estimate: () => ({ usd: 0, estimated: false, text: "free", paidBy: "none" }),
  start: async (ctx, w): Promise<NodeStartResult> => {
    const picks = readPicks(w.characters, ctx.characterId ?? null);
    if (!picks.ok) return { ok: false, status: 400, error: picks.error };
    const clip = typeof w.clip === "string" ? w.clip.trim() : "";
    const text = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);
    try {
      // E2: the paid step these pictures feed decides which version of each role goes
      const use = await consumerForStep(ctx.admin, ctx.userId, ctx.runId, ctx.stepKey);
      // OF1: the run's account's owner-id set — every file check below (a picture moved into the team keeps its former
      // account's id in its key); the DB reads stay the account's
      const owners = ownerSetOf(ctx);
      const builds = [];
      const outfitUrls = new Map<number, string>(); // a person's outfit given as a picture of the user's, not an item
      let backgroundUrl: string | null = null;
      let backgroundId: string | null = null;
      if (typeof w.backgroundId === "string" && w.backgroundId) {
        const b = await wardrobeValue(ctx.admin, ctx.userId, w.backgroundId, "background", owners);
        if ("url" in b) backgroundUrl = b.url;
        else backgroundId = b.id;
      }
      // EX1: Subject 1's extras — each one of HER extra pictures (by id, or by its URL), in the order picked. EX2: read
      // before the builds — with `extrasAsProps` they are the job's first references (Subject 1's build takes them)
      const wantExtras = picks.picks[0]?.extras ?? [];
      const her = wantExtras.length || picks.picks[0]?.refAssets ? await getCharacterForUser(ctx.admin, ctx.userId, picks.picks[0].characterId) : null;
      const herExtras: { url: string; label: string; assetId: string }[] = [];
      for (const v of wantExtras) {
        const a = assetById(her, v) ?? (isUrl(v) ? assetByUrl(her, v.trim()) : null);
        // (no such character of the user's: her build below refuses it in its own words)
        if (!her) break;
        if (!a || a.role !== EXTRA_ROLE) return { ok: false, status: 400, error: `That extra isn't ${her.name || "the character"}'s (an id from her Extras pictures).` };
        if (!herExtras.some((x) => x.assetId === a.id)) herExtras.push({ url: a.url, label: extraLabelOf(a), assetId: a.id });
      }
      const asProps = w.extrasAsProps === true && herExtras.length > 0;
      if (asProps) {
        const bad = herExtras.find((x) => !propLabelOk(x.label));
        if (bad) return { ok: false, status: 400, error: `Her extra "${bad.label}" can't go to Wan as it is labelled: ${PROP_LABEL_ERROR} Rename it on her page.` };
      }
      const ownProps = Array.isArray(w.props) ? (w.props as WanJobInput["misc"]) : undefined;
      const misc = asProps ? [...herExtras.map((x) => ({ url: x.url, label: x.label })), ...(ownProps ?? [])] : ownProps;
      for (const [i, p] of picks.picks.entries()) {
        let outfit = p.outfitId;
        if (typeof outfit === "string" && outfit) {
          const o = await wardrobeValue(ctx.admin, ctx.userId, outfit, "outfit", owners);
          if ("url" in o) {
            outfitUrls.set(i, o.url);
            outfit = null; // built without one, the picture set on the person below
          } else outfit = o.id;
        }
        const input: WanJobInput = {
          clip_url: clip,
          character_id: p.characterId,
          ...(outfit !== undefined ? { outfit_id: outfit } : {}),
          ...(p.refAssets ? { ref_assets: p.refAssets } : {}),
          use,
          // the job's own parts ride on Subject 1's build
          ...(i === 0 && backgroundId ? { background_id: backgroundId } : {}),
          ...(i === 0 && misc ? { misc } : {}),
          ...(i === 0 && text(w.notes) !== undefined ? { notes: text(w.notes) } : {}),
          ...(i === 0 && text(w.extra) !== undefined ? { extra: text(w.extra) } : {}),
        };
        builds.push(await buildWanJob(ctx.admin, ctx.userId, input, owners));
      }
      // a step without a clip builds the people alone (the clip may come in later — the analysis's `video`)
      const blockers = [...new Set(builds.flatMap((b) => b.blockers).filter((b) => clip || b !== CLIP_MISSING))];
      if (blockers.length) return { ok: false, status: 400, error: blockers.join(" ") };
      const first = builds[0].job;
      const joined: WanJob = {
        ...first,
        characters: builds.flatMap((b, i) => b.job.characters.slice(0, 1).map((c) => (outfitUrls.has(i) ? { ...c, outfit: { url: outfitUrls.get(i)! } } : c))),
        ...(backgroundUrl ? { background: { url: backgroundUrl } } : {}),
        ...(typeof w.describe === "boolean" ? { describe: w.describe } : {}),
      };
      const read = readWanJob(joined);
      if (!read.ok) return { ok: false, status: 400, error: read.error };
      const job = read.job;
      // the pictures the next steps need (the Image built-in: all three — the swap's rule, in its words)
      const need = Array.isArray(w.need) ? w.need.filter((r): r is "face" | "body" | "expressions" => r === "face" || r === "body" || r === "expressions") : [];
      const subject1 = job.characters[0];
      const lacking = need.find((role) => !subject1 || !hasPic(subject1[role]));
      if (lacking) {
        const words = need.join(", ").replace(/, ([^,]*)$/, " and $1");
        return { ok: false, status: 400, error: `${subject1?.name || "The character"} has no ${lacking} picture yet — this needs the ${words} pictures.` };
      }
      try {
        // what compose() will judge once the targets are in (a stand-in for anyone without one): the 10-picture cap …
        checkJob({ ...job, characters: job.characters.map((c) => (c.target ? c : { ...c, target: `the ${c.gender} in @Video1` })) });
      } catch (e) {
        if (e instanceof WanJobError) return { ok: false, status: 400, error: e.message };
        throw e;
      }
      const characterIds = builds.map((b) => b.characterId || null);
      const refs = uploads(job).map((u) => ({
        token: u.token,
        role: u.role,
        subject: u.char === null ? null : u.char + 1,
        url: u.url,
        ...(u.label ? { label: u.label } : {}),
      }));
      const settings = await savedSettings(ctx.admin, ctx.userId, builds[0].characterId);
      const refAssets = await pictureIds(ctx.admin, ctx.userId, builds[0].characterId, picks.picks[0], use);
      // the character's own pictures, in role order (the job's — the versions picked, else the ★ defaults)
      const pic = (role: (typeof PICTURE_ROLES)[number]): string | null => (subject1 && hasPic(subject1[role]) ? picUrl(subject1[role]) || null : null);
      const [face, body, expressions] = PICTURE_ROLES.map(pic);
      // E1: what a paid step that sends them records (the build's ids; an id this node resolved from a picked URL wins)
      const built = builds[0].references ?? {};
      const references: JobReferences = {};
      PICTURE_ROLES.forEach((role, k) => {
        const url = [face, body, expressions][k];
        if (!url) return;
        // E2: the build's answer (which picture won and why) rides along; an id this node resolved from a URL wins
        const b = built[role] as (typeof built)[typeof role] & { for_use?: string; rule?: PickRule };
        const pickedHere = !!refAssets[role] && b?.assetId !== refAssets[role];
        references[role] = Object.assign(
          { assetId: refAssets[role] ?? b?.assetId ?? null, url },
          b?.for_use && !pickedHere ? { for_use: b.for_use } : {},
          b?.rule ? { rule: pickedHere ? ("picked" as const) : b.rule } : {},
        );
      });
      // EX1: what each slot's picture is (one of hers: its kind, an extra's label) — the writers' "kind ≠ slot"
      const kinds: Partial<Record<(typeof PICTURE_ROLES)[number], { kind: string; label?: string }>> = {};
      const herNow = her ?? (await getCharacterForUser(ctx.admin, ctx.userId, builds[0].characterId));
      PICTURE_ROLES.forEach((role, k) => {
        const url = [face, body, expressions][k];
        if (!url) return;
        const a = assetById(herNow, refAssets[role] ?? null) ?? assetByUrl(herNow, url);
        if (a && a.url === url) kinds[role] = { kind: a.role, ...(a.role === EXTRA_ROLE ? { label: extraLabelOf(a) } : {}) };
      });
      if (herExtras.length) {
        references.extras = herExtras.map((x) => ({ assetId: x.assetId, url: x.url, label: x.label }));
        (refAssets as Record<string, unknown>).extras = herExtras.map((x) => x.assetId);
      }
      const outfitUrl = subject1 && hasPic(subject1.outfit) ? picUrl(subject1.outfit) : "";
      if (outfitUrl) references.outfit = outfitUrls.has(0) ? { id: null, name: null, url: outfitUrl } : (built.outfit ?? { id: null, name: null, url: outfitUrl });
      if (job.props?.length) references.props = job.props.map((p) => ({ url: p.url, label: p.label }));
      return {
        ok: true,
        outputs: {
          job, characterId: builds[0].characterId, characterIds, refs, settings, refAssets,
          image1: face, image2: body, image3: expressions, face, body, expressions, references,
          kinds, extras: herExtras,
        },
      };
    } catch (e) {
      // a database failure (CharactersDbError / WardrobeDbError: their words name the migration)
      return { ok: false, status: 500, error: e instanceof Error ? e.message : String(e), transient: true };
    }
  },
};
