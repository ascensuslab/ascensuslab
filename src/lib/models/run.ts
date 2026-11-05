// Models — starting ONE run of ANY model of the catalog (docs/MODELS.md §3 B, 2026-10-06 — Daniel: "I want my agent,
// through the MCP, to have full access to every tool that's available"). SERVER ONLY. The core of POST
// /api/models/run and of the MCP's run_model: zero code per model — the model's normalised schema (catalog.ts
// getModel) says what the body is, validate.ts checks it and prices it, and this file sends it, on the user's own
// key (BYOK like Wan: the provider bills them, the app charges nothing — creditCost 0). The provider is never named
// in what this writes or answers (the rows' own data, the words) — the transport keeps its names as code
// (src/lib/atlas.ts, params.atlasUsd, endpoint "atlas", provider_job_id "atlas:<id>").
//
// startModelRun refuses before anything is written (upscaleStart's order):
//   1. the model (getModel): unknown → 404 "No model `x` — list_models"; its schema unreadable → 502; listed but
//      not runnable (`unsupported`) → 400;
//   2. the inputs (validateInputs): every error at once → 400 + `errors`; more than 12 files → 400; every file an
//      own-storage file of THIS user's (ownStoragePathError) or a `data:` URI (checked again here: the fetches
//      below are only ever of our storage); the character, when one is named → one of the user's own (400; one
//      light read that also brings its name); `characterIds` (every person's, in order) → the user's own only (any
//      other becomes null — wanStart's rule, no refusal);
//   3. the estimate (estimateUsd) — for a model billed by the INPUT clip's length (input_media_duration) the
//      first clip is measured first (ffmpeg, as upscaleStart measures: ≤ 200 MB, its Duration line);
//   4. the user's ACTIVE key → 428 "no_atlas_key" (the code every caller switches on); then (QP1, 2026-10-21) the
//      provider's QUOTE on that key for this body (models/quote.ts, free, ≤ 8 s and only with time to spare, 60 s cache)
//      replaces the tier's estimate — params.atlasUsd / params.run.estimate carry it (quoted: true); no answer → the tier.
// Then, in this order (rule 16 — nothing is lost if the page closes):
//   5. `data:` inputs are stored on OUR storage first, <the row's folder>/input_<i>.<ext> (immutable; the folder: 6.), and
//      the body points at them — params.run.inputs only ever holds our URLs (what Reuse and Review need);
//   6. THE ROW: pending, mode "model", model = the id, prompt "[kind] name · <character> · the prompt's first 80
//      chars" (History's search), r2_prefix (runPrefix — below), atlas_key_id, params { ...extraParams, run,
//      atlasUsd, atlasKey, creditCost: 0, analysisUsd?, characterIds? } — under the caller's `id` when it is a UUID;
//      that id taken → 409, nothing written. RB1 (2026-10-07, Daniel: "in the end I want the workflows to be raw … our
//      current setups … from raw building blocks"): a run about a character sets the `character_id` COLUMN as a Wan
//      row does (until then only params.run.characterId — the feed, "Videos with X" and the upscale's carry-over read
//      the column), its name rides in params.run.characterName (a snapshot: History has no character list);
//      params.characterIds = every person's character (Subject 1 = the character; "Videos with X" as any subject, as a
//      Wan row's); params.analysisUsd = the app-paid LLM step that wrote the prompt (input.analysisUsd, else
//      extraParams.analysisUsd; 0 ≤ x < 5, written only when > 0 — Costs' Gemini line, the week chip and the daily
//      cap read it there, so the step that made it keeps 0: the llm node's usdOnRow). The prompt that shipped is
//      params.run.inputs.prompt (our copy) and params.run.sent.prompt (the provider's) — the column stays a label, as
//      the bar's wanRowLabel is (History's search, the "[kind]" prefix the readers key on). THE FOLDER (Fable's call on
//      RB1, 2026-10-07: "stored under the character's folder exactly as the bar does"): a run about a character lives
//      in characterPrefix(user, character)/<videos|images|audio>/{id} (RUN_CHARACTER_FOLDER — a Wan video's videos/,
//      a picture's own folder beside swaps/ and carousels/), its data: inputs and every mirrored output too (the settle
//      mirrors under the row's r2_prefix); a run about nobody keeps generations/{user}/{id};
//   7. every file uploaded to the provider (uploadMedia, wanStart's proven path, within the deadline) and the body
//      rewritten to those URLs — RUN_INPUTS_DIRECT flips to sending our own URLs as they are;
//   8. the submit (postGenerate on the model's endpoint: the body as validated, `model` first, webhook_url last
//      when this deploy has one);
//   9. the stamp — ONE update: provider_job_id "atlas:<prediction>" (wanSettle's prefix: the webhook's lookup and
//      reconcile find it with no change), processing, params.run.sent (the body as the provider got it, less our
//      callback) — conditional on the row still pending, tried twice.
// A failure after 6. marks the row failed with words and answers 502 (a key the provider refused: "check it on the
// Keys page"); when the submit went through and only the stamp failed, the prediction is running (and billed): the
// row is left pending for reconcile and the answer is a 500 that names the prediction (the Wan rule). Settling
// (webhook, reconcile, cron) is wanSettle.ts's model-run branch. Keys and the provider's URLs are never logged.
// Every dependency the golden replaces is injectable (`deps`): the catalog's three (getModel, validateInputs,
// estimateUsd — catalog.ts / validate.ts, loaded on first real use), the key, the two transport calls, the clock,
// the id — scripts/models-run-golden.mts runs the whole path offline.

import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { postGenerate, uploadMedia, type AtlasSubmit } from "@/lib/atlas";
import { getActiveAtlasKey } from "@/lib/atlasKeyStore";
import { atlasWebhookUrl } from "@/lib/atlasWebhook";
import { CHARACTERS_MIGRATION, characterPrefix, charactersDbError, isMissingRelation, readUuid } from "@/lib/charactersServer";
import { claimForWorkflowStep, releaseSpend, withClaim } from "@/lib/mcp/guard";
import { mediaExt } from "@/lib/mediaTypes";
import { putBytesToR2 } from "@/lib/r2";
import { ownStoragePathError } from "@/lib/upscaleStart";
import {
  MAX_CLIP_BYTES, MAX_PICTURE_BYTES, WanMediaError, downloadOwnMedia, dropTempDir, fetchOwnMedia, makeTempDir, probeClip,
} from "@/lib/wan/media";
import { WAN_JOB_PREFIX, runWords } from "@/lib/wanSettle";
import {
  DEFAULT_EXT, EXT_BY_TYPE, RUN_MODE,
  type CatalogModel, type FieldSpec, type ModelEstimate, type ModelKind, type RunAnswer, type RunParams,
} from "@/lib/models/types";

// ── RUN_INPUTS_DIRECT — false = the proven path (every file uploaded to the provider first, as Wan's are);
// true = the body carries our own storage URLs as they are, no uploads (unverified per model: whether it fetches
// external URLs — flip it when a model is seen to refuse the provider-hosted copies, docs/MODELS.md "Risks").
const RUN_INPUTS_DIRECT: boolean = false;

/** A run about a character: its folder under the character's (characterPrefix) by the model's kind — a video as the
 *  bar's Wan video (videos/), a picture beside the swaps / carousels (images/), a sound (audio/). RB1, 2026-10-07. */
export const RUN_CHARACTER_FOLDER: Readonly<Record<ModelKind, string>> = { video: "videos", image: "images", audio: "audio" };
/** The row's r2_prefix (where its data: inputs and its mirrored outputs go): under the character's folder when the run
 *  is about one, else generations/{user}/{id}. The ids are UUIDs the caller checked. Pure. */
export function runPrefix(userId: string, id: string, kind: ModelKind, characterId: string | null): string {
  return characterId ? `${characterPrefix(userId, characterId)}/${RUN_CHARACTER_FOLDER[kind]}/${id}` : `generations/${userId}/${id}`;
}

/** The most files one run sends (wanStart's uploads, ≤ 12 — every one is fetched and uploaded inside the 300 s). */
export const RUN_MAX_FILES = 12;
const NOTE_MAX = 1000;
const LABEL_TEXT_MAX = 80;
const LABEL_NAME_MAX = 60;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

export const RUN_WORDS = {
  noModel: (id: string) => `No model \`${id}\` — list_models names the ones there are.`,
  unsupported: (name: string, why: string) => `${name} cannot be run here yet (${why}).`,
  schema: (why: string) => `The model's inputs could not be read just now (${why}); nothing was sent. Try again.`,
  tooMany: (n: number) => `A run takes at most ${RUN_MAX_FILES} files; this one has ${n}.`,
  notOwn: (where: string) => `${where}: must be one of your own files on our storage (presign_upload) or a data: URI.`,
  badData: (where: string) => `${where}: the data: URI could not be read.`,
  character: "character not found",
  noKey: "no_atlas_key",
  replay: "that run was already sent",
  late: "Ran out of time sending the files; nothing was generated. Try again.",
  lateSubmit: "Ran out of time before sending the run; nothing was generated. Try again.",
} as const;

// ── the dependencies (injectable: the golden runs the whole path offline) ───
export type RunValidation = { ok: true; body: Obj } | { ok: false; errors: readonly string[] };
export type RunDeps = {
  /** the catalog entry with its schema normalised; null = no such model (catalog.ts) */
  getModel(id: string): Promise<CatalogModel | null>;
  /** every error at once, or the body (forced + given values in FieldSpec order, `model` first) — validate.ts */
  validateInputs(model: CatalogModel, inputs: Obj, opts: { userId: string; ownerIds?: readonly string[] }): RunValidation | Promise<RunValidation>;
  /** the matching price tier × units — validate.ts; `inputSeconds` = the measured input clip (input_media_duration) */
  estimateUsd(model: CatalogModel, body: Obj, opts?: { inputSeconds?: number }): ModelEstimate | Promise<ModelEstimate>;
  /** QP1 (2026-10-21): the provider's quote on the user's key for this body (models/quote.ts quoteEstimate — never
   *  throws; no answer → `base` with quoted: false). The golden's catalog fakes leave it out: then no quote is asked. */
  quoteEstimate?(i: { key: string; keyId: string; model: CatalogModel; body: Obj; base: ModelEstimate; inputSeconds?: number; timeoutMs: number }): Promise<ModelEstimate>;
  getActiveAtlasKey: typeof getActiveAtlasKey;
  uploadMedia: typeof uploadMedia;
  postGenerate: typeof postGenerate;
  now: () => number;
  newId: () => string;
};
type CatalogDeps = Pick<RunDeps, "getModel" | "validateInputs" | "estimateUsd" | "quoteEstimate">;

const BASE_DEPS: Omit<RunDeps, keyof CatalogDeps> = {
  getActiveAtlasKey,
  uploadMedia,
  postGenerate,
  now: () => Date.now(),
  newId: () => randomUUID(),
};
/** The catalog's three, loaded on the first run that does not bring its own (the golden brings all three, so it
 *  runs without the catalog's files and their snapshot). catalog.getModel answers null both for an id the catalog
 *  does not hold and for one whose schema could not be read (no saved copy either): the second is a 502 here, not
 *  "No model" — a model that exists is never called missing. */
async function catalogDeps(): Promise<CatalogDeps> {
  const [catalog, validate, quote] = await Promise.all([import("@/lib/models/catalog"), import("@/lib/models/validate"), import("@/lib/models/quote")]);
  return {
    getModel: async (id) => {
      const model = await catalog.getModel(id);
      if (!model && catalog.getCatalogEntry(id)) throw new Error("its schema did not come in");
      return model;
    },
    validateInputs: validate.validateInputs,
    estimateUsd: validate.estimateUsd,
    quoteEstimate: (i) => quote.quoteEstimate(i),
  };
}
async function resolveDeps(given: Partial<RunDeps>): Promise<RunDeps> {
  const own = given.getModel && given.validateInputs && given.estimateUsd ? {} : await catalogDeps();
  return { ...BASE_DEPS, ...own, ...given } as RunDeps;
}

// ── the files a body carries (pure) ─────────────────────────────────────────
/** One file of the body: where it sits (the field; its index in a list; the item's URL key for a list of objects),
 *  its value as validated (our URL or a data: URI) and what the slot takes. */
export type RunUpload = {
  field: string;
  index: number | null;
  urlKey: string | null;
  value: string;
  accept: "image" | "video" | "audio" | "any";
};

const ACCEPTS = new Set(["image", "video", "audio"]);

/** Every file the body carries, in field order then item order (upload / uploads fields; a list of objects reads
 *  the item's `itemObject.urlKey`, and its `typeKey` — Wan's refers[{ url, type }] — says what that item is). Pure. */
export function runUploads(model: Pick<CatalogModel, "fields">, body: Obj): RunUpload[] {
  const out: RunUpload[] = [];
  for (const f of model.fields) {
    if (f.kind !== "upload" && f.kind !== "uploads") continue;
    const accept: RunUpload["accept"] = f.accept ?? "any";
    const v = body[f.name];
    if (typeof v === "string") {
      if (v) out.push({ field: f.name, index: null, urlKey: null, value: v, accept });
      continue;
    }
    if (!Array.isArray(v)) continue;
    v.forEach((item, i) => {
      if (typeof item === "string") {
        if (item) out.push({ field: f.name, index: i, urlKey: null, value: item, accept });
        return;
      }
      if (!f.itemObject || !isObj(item)) return;
      const url = item[f.itemObject.urlKey];
      if (typeof url !== "string" || !url) return;
      const t = f.itemObject.typeKey ? item[f.itemObject.typeKey] : undefined;
      out.push({
        field: f.name,
        index: i,
        urlKey: f.itemObject.urlKey,
        value: url,
        accept: typeof t === "string" && ACCEPTS.has(t) ? (t as RunUpload["accept"]) : accept,
      });
    });
  }
  return out;
}

/** `body` with each upload's value replaced by `urls[k]` (a copy; the key order kept). Pure. */
export function withUploadUrls(body: Obj, uploads: readonly RunUpload[], urls: readonly string[]): Obj {
  const out = structuredClone(body);
  uploads.forEach((u, k) => {
    if (u.index === null) out[u.field] = urls[k];
    else if (u.urlKey === null) (out[u.field] as unknown[])[u.index] = urls[k];
    else ((out[u.field] as unknown[])[u.index] as Obj)[u.urlKey] = urls[k];
  });
  return out;
}

/** a `data:` URI → its bytes and media type (null when it cannot be read). Pure. */
export function parseDataUri(uri: string): { bytes: Buffer; contentType: string } | null {
  const m = /^data:([^,]*),([\s\S]*)$/i.exec(uri);
  if (!m) return null;
  const meta = m[1].split(";").map((x) => x.trim());
  const contentType = (meta[0] || "application/octet-stream").toLowerCase();
  const base64 = meta.slice(1).some((x) => x.toLowerCase() === "base64");
  let bytes: Buffer;
  try {
    bytes = base64 ? Buffer.from(m[2].replace(/\s+/g, ""), "base64") : Buffer.from(decodeURIComponent(m[2]), "utf8");
  } catch {
    return null;
  }
  return bytes.length ? { bytes, contentType } : null;
}

/** A stored input's extension: the content type's (EXT_BY_TYPE), else a plain subtype ("image/avif" → avif), else
 *  the slot's default (DEFAULT_EXT; "bin" for any). Always [a-z0-9]{1,5}. Pure. */
export function inputExt(contentType: string, accept: RunUpload["accept"]): string {
  const known = EXT_BY_TYPE[contentType];
  if (known) return known;
  const sub = /^[a-z]+\/([a-z0-9]{2,5})$/.exec(contentType)?.[1];
  if (sub) return sub;
  return accept === "any" ? "bin" : DEFAULT_EXT[accept];
}

/** "[video] Kling v3.0 Pro Image-to-Video · a woman walks …" — the row's `prompt` (History's search); with a
 *  character, its name after the model's ("[video] Wan 3.0 … · Aria · @Video1 …" — History's "Search by character"
 *  finds the run). Pure. */
export function runLabel(model: Pick<CatalogModel, "kind" | "name">, body: Obj, characterName?: string | null): string {
  const raw = typeof body.prompt === "string" ? body.prompt : typeof body.text === "string" ? body.text : "";
  const text = raw.replace(/\s+/g, " ").trim().slice(0, LABEL_TEXT_MAX);
  const who = typeof characterName === "string" ? characterName.replace(/\s+/g, " ").trim().slice(0, LABEL_NAME_MAX) : "";
  return `[${model.kind}] ${model.name}${who ? ` · ${who}` : ""}${text ? ` · ${text}` : ""}`;
}

/** The app-paid LLM spend a run row carries (params.analysisUsd): finite, 0 < x < 5 — else none (wanStart's clamp;
 *  0 is "none" here, so a row without an LLM step has no key at all). Pure. */
export function runAnalysisUsd(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 && n < 5 ? n : null;
}

/** One of the user's characters by id → its id and name, or null when it is not theirs (ownsCharacter's read, plus the
 *  name — one light read: no assets, no outfit). A read error throws (charactersDbError's words). */
async function ownCharacter(admin: SupabaseClient, userId: string, id: unknown): Promise<{ id: string; name: string } | null> {
  const cid = readUuid(id);
  if (!cid) return null;
  const { data, error } = await admin.from("characters").select("id, name").eq("id", cid).eq("user_id", userId).maybeSingle();
  if (error) throw charactersDbError(error);
  const row = data as { id?: unknown; name?: unknown } | null;
  return row ? { id: cid, name: typeof row.name === "string" ? row.name.trim() : "" } : null;
}

/** A refused / failed submit in words that never name the provider (a key it refused: where to fix it). Pure. */
export function submitWords(sub: { error: string; httpStatus?: number }, keyName: string): string {
  if (sub.httpStatus === 401 || sub.httpStatus === 403) {
    return `The key "${keyName}" was refused (HTTP ${sub.httpStatus}) — check it on the Keys page. Nothing was generated.`;
  }
  const http = /^atlas (\d{3}): ([\s\S]*)$/.exec(sub.error);
  if (http) return `The provider answered HTTP ${http[1]}: ${runWords(http[2])}`;
  const net = /^atlas submit failed: ([\s\S]*)$/.exec(sub.error);
  if (net) return `The run could not be sent: ${runWords(net[1])}`;
  return runWords(sub.error.replace(/^atlas returned/, "The provider returned"));
}

const where = (u: Pick<RunUpload, "field" | "index">) => (u.index === null ? `"${u.field}"` : `"${u.field}" #${u.index + 1}`);
/** The file an input-length price is measured on (the first one this says yes to): a video slot's file, or on an
 *  "any" slot a data:video/… URI or a URL ending in a video extension. Pure — the MCP's dry run asks it too. */
export const isRunClip = (u: Pick<RunUpload, "accept" | "value">): boolean =>
  u.accept === "video" ||
  (u.accept === "any" && (u.value.startsWith("data:") ? /^data:video\//i.test(u.value) : /\.(mp4|mov|webm|m4v)$/i.test(safePath(u.value))));
function safePath(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return "";
  }
}

// ── the start ───────────────────────────────────────────────────────────────
export type StartModelRunInput = {
  /** the model's id (the catalog's) */
  model: string;
  /** the inputs by the schema's names: values, and files as own-storage URLs or data: URIs */
  inputs: unknown;
  /** why it was made (the agent's or the user's words) → params.run.note */
  note?: string | null;
  /** one of the user's characters → the row's character_id column + params.run.characterId (+ its name in
   *  params.run.characterName) — RB1, 2026-10-07 (it was params.run.characterId only) */
  characterId?: string | null;
  /** every person's character in order (Subject 1 = characterId; the workflow `character` node's characterIds) →
   *  params.characterIds when any is set: the user's own only, any other becomes null (wanStart's rule) */
  characterIds?: (string | null)[] | null;
  /** what the app-paid LLM step before this run cost (a workflow `llm` step with usdOnRow — its outputs.usd) →
   *  params.analysisUsd when 0 < x < 5 (else nothing); absent = extraParams.analysisUsd, read by the same rule */
  analysisUsd?: number | null;
  /** the caller's UUID for the row (the page's optimistic card, the MCP's claim); anything else → a fresh one */
  id?: string;
  /** an absolute time (ms since the epoch) the work must be done by; default now + 280 000 */
  deadlineMs?: number;
  /** extra keys merged into params first (the MCP server's `via` stamp); the core's own keys win */
  extraParams?: Obj;
  /** TM1 (phase-by): the person who started it → generations.started_by (absent / null = not written — team.ts actorOf) */
  startedBy?: string | null;
  /** OF1 (2026-11-05): the account's owner-id set the file inputs are checked against (storageOwners — the caller's
   *  user.ownerIds / ctx); absent = [userId]. The row and its folder stay the account's. */
  ownerIds?: readonly string[];
};
/** 402 = a token's cap / switch refused a workflow step (the words say which); 429 = no job slot free for it now
 *  (the model node defers: the step waits) — phase-aw, Hairline E3 */
type Refusal = { ok: false; status: 400 | 402 | 404 | 409 | 428 | 429 | 500 | 502; error: string; errors?: string[]; generationId?: string };
export type StartModelRunResult = ({ ok: true } & RunAnswer) | Refusal;

/** Start one run (see the header). Every outcome, a refusal included, is a StartModelRunResult. */
export async function startModelRun(
  admin: SupabaseClient,
  userId: string,
  input: StartModelRunInput,
  given: Partial<RunDeps> = {},
): Promise<StartModelRunResult> {
  const deps = await resolveDeps(given);
  const deadline = input.deadlineMs ?? deps.now() + 280_000;
  const left = () => deadline - deps.now();
  let rowId: string | null = null;
  let tmp: string | null = null;
  let claimId: string | null = null;
  try {
    if (!UUID_RE.test(userId)) throw new Error("unexpected non-UUID user id");

    // ── 1. the model ────────────────────────────────────────────────────────
    const modelId = typeof input.model === "string" ? input.model.trim() : "";
    let model: CatalogModel | null;
    try {
      model = modelId ? await deps.getModel(modelId) : null;
    } catch (e) {
      return { ok: false, status: 502, error: RUN_WORDS.schema(runWords(e instanceof Error ? e.message : String(e))) };
    }
    if (!model) return { ok: false, status: 404, error: RUN_WORDS.noModel(modelId) };
    if (model.unsupported) return { ok: false, status: 400, error: RUN_WORDS.unsupported(model.name, model.unsupported) };

    // ── 2. the inputs ───────────────────────────────────────────────────────
    const checked = await deps.validateInputs(model, isObj(input.inputs) ? input.inputs : {}, { userId, ...(input.ownerIds ? { ownerIds: input.ownerIds } : {}) });
    if (!checked.ok) {
      return { ok: false, status: 400, error: `Not sent — fix these: ${checked.errors.join("; ")}`, errors: [...checked.errors] };
    }
    // `model` first, always the model's own id (validate.ts forces it; kept true here whatever it answered)
    const { model: _m, ...rest } = checked.body;
    void _m;
    const body: Obj = { model: model.id, ...rest };
    const uploads = runUploads(model, body);
    if (uploads.length > RUN_MAX_FILES) return { ok: false, status: 400, error: RUN_WORDS.tooMany(uploads.length) };
    // the fetches below only ever read OUR storage: every file is the user's own, or bytes they sent
    const data = new Map<number, { bytes: Buffer; contentType: string }>();
    for (const [k, u] of uploads.entries()) {
      if (u.value.startsWith("data:")) {
        const d = parseDataUri(u.value);
        if (!d) return { ok: false, status: 400, error: RUN_WORDS.badData(where(u)) };
        data.set(k, d);
      } else if (ownStoragePathError(u.value, input.ownerIds ?? userId)) {
        return { ok: false, status: 400, error: RUN_WORDS.notOwn(where(u)) };
      }
    }
    let characterId: string | null = null;
    let characterName: string | null = null;
    if (input.characterId !== undefined && input.characterId !== null && input.characterId !== "") {
      const own = await ownCharacter(admin, userId, input.characterId);
      if (!own) return { ok: false, status: 400, error: RUN_WORDS.character };
      characterId = own.id;
      characterName = own.name || null;
    }
    // every person's character (wanStart's R15 rule): the user's own only, anything else → null; Subject 1 = characterId
    let characterIds: (string | null)[] = [];
    if (Array.isArray(input.characterIds) && input.characterIds.some(Boolean)) {
      characterIds = await Promise.all(
        input.characterIds.slice(0, 3).map(async (cid, k) => {
          if (k === 0 && characterId) return characterId;
          return (await ownCharacter(admin, userId, cid))?.id ?? null;
        }),
      );
    }
    const analysisUsd = runAnalysisUsd(input.analysisUsd ?? input.extraParams?.analysisUsd);

    // ── 3. the estimate (an input-length price: the first clip measured) ────
    const local = new Map<number, { path: string; contentType: string }>(); // copies already here: not fetched twice
    let inputSeconds: number | undefined;
    if (model.price.category === "input_media_duration") {
      const k = uploads.findIndex(isRunClip);
      if (k >= 0) {
        tmp = await makeTempDir();
        const path = join(tmp, `input_${k}`);
        const d = data.get(k);
        let contentType: string;
        if (d) {
          await writeFile(path, d.bytes);
          contentType = d.contentType;
        } else {
          contentType = (await downloadOwnMedia(uploads[k].value, path, MAX_CLIP_BYTES, `The file in ${where(uploads[k])}`)).contentType;
        }
        local.set(k, { path, contentType });
        inputSeconds = Math.round((await probeClip(path)).seconds * 100) / 100;
      }
    }
    const estimateList = await deps.estimateUsd(model, body, inputSeconds === undefined ? undefined : { inputSeconds });

    // ── 4. the key ──────────────────────────────────────────────────────────
    const active = await deps.getActiveAtlasKey(admin, userId);
    if (!active) return { ok: false, status: 428, error: RUN_WORDS.noKey };
    const { key, ...keyInfo } = active;

    // ── 4a. QP1 (2026-10-21): the provider's quote on this key for this exact body (free; usually a cache hit — the dry
    //        run just asked the same) — what the row carries (params.atlasUsd, params.run.estimate) and the claim checks.
    //        Only with the time to spare (the files' 40 s each come first); no answer → the price list's tier as before.
    let estimate = estimateList;
    const quoteMs = Math.min(8_000, left() - 45_000 - 10_000 * uploads.length);
    if (deps.quoteEstimate && quoteMs >= 1_000) {
      estimate = await deps.quoteEstimate({ key, keyId: keyInfo.id, model, body, base: estimateList, ...(inputSeconds !== undefined ? { inputSeconds } : {}), timeoutMs: quoteMs });
    }

    // ── 4b. the token's limits (phase-aw, Hairline E3): a workflow step of a run a token made claims one job slot +
    //        its estimate atomically, with the agent's own calls; no slot → 429 (the node defers), cap / switch → 402
    const step = await claimForWorkflowStep(admin, userId, input.extraParams, estimate.usd, "model run");
    if (!step.ok) return { ok: false, status: step.defer ? 429 : 402, error: step.error };
    claimId = step.claimId;

    // ── 5. data: inputs onto our storage (before the row: the row only ever holds our URLs) ──
    const callersId = typeof input.id === "string" && UUID_RE.test(input.id) ? input.id.toLowerCase() : null;
    const id = callersId ?? deps.newId();
    const prefix = runPrefix(userId, id, model.kind, characterId);
    if (data.size && callersId) {
      // a replayed POST must not overwrite the first one's stored inputs: its id taken → 409 before any put
      const { data: taken, error } = await admin.from("generations").select("id").eq("id", id).maybeSingle();
      if (error) throw new Error(`generations read: ${error.message}`);
      if (taken) return { ok: false, status: 409, error: RUN_WORDS.replay };
    }
    const ours = uploads.map((u) => u.value);
    for (const [k, d] of data) {
      // H1 (S2): validate.ts took only the media allowlist; its extension (mediaExt), and putBytesToR2 refuses any other type
      const put = await putBytesToR2(`${prefix}/input_${k}.${mediaExt(d.contentType) ?? inputExt(d.contentType, uploads[k].accept)}`, d.bytes, d.contentType);
      ours[k] = put.url;
    }
    const ourBody = withUploadUrls(body, uploads, ours);

    // ── 6. the row ──────────────────────────────────────────────────────────
    const hidden = new Set(model.fields.filter((f: FieldSpec) => f.hidden).map((f) => f.name));
    const runInputs = Object.fromEntries(Object.entries(ourBody).filter(([k]) => k !== "model" && !hidden.has(k)));
    const note = typeof input.note === "string" && input.note.trim() ? input.note.trim().slice(0, NOTE_MAX) : null;
    const run: RunParams = {
      model: model.id,
      name: model.name,
      kind: model.kind,
      task: model.task,
      endpoint: model.endpoint,
      resultPath: model.resultPath,
      inputs: runInputs,
      estimate,
      note,
      characterId,
      ...(characterName ? { characterName } : {}),
      vertical: model.curated?.vertical ?? [],
    };
    // the core owns analysisUsd: a caller's extraParams.analysisUsd is read above (clamped) and never passed through
    const { analysisUsd: _spent, ...extra } = withClaim(input.extraParams, claimId) ?? {};
    void _spent;
    const params: Obj = {
      ...extra,
      run,
      atlasUsd: estimate.usd, // the matched tier × units; the provider bills the user's key (Costs reads it like a Wan row's)
      atlasKey: { id: keyInfo.id, name: keyInfo.name, last4: keyInfo.last4 }, // attribution snapshot (never the key)
      creditCost: 0,
      // the app-paid LLM step that wrote the prompt (the analysis — Costs' Gemini line, the week chip, the daily cap — counted once)
      ...(analysisUsd !== null ? { analysisUsd } : {}),
      // every person's character — "Videos with X" as any subject (CharacterPage's params->characterIds)
      ...(characterIds.some(Boolean) ? { characterIds } : {}),
    };
    const { error: insertErr } = await admin.from("generations").insert({
      id,
      user_id: userId,
      ...(input.startedBy ? { started_by: input.startedBy } : {}),
      status: "pending",
      endpoint: "atlas",
      model: model.id,
      mode: RUN_MODE,
      sampler_backend: "atlas",
      prompt: runLabel(model, ourBody, characterName),
      params,
      r2_prefix: prefix,
      atlas_key_id: keyInfo.id,
      // the character pages, the feed and the upscale's carry-over read the column (RB1 — a Wan row's rule)
      ...(characterId ? { character_id: characterId } : {}),
    });
    // the id is the primary key: taken = this same run was sent already (a replayed POST) — the first one owns the
    // row, so nothing is written here and nothing is marked failed
    if (insertErr?.code === "23505") return { ok: false, status: 409, error: RUN_WORDS.replay };
    // generations.character_id missing = phase-ab not run (wanStart's words)
    if (insertErr && characterId && isMissingRelation(insertErr.code)) return { ok: false, status: 500, error: CHARACTERS_MIGRATION };
    if (insertErr) throw new Error(`generations insert: ${insertErr.message}`);
    rowId = id;

    // ── 7. the files, to the provider ───────────────────────────────────────
    let sent: Obj = ourBody;
    if (!RUN_INPUTS_DIRECT && uploads.length) {
      const theirs: string[] = [];
      for (const [k, u] of uploads.entries()) {
        if (left() < 40_000) throw new Error(RUN_WORDS.late);
        const d = data.get(k);
        const l = local.get(k);
        const file = d ?? (l
          ? { bytes: await readFile(l.path), contentType: l.contentType }
          : await fetchOwnMedia(ours[k], u.accept === "image" ? MAX_PICTURE_BYTES : MAX_CLIP_BYTES, `The file in ${where(u)}`));
        const ext = /\.([a-z0-9]{1,5})$/i.exec(safePath(ours[k]))?.[1]?.toLowerCase() ?? inputExt(file.contentType, u.accept);
        const up = await deps.uploadMedia(key, file.bytes, `input_${k}.${ext}`, file.contentType || "application/octet-stream", {
          timeoutMs: Math.min(180_000, left() - 30_000),
        });
        if (!up.ok) throw new Error(`Sending the file in ${where(u)} failed: ${runWords(up.error)}`);
        theirs.push(up.url);
      }
      sent = withUploadUrls(ourBody, uploads, theirs);
    }

    // ── 8. the submit ───────────────────────────────────────────────────────
    if (left() < 15_000) throw new Error(RUN_WORDS.lateSubmit);
    const webhook = atlasWebhookUrl();
    const wire = JSON.stringify(webhook ? { ...sent, webhook_url: webhook } : sent);
    const sub: AtlasSubmit = await deps.postGenerate(key, model.endpoint, wire, Math.min(60_000, left()));
    if (!sub.ok) throw new Error(submitWords(sub, keyInfo.name));

    // ── 9. the stamp ────────────────────────────────────────────────────────
    const jobRef = WAN_JOB_PREFIX + sub.id;
    const stampedParams = { ...params, run: { ...run, sent } };
    const stamp = async (): Promise<string | null> => {
      const { data: hit, error } = await admin
        .from("generations")
        .update({ provider_job_id: jobRef, status: "processing", params: stampedParams })
        .eq("id", id)
        .eq("status", "pending")
        .select("id");
      if (error) return error.message;
      return Array.isArray(hit) && hit.length ? null : "the row was no longer pending";
    };
    let stampErr = await stamp();
    if (stampErr) stampErr = await stamp();
    if (stampErr) {
      // the prediction IS running (and billed): never mark this row failed here — it stays pending, and the answer
      // names the prediction (the Wan rule; reconcile's orphan rule is what eventually ends such a row)
      rowId = null;
      console.error(`model run: prediction ${sub.id} submitted, but row ${id} could not record it: ${stampErr}`);
      return {
        ok: false,
        status: 500,
        error: `The run was submitted (prediction ${sub.id}) but could not be recorded: ${stampErr}`,
        generationId: id,
      };
    }
    return { ok: true, generationId: id, jobRef, usd: estimate.usd, estimate };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (rowId) {
      await failRow(admin, rowId, message);
      return { ok: false, status: 502, error: message, generationId: rowId };
    }
    if (err instanceof WanMediaError) return { ok: false, status: 400, error: message };
    return { ok: false, status: 500, error: message };
  } finally {
    await dropTempDir(tmp);
    // the row (when made) carries the claim and counts from now on; a start that made none frees its slot at once
    if (claimId) await releaseSpend(admin, userId, claimId);
  }
}

async function failRow(admin: SupabaseClient, id: string, message: string): Promise<void> {
  const { error } = await admin
    .from("generations")
    .update({ status: "failed", error: message.slice(0, 600), completed_at: new Date().toISOString() })
    .eq("id", id)
    .in("status", ["pending", "processing"]);
  if (error) console.error(`model run: row ${id} could not be marked failed: ${error.message}`);
}
