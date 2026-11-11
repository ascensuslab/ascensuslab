// MCP tools · read (opus5-changes/2026-10-02-mcp/PLAN.md "Build contract", slice read) — what the chat agent SEES:
// list_characters, list_wardrobe, get_job, list_jobs, wait_for_job, trim_clip, reconcile. Every tool wraps the
// same server libs the session routes use (never our own HTTP), on the service-role client scoped to ctx.userId:
//   characters  listCharactersForUser (src/lib/charactersServer.ts) — EVERY picture version per role, like the
//               Image / Video peeks, so the agent can pick ref_assets; has_face false = unusable (characterToWan refuses)
//   wardrobe    listWardrobeForUser (src/lib/wardrobeServer.ts) + folderTree (src/lib/wardrobe.ts); since 2026-10-03
//               each item carries its labels + tags, the label filters narrow the list, tag_counts = the vocabulary
//   jobs        generations rows (ROW_COLUMNS) → rowToJob (src/lib/jobs.ts), the Studio feed's filters
//               (archived_at is null; dismissed_at is null unless asked — useJobsFeed.ts)
//   trim        readVideoTrimBody + trimClip (src/lib/trimServer.ts, the /api/video/trim core; ffmpeg, free)
//   reconcile   reconcileUserGenerations (the /api/reconcile core, this user only; the describes half went with the
//               Describe page — Daniel, 2026-10-06)
//   presign     presignUpload (src/lib/mcp/presign.ts — /api/upload/presign's rules, the route's core being inline):
//               a signed PUT to R2 for a LOCAL client (Claude Code) that holds the file; the web chat cannot use it
// Also the answer helpers the other read-slice modules (trending.ts, prompt.ts) share: a result is JSON in a text
// block + structuredContent; a refusal is isError with words — never a stack trace, never a key.
// Model runs (2026-10-06, docs/MODELS.md slice C): a run_model row (mode "model", params.run) reads as its own kind
// (video | image | audio) with `run` {model, name, task, inputs, note, estimate, outputs}; output_urls = every output.
// The helpers that keep the provider's name out of what the agent reads (agentModelId, noProvider) live here too,
// so models.ts and jobView share them without an import cycle.
// Sent + notes (2026-10-06, opus5-changes/2026-10-07-models/g-sent-notes): every job reads `sent` {at, by, name} | null
// (src/lib/jobNotes.ts readSent — mark_sent / History's "Mark sent") and `notes` {note, by, name, pairs} | null (jobNotes
// — why it was made, then the Wan job's Notes · Extra instruction · Outfit, a slide's Pose); list_jobs takes `sent`.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { BRAND, ownModelPrefix, ownModelRest } from "@/lib/brand";
import { CHARACTER_ROLES, JOB_ROLES, defaultAsset, forUseOf, slotOfAsset, type CharacterWithAssets } from "@/lib/characters";
import { SLOTS } from "@/lib/characterSlots";
import { listCharactersForUser, readUuid } from "@/lib/charactersServer";
import { reconcileUserGenerations } from "@/lib/generations";
import { readCarouselParams } from "@/lib/carousel/types";
import { readRunParams, type RunParams } from "@/lib/models/types";
import { jobNotes, readSent } from "@/lib/jobNotes";
import { ROW_COLUMNS, isVideoJob, readUpscaleParams, rowToJob, type GenRow } from "@/lib/jobs";
import { PRESIGN_EXPIRES_S, PRESIGN_MAX_AUDIO_BYTES, PRESIGN_MAX_IMAGE_BYTES, PRESIGN_MAX_VIDEO_BYTES, presignUpload } from "@/lib/mcp/presign";
import { McpRefusal, type McpCtx } from "@/lib/mcp/types";
import { IdError, resolveJobRef } from "@/lib/mcp/ids";
import { posterUrlOf } from "@/lib/poster";
import { estSwapUsd } from "@/lib/pricing";
import { readVideoTrimBody, trimClip } from "@/lib/trimServer";
import { ownerSetOf } from "@/lib/storageOwners";
import { folderTree, libraryPath, normalizeFolder, topKindOf, WARDROBE_KINDS, type WardrobeFolderRow, type WardrobeItem } from "@/lib/wardrobe";
import { listWardrobeFolders, listWardrobeForUser, tagCounts, type WardrobeFilters } from "@/lib/wardrobeServer";

// ── answers ──────────────────────────────────────────────────────────────────
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** A result: the JSON in a text block (every client reads it) + structuredContent (an object, never an array). */
export function ok(result: Obj): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
}

/** A refusal or failure in words (isError: the agent reads it and adjusts). */
export function refuse(words: string): CallToolResult {
  return { content: [{ type: "text", text: words }], isError: true };
}

/** An error's words for the agent: its own message (the libs' errors are written for people — TrimError,
 *  WanJobError, TrendingSourceError, CharactersDbError …), capped; never a stack. */
export function wordsOf(err: unknown): string {
  const m = (err instanceof Error ? err.message : String(err)).trim();
  return (m || "Something went wrong on the server.").slice(0, 600);
}

/** Run a tool's work → ok(result), or refuse(words). A refusal raised on purpose (McpRefusal — the guard's, or a
 *  tool's own) is not logged; anything else is, as one line with the tool's name (never the arguments). */
export async function answer(tool: string, work: () => Promise<Obj>): Promise<CallToolResult> {
  try {
    return ok(await work());
  } catch (err) {
    const words = wordsOf(err);
    if (!(err instanceof McpRefusal)) console.error(`mcp ${tool}: ${words}`);
    return refuse(words);
  }
}

const uuid = (what: string) =>
  z.string().regex(/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/, `${what} must be a UUID`);

// ── the provider's name never reaches the agent (docs/MODELS.md, 2026-10-06 — Daniel: "we are Realstagram; it just
//    enables us") ─────────────────────────────────────────────────────────────────────────────────────────────────
// The model tools (models.ts) and a model run's job view pass every catalog text through noProvider. The provider's
// own models carry its name in their id: the agent sees them as "realstagram/…" and either spelling runs. These
// patterns are the one place the name is spelled; they never reach an answer.
// BR1 (2026-10-29, docs/BRAND.md): the agent's prefix is the brand's ("<slug>/" — Realstagram: "realstagram/"); an id
// under the legacy "realstagram/" is taken back too (brand.ts ownModelRest).
const PROVIDER_ID_PREFIX = "atlascloud/";
/** A catalog id as the agent sees it (the provider's own models under "<slug>/…"). */
export const agentModelId = (id: string): string =>
  id.startsWith(PROVIDER_ID_PREFIX) ? `${ownModelPrefix()}${id.slice(PROVIDER_ID_PREFIX.length)}` : id;
/** The agent's id back to the catalog's (every spelling is accepted: the catalog's, "<slug>/…", "realstagram/…"). */
export const catalogModelId = (id: string): string => {
  const t = id.trim();
  const rest = ownModelRest(t);
  return rest !== null ? `${PROVIDER_ID_PREFIX}${rest}` : t;
};
/** A job ref without the transport's prefix ("atlas:<id>" → "<id>"). */
export const agentJobRef = (ref: string | null | undefined): string | null => (ref ? ref.replace(/^atlas:/i, "") : null);
const PROVIDER_URL_RE = /\bhttps?:\/\/[^\s"'<>)\]]*atlas[^\s"'<>)\]]*/gi;
const PROVIDER_ID_RE = /\batlascloud\//gi;
const PROVIDER_ON_RE = /[ \t]*\b(?:on|via|from|at|by|with|through|powered by)[ \t]+(?:the[ \t]+)?atlas[ \t-]?cloud(?:\.ai)?\b/gi;
const PROVIDER_NAME_RE = /\batlas[ \t-]?cloud(?:\.ai)?(?:'s)?[ \t]*/gi;
// (a voice's label "Atlas — …" in a voice list is not the provider: schema.ts's rule, kept)
const PROVIDER_WORD_RE = /\batlas(?:'s)?\b(?![ \t]+—)[ \t]*/gi;
/** The text is a link to the provider (an example's sample file, a default). */
export const isProviderUrl = (text: string): boolean => /^https?:\/\/[^\s]*atlas/i.test(text.trim());
/** Catalog text with the provider's name and links taken out: "AtlasCloud Image Upscaler" → "Image Upscaler",
 *  "Wan 3.0 API is Now Live on Atlas Cloud!" → "Wan 3.0 API is Now Live!". Newlines stay (a readme stays
 *  markdown). Never applied to the agent's own inputs (a prompt is echoed as sent). */
export function noProvider(text: string): string {
  return text
    .replace(PROVIDER_URL_RE, "")
    .replace(PROVIDER_ID_RE, ownModelPrefix())
    .replace(PROVIDER_ON_RE, "")
    .replace(PROVIDER_NAME_RE, "")
    .replace(PROVIDER_WORD_RE, "")
    .replace(/(\S)[ \t]{2,}/g, "$1 ")
    .replace(/[ \t]+([!?.,;:)])/g, "$1")
    .replace(/[ \t]+$/gm, "")
    .trim();
}

/** A model run's `run` as the agent reads it (get_job / list_jobs / wait_for_job). PV1 (2026-10-30): + `provider`, who
 *  served it, as data (a model run is the media catalog's — "atlas"). */
export function runView(r: RunParams): Obj {
  return {
    model: agentModelId(r.model),
    provider: "atlas",
    name: noProvider(r.name),
    task: r.task,
    inputs: r.inputs,
    note: r.note,
    estimate: { ...r.estimate, row: noProvider(String(r.estimate.row ?? "")), text: noProvider(String(r.estimate.text ?? "")) },
    outputs: r.outputs ?? [],
  };
}

// ── characters ───────────────────────────────────────────────────────────────
/** SL1 (2026-11-11 — src/lib/characterSlots.ts): the 18 reference slots in the agent's words ("01 Face front · 02 Left profile ·
 *  …"), and the rule — list_characters and the character_asset_* tools say them */
export const SLOT_WORDS = SLOTS.map((s) => `${s.nn} ${s.name}`).join(" · ");
export const SLOT_RULE =
  "01 is her face ★ (role face), 08 her body ★ (role body), every other slot an extra labelled with the slot's name; one picture " +
  "per slot, used for every model (for_use any); a second take is an extra";

/** A character as the agent sees it: `assets` = every picture version per role (sort order, the ★ default
 *  flagged), `default_assets` = the asset id a job uses per role when none is picked (defaultAsset: the ★ one, else
 *  the first), its default outfit, its notes / extra instruction / video settings (a job's blank notes / extra
 *  take the character's). SL1: each picture's `slot` (1–18, null = in no slot) and `nobg_url` (its no-background copy, null =
 *  none yet). */
export function characterView(c: CharacterWithAssets): Obj {
  const assets = Object.fromEntries(
    CHARACTER_ROLES.map((role) => [
      role,
      (c.assets?.[role] ?? []).map((a) => ({
        id: a.id,
        url: a.url,
        name: a.name,
        is_default: a.is_default,
        sort: a.sort,
        for_use: forUseOf(a),
        label: a.label ?? null,
        slot: slotOfAsset(a),
        nobg_url: a.nobg_url ?? null,
        width: a.width,
        height: a.height,
      })),
    ]),
  );
  // what a job uses when nothing is picked: the three slots' ★ (EX1: her extras go only when named — they never hold a ★)
  const uses = Object.fromEntries(JOB_ROLES.map((role) => [role, defaultAsset(c, role)?.id ?? null]));
  const o = c.default_outfit;
  return {
    id: c.id,
    name: c.name,
    gender: c.gender,
    has_face: uses.face !== null,
    default_assets: uses,
    assets,
    default_outfit: o ? { id: o.id, name: o.name, url: o.url, folder: o.folder } : null,
    notes: c.notes ?? "",
    extra: c.extra ?? "",
    settings: c.settings ?? {},
    avatar_url: c.avatar_url,
    updated_at: c.updated_at,
  };
}

// ── wardrobe ─────────────────────────────────────────────────────────────────
const wardrobeView = (i: WardrobeItem): Obj => ({
  id: i.id,
  kind: i.kind,
  folder: i.folder,
  ...(i.made_by ? { made_by: i.made_by } : {}),
  name: i.name,
  url: i.url,
  width: i.width,
  height: i.height,
  labels: i.labels ?? {},
  tags: i.tags ?? [],
  ...(Object.keys(i.labels ?? {}).length ? {} : { unlabelled: true }),
});

// ── jobs ─────────────────────────────────────────────────────────────────────
/** generations.status → the agent's word */
/** a generations status as the agent reads it (get_job; get_run's children map — E1) */
export const STATUS_WORD: Record<string, string> = { pending: "queued", processing: "running", completed: "done", failed: "failed" };
const TERMINAL = new Set(["completed", "failed"]);
const posNum = (v: unknown): number | null => {
  const n = Number(v);
  return v !== null && v !== undefined && v !== "" && Number.isFinite(n) && n >= 0 ? n : null;
};
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

/** A job's notes as the agent reads them: jobNotes less the History fold's own author line. */
export function notesView(params: unknown): Obj | null {
  const n = jobNotes(params);
  return n ? { note: n.note, by: n.by, name: n.name, pairs: n.pairs } : null;
}

/** A generations row → what the agent reads about it (get_job / wait_for_job): the feed's Job (rowToJob) plus the
 *  output URLs (a swap row's GRADED images; its raw decodes apart), the prompt that shipped, the settings, the
 *  cost, who settled it and which token made it, whether it was sent (`sent`) and why it was made (`notes`).
 *  `full` adds the whole Job (with its params). */
export function jobView(row: GenRow, full = true): Obj {
  const job = rowToJob(row);
  const p: Obj = isObj(row.params) ? row.params : {};
  // a model run (run_model, 2026-10-06): its own kind, model, inputs and every output — params.run
  const run = readRunParams(p);
  const swapP = isObj(p.swap) ? p.swap : null;
  const swap = !run && (row.mode === "swap" || swapP !== null);
  const up = run ? null : readUpscaleParams(p);
  const kind = run ? run.kind : swap ? "image" : isVideoJob(job) || p.wan === true ? "video" : "image";
  const settings = swap
    ? {
        steps: posNum(swapP?.steps),
        batch: posNum(swapP?.batch),
        seed: posNum(swapP?.seed),
        lut_strength: posNum(swapP?.lutStrength),
        megapixels: posNum(swapP?.megapixels),
        task: str(swapP?.task),
        outfit_id: str(swapP?.outfitId),
      }
    : up
      ? { resolution: up.resolution, fps: up.fps, source_id: up.sourceId, source_url: up.sourceUrl, source_seconds: up.sourceSeconds }
      : isObj(p.settings)
        ? p.settings
        : null;
  const promptMeta = isObj(p.promptMeta) ? p.promptMeta : null;
  const swapUsd = swap && swapP ? estSwapUsd(Number(swapP.steps), Number(swapP.batch)) : null;
  const cost = {
    /** Wan / upscale: Atlas's estimate, billed to the user's own Atlas key */
    key_usd: posNum(p.atlasUsd),
    /** Gemini's analysis before a Wan video (the app's OpenRouter key) */
    analysis_usd: posNum(p.analysisUsd),
    /** a swap: RunPod's estimate for its steps × batch */
    swap_usd: swapUsd !== null && swapUsd > 0 ? Math.round(swapUsd * 1e4) / 1e4 : null,
    /** a swap's prompt writer (Gemini) */
    prompt_usd: posNum(promptMeta?.usd),
  };
  const via = isObj(p.via) ? p.via : null;
  const bulk = isObj(p.bulk) ? p.bulk : null;
  // a carousel slide (2026-10-05): which carousel, which slide — get_carousel has the whole group
  const cp = readCarouselParams(p);
  const carousel = cp ? { id: cp.id, idx: cp.idx, of: cp.of, style: cp.style, n: cp.n, slide: `${cp.style}_${cp.n}` } : null;
  const out: Obj = {
    id: row.id,
    status: STATUS_WORD[row.status] ?? row.status,
    done: TERMINAL.has(row.status),
    kind,
    mode: row.mode ?? null,
    model: run && row.model ? agentModelId(row.model) : row.model ?? null,
    created_at: row.created_at,
    completed_at: row.completed_at ?? null,
    error: row.error,
    output_urls: job.images ?? run?.outputs?.map((o) => o.url) ?? [],
    ...(swap ? { raw_urls: job.rawImages ?? [] } : {}),
    // a Wan row's `prompt` column is its label ("[video] …"); what shipped is params.prompt. A swap row's column IS the prompt.
    prompt: run ? str(run.inputs.prompt) : kind === "video" ? str(p.prompt) : row.prompt || null,
    ...(p.promptEdited === true ? { prompt_edited: true } : {}),
    label: run ? (row.prompt ? noProvider(row.prompt) : null) : kind === "video" ? row.prompt : null,
    settings,
    cost,
    character_id: row.character_id ?? run?.characterId ?? null,
    settled_by: str(p.settledBy),
    settled_at: str(p.settledAt),
    via,
    sent: readSent(p),
    notes: notesView(p),
    // E1 (2026-10-12): the character pictures the job was sent with (params.references — workflow steps, generate_video)
    references: isObj(p.references) ? p.references : null,
    ...(bulk ? { bulk } : {}),
    ...(carousel ? { carousel } : {}),
    ...(run ? { run: runView(run) } : {}),
    job_ref: run ? agentJobRef(row.provider_job_id) : row.provider_job_id,
  };
  // a run's whole Job in the agent's form: params.run as `run` reads (no `sent` — the body as the provider got it,
  // its upload links), the model id, the label and the ref as above
  if (full) {
    out.job = run
      ? { ...job, model: out.model, prompt: out.label ?? "", jobRef: out.job_ref ?? undefined, params: { ...p, run: runView(run) } }
      : job;
  }
  return out;
}

/** list_jobs' row with full: true: jobView without the shipped prompt and the whole Job (a list of 20 full prompts is too much to read). */
export function jobSummary(row: GenRow): Obj {
  const v = jobView(row, false);
  delete v.prompt;
  return v;
}

/** R1 (2026-10-15): a job as the agent reads it by default (get_job / wait_for_job / list_jobs) — what the Feed shows of
 *  it: ids, status, kind, the outputs (+ a video's poster), the cost, the error, who it is for, when, sent, the note,
 *  the run it belongs to. full: true = jobView (the prompt that shipped, settings, references, via, the whole Job). */
export function jobCompact(row: GenRow): Obj {
  const v = jobView(row, false);
  const urls = (v.output_urls as string[]) ?? [];
  const first = urls[0] ?? null;
  const p: Obj = isObj(row.params) ? row.params : {};
  const w = isObj(p.workflow) ? p.workflow : null;
  const notes = v.notes as { note?: string | null } | null;
  return {
    id: v.id,
    short_id: String(v.id).replace(/-/g, "").slice(0, 4),
    status: v.status,
    done: v.done,
    kind: v.kind,
    mode: v.mode,
    model: v.model,
    label: v.label,
    output_urls: urls,
    ...(v.kind === "video" && first ? { poster: posterUrlOf(first) } : {}),
    cost: v.cost,
    error: v.error,
    character_id: v.character_id,
    created_at: v.created_at,
    completed_at: v.completed_at,
    sent: v.sent,
    note: notes?.note ?? null,
    ...(w && typeof w.runId === "string" ? { workflow_run: { run_id: w.runId, ...(typeof w.itemIndex === "number" ? { item_index: w.itemIndex } : {}) } } : {}),
    ...(v.carousel ? { carousel: v.carousel } : {}),
  };
}

async function readJobRow(admin: SupabaseClient, userId: string, id: string): Promise<GenRow> {
  // R1: a short id ("4f3a", a run's "5e35", an output's "5e35/c-005") resolves to the job, scoped to the user
  let resolved: string;
  try {
    resolved = await resolveJobRef(admin, userId, id);
  } catch (e) {
    if (e instanceof IdError) throw new McpRefusal(e.message);
    throw e;
  }
  const gid = readUuid(resolved);
  if (!gid) throw new McpRefusal("The job id must be a UUID (the `id` of a list_jobs entry or of a generate answer).");
  const { data, error } = await admin.from("generations").select(ROW_COLUMNS).eq("id", gid).eq("user_id", userId).maybeSingle();
  if (error) throw new Error(`generations read: ${error.message}`);
  if (!data) throw new McpRefusal("No job with that id in your account.");
  return data as unknown as GenRow;
}

const STATUS_FILTER: Record<string, string[] | null> = {
  running: ["pending", "processing"],
  done: ["completed"],
  failed: ["failed"],
  all: null,
};

export type ListJobsArgs = {
  status?: "running" | "done" | "failed" | "all";
  mode?: "video" | "swap" | "upscale" | "carousel" | "model" | "any";
  since?: string;
  limit?: number;
  character_id?: string;
  include_cleared?: boolean;
  only_this_token?: boolean;
  /** R1: the full row (jobSummary) instead of the compact one */
  full?: boolean;
  /** true = only jobs marked sent, false = only jobs not marked; absent = both */
  sent?: boolean;
  /** E1: the jobs whose id starts with these hex digits (4–32 of them; dashes allowed, as the id is written) */
  id_prefix?: string;
  /** E1: the created_at of the previous page's last job — this page starts after it (exclusive) */
  cursor?: string;
};

/** E1 (2026-10-12): an id prefix → the uuid range it covers ([prefix 0…0, prefix f…f], written as uuids: Postgres orders
 *  uuids byte by byte, so the range IS the prefix — and it uses the primary key). null = not 4–32 hex digits. Pure. */
export function idPrefixRange(prefix: string): { from: string; to: string } | null {
  const hex = prefix.trim().toLowerCase().replace(/-/g, "");
  if (!/^[0-9a-f]{4,32}$/.test(hex)) return null;
  const dashed = (h: string) => `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  return { from: dashed(hex.padEnd(32, "0")), to: dashed(hex.padEnd(32, "f")) };
}

export async function listJobs(ctx: Pick<McpCtx, "admin" | "userId" | "tokenId">, args: ListJobsArgs): Promise<Obj> {
  let q = ctx.admin.from("generations").select(ROW_COLUMNS).eq("user_id", ctx.userId).is("archived_at", null);
  if (!args.include_cleared) q = q.is("dismissed_at", null);
  const statuses = STATUS_FILTER[args.status ?? "all"];
  if (statuses) q = q.in("status", statuses);
  if (args.mode && args.mode !== "any") q = q.eq("mode", args.mode);
  if (args.since) q = q.gte("created_at", new Date(args.since).toISOString());
  if (args.character_id) q = q.eq("character_id", args.character_id.toLowerCase());
  if (args.only_this_token) q = q.eq("params->via->>token", ctx.tokenId);
  if (args.sent === true) q = q.not("params->sent->>at", "is", null);
  else if (args.sent === false) q = q.is("params->sent->>at", null);
  if (args.id_prefix !== undefined) {
    const range = idPrefixRange(args.id_prefix);
    if (!range) throw new McpRefusal("id_prefix is 4–32 hex digits of a job id (dashes allowed), e.g. \"4f3a9c1e\".");
    q = q.gte("id", range.from).lte("id", range.to);
  }
  // as given: created_at carries microseconds — a millisecond copy would skip the jobs between it and the cursor
  if (args.cursor) q = q.lt("created_at", args.cursor);
  const limit = args.limit ?? 20;
  const { data, error } = await q.order("created_at", { ascending: false }).limit(limit);
  if (error) throw new Error(`generations read: ${error.message}`);
  const rows = (data ?? []) as unknown as GenRow[];
  // a full page may have more behind it: the next page starts after this one's last job
  const next = rows.length === limit && rows.length ? rows[rows.length - 1].created_at : null;
  return { jobs: rows.map(args.full ? jobSummary : jobCompact), count: rows.length, ...(next ? { next_cursor: next } : {}) };
}

// ── wait_for_job ─────────────────────────────────────────────────────────────
export const WAIT_MAX_SECONDS = 50;
/** a model run still in flight (wait_for_job's hint) */
export const RUN_WAIT_HINT =
  "Still running — call wait_for_job again (a model run takes seconds to minutes). When done, output_urls holds every output.";
const POLL_MS = 3_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type WaitDeps = {
  reconcile: (admin: SupabaseClient, userId: string, opts: { budgetMs?: number }) => Promise<unknown>;
  pollMs: number;
};
const WAIT_DEPS: WaitDeps = { reconcile: reconcileUserGenerations, pollMs: POLL_MS };

/** One reconcile of this user's rows (the provider asked once — in production the webhook settles rows on its own
 *  meanwhile), then the row re-read every 3 s until it is done / failed or the timeout (≤ 50 s, and never past the
 *  request's deadline) → jobView + elapsed_seconds + timed_out. */
export async function waitForJob(
  ctx: Pick<McpCtx, "admin" | "userId" | "deadlineMs">,
  args: { id: string; timeout_seconds?: number; full?: boolean },
  deps: WaitDeps = WAIT_DEPS,
): Promise<Obj> {
  const started = Date.now();
  const timeoutMs = Math.min(WAIT_MAX_SECONDS, Math.max(1, args.timeout_seconds ?? 30)) * 1000;
  const until = Math.min(started + timeoutMs, ctx.deadlineMs ? ctx.deadlineMs - 5_000 : Infinity);
  let row = await readJobRow(ctx.admin, ctx.userId, args.id);
  if (!TERMINAL.has(row.status)) {
    try {
      await deps.reconcile(ctx.admin, ctx.userId, { budgetMs: Math.max(1_000, Math.min(15_000, (until - Date.now()) / 2)) });
    } catch (e) {
      console.error(`mcp wait_for_job: reconcile failed: ${wordsOf(e)}`); // the polls below still run
    }
    row = await readJobRow(ctx.admin, ctx.userId, args.id);
    while (!TERMINAL.has(row.status) && Date.now() + deps.pollMs <= until) {
      await sleep(deps.pollMs);
      row = await readJobRow(ctx.admin, ctx.userId, args.id);
    }
  }
  const done = TERMINAL.has(row.status);
  const isRun = readRunParams(row.params) !== null;
  return {
    ...(args.full ? jobView(row) : jobCompact(row)),
    elapsed_seconds: Math.round((Date.now() - started) / 100) / 10,
    timed_out: !done,
    ...(done ? {} : { hint: isRun ? RUN_WAIT_HINT : "Still generating — call wait_for_job again (a Wan 3.0 Prime video usually takes a few minutes)." }),
  };
}

// ── the tools' inputs (exported: the golden parses the documented examples against them) ──
/** R1: a job's uuid or a short id (src/lib/mcp/ids.ts) */
const jobIdZ = z.string().trim().min(4).max(64);
const jobFullZ = z
  .boolean()
  .optional()
  .describe("true = everything: the prompt that shipped, settings, references, via, settled_by, a model run's inputs, the whole Job. Default: the compact view.");

export const READ_SHAPES = {
  list_characters: {},
  list_wardrobe: {
    kind: z
      .enum(["outfit", "background", "misc", "all"])
      .default("all")
      .describe('Which library: "outfit" (clothes a character wears), "background" (a new place), "misc" (any other reference — a car, a bag, a second outfit; use as `misc` in write_video_prompt / generate_video), or "all" (default).'),
    folder: z
      .string()
      .max(200)
      .optional()
      .describe(
        'Only this Library folder and its subfolders, e.g. "gym" — under each kind\'s top folder ("gym" = "outfits/gym" for outfits, ' +
          '"props/gym" for misc); a path starting with outfits / backgrounds / props is used as given. Absent or "" = the whole library. ' +
          '`paths` in the answer is the whole tree.',
      ),
    tags: z
      .array(z.string().max(200))
      .max(40)
      .optional()
      .describe('Only items carrying ALL these tags (lowercase, e.g. ["ribbed", "sandals"]). `tag_counts` in the answer lists the tags in use.'),
    any_tags: z.array(z.string().max(200)).max(40).optional().describe("Only items carrying at least ONE of these tags (lowercase)."),
    category: z
      .string()
      .max(60)
      .optional()
      .describe('Only items whose label category is exactly this: "full outfit", "top", "bottom", "swimwear", "dress" or "accessory".'),
    season: z.string().max(60).optional().describe('Only items whose label season list holds this exactly, e.g. "summer".'),
    setting: z.string().max(60).optional().describe('Only items with a label setting containing this text, e.g. "beach" or "street" (matches "street day").'),
    color: z.string().max(60).optional().describe('Only items with a label color containing this text, e.g. "blue" (matches "dark blue").'),
    quality: z.enum(["good", "ok"]).optional().describe('Only items whose label quality is "good" or "ok".'),
    label_folder: z
      .string()
      .max(60)
      .optional()
      .describe('Only items whose LABEL folder word is exactly this (casual, streetwear, lounge, going-out, gym, swim, fall-winter, dress, lingerie) — not the library folder (that is `folder`).'),
    unlabelled: z.boolean().optional().describe("true = only items with no labels yet (to label them with wardrobe_label / wardrobe_label_many)."),
  },
  get_job: {
    id: jobIdZ.describe('The job: its id (list_jobs, a generate answer\'s generationId), 4+ hex of it, the app\'s output id ("5e35/c-005" = item 5 of run 5e35) or a single-output run\'s id ("5e35").'),
    full: jobFullZ,
  },
  list_jobs: {
    status: z
      .enum(["running", "done", "failed", "all"])
      .default("all")
      .describe('"running" = queued or generating, "done" = finished with output, "failed" = ended with an error, "all" (default).'),
    mode: z
      .enum(["video", "swap", "upscale", "carousel", "model", "any"])
      .default("any")
      .describe('"video" = Wan 3.0 Prime videos, "swap" = Qwen character images, "upscale" = upscaled videos, "carousel" = carousel slides (one row per slide; get_carousel groups them), "any" (default).'
        + ' "model" = a model run through run_model (any model from list_models; its `run` says which).'),
    since: z.string().datetime({ offset: true }).optional().describe('Only jobs created at or after this ISO time, e.g. "2026-10-02T00:00:00Z".'),
    limit: z.number().int().min(1).max(100).default(20).describe("How many, newest first: 1–100 (default 20)."),
    character_id: uuid("character_id").optional().describe("Only jobs made with this character (an `id` from list_characters)."),
    include_cleared: z
      .boolean()
      .default(false)
      .describe('Also failed jobs the user cleared from the Studio ("Clear failed"). Default false, like the Studio feed.'),
    only_this_token: z.boolean().default(false).describe("Only jobs made through THIS connection's token (the agent's own work)."),
    full: z.boolean().optional().describe("true = each job's full row (settings, via, references, notes' pairs, a model run's inputs). Default: the compact row."),
    sent: z
      .boolean()
      .optional()
      .describe("true = only jobs marked sent (handed off for posting — mark_sent, or the owner in History); false = only jobs not marked yet. Omit = both."),
    id_prefix: z
      .string()
      .regex(/^[0-9a-fA-F-]{4,36}$/, "id_prefix is 4–36 characters of a job id: hex digits (dashes allowed)")
      .optional()
      .describe('Only jobs whose id starts with this (4–36 characters of the id, hex, dashes allowed — e.g. "4f3a9c1e" from a file name or a note). Combine with the other filters.'),
    cursor: z
      .string()
      .datetime({ offset: true })
      .optional()
      .describe("The next page: pass the previous answer's next_cursor (the created_at of its last job); this page starts after it. Any job can be reached past 100 this way."),
  },
  wait_for_job: {
    id: jobIdZ.describe('The job to wait for: its id, 4+ hex of it, or an output id ("5e35/c-005").'),
    full: jobFullZ,
    timeout_seconds: z
      .number()
      .int()
      .min(1)
      .max(WAIT_MAX_SECONDS)
      .default(30)
      .describe(`How long to wait at most, 1–${WAIT_MAX_SECONDS} s (default 30). A Wan video takes minutes: call again while timed_out is true.`),
  },
  trim_clip: {
    url: z
      .string()
      .min(1)
      .max(2048)
      .describe(`The clip to cut: one of YOUR storage files (${BRAND.storageUrl}/…) — e.g. a url from copy_trending_media. mp4 / mov / webm.`),
    start: z.number().min(0).max(3600).optional().describe("Where the cut starts, in seconds from the clip's beginning (default 0). Decimals allowed, e.g. 3.5."),
    seconds: z
      .number()
      .min(1)
      .max(30)
      .optional()
      .describe("How long the cut is, 1–30 s (default 14 — the most Wan 3.0 Prime takes as a reference clip). Shorter when the clip ends first."),
  },
  reconcile: {},
  presign_upload: {
    filename: z
      .string()
      .min(1)
      .max(255)
      .describe('The local file\'s name, e.g. "gym-clip.mp4" — not kept: the storage path and its extension are chosen by the server (from content_type).'),
    content_type: z
      .string()
      .regex(/^(image|video|audio)\/[A-Za-z0-9.+-]{1,60}$/, "image/*, video/* or audio/*")
      .describe('The file\'s MIME type, one of image/*, video/* or audio/* that storage takes: pictures image/jpeg, image/png, image/webp, image/gif, image/avif, image/heic; videos video/mp4, video/quicktime, video/webm; sound audio/mpeg, audio/wav, audio/mp4 (m4a), audio/ogg, audio/flac, audio/aac (no SVG). The PUT must send exactly this Content-Type — it is signed.'),
    size_bytes: z
      .number()
      .int()
      .min(1)
      .max(PRESIGN_MAX_VIDEO_BYTES)
      .describe(`The file's exact size in bytes (the PUT's Content-Length). At most ${PRESIGN_MAX_IMAGE_BYTES / 1024 / 1024} MB for a picture, ${PRESIGN_MAX_VIDEO_BYTES / 1024 / 1024} MB for a video, ${PRESIGN_MAX_AUDIO_BYTES / 1024 / 1024} MB for audio.`),
    scope: z
      .union([
        z.literal("uploads"),
        z.object({ kind: z.enum(["wardrobe", "backgrounds", "misc"]) }),
        z.object({ kind: z.literal("refs"), character_id: uuid("character_id") }),
      ])
      .optional()
      .describe(
        'Where the file goes: "uploads" (default — clips, pictures and audio to use in a job; audio goes nowhere else); {kind: "wardrobe"} (outfits), ' +
          '{kind: "backgrounds"} or {kind: "misc"} — pictures only, stored in the wardrobe folders (this stores the FILE; ' +
          'save_to_wardrobe adds it to the library); {kind: "refs", character_id} — a picture in that character\'s folder (one of yours).',
      ),
  },
} as const;

// ── registration ─────────────────────────────────────────────────────────────
export function registerRead(server: McpServer, ctx: McpCtx): void {
  server.registerTool(
    "list_characters",
    {
      title: "List characters",
      description:
        "The user's saved characters, newest first. Each has `assets` = EVERY picture of hers by kind: face / body / expressions (versions, one ★ each) and extra " +
        "(any other picture of hers — a full sheet, an angle, a tattoo — each with its label, never a ★) " +
        "(id, url, name, is_default = the ★ one, sort, for_use = what it is for: any · video · image · a model id, label = its short name, " +
        `slot = the reference slot it sits in, 1–18, null = none, nobg_url = its no-background copy, null = none yet). The 18 slots (${SLOT_WORDS}): ${SLOT_RULE}. ` +
        "`default_assets` = the ★ asset id per role. For each role a job uses the picture whose for_use is the consuming model (an id or its " +
        "family), else the one tagged with the model's kind (video / image), else the ★ default — a ref_assets pick always wins. " +
        "`default_outfit` (worn unless you pick another outfit or none), and its notes / extra / settings. " +
        "`has_face: false` means the character cannot be used until the user adds a face picture. " +
        "To use another picture, pass its id in `ref_assets` ({face?, body?, expressions?}) to write_video_prompt / generate_video / generate_image: " +
        "each slot is a position that takes ANY picture of hers (her \"Full sheet\" extra as the face). generate_image's character_extras sends her extras by id, " +
        "with their labels (only when named, never by default). " +
        "notes / extra = what a job's blank notes / extra fall back to.",
      inputSchema: READ_SHAPES.list_characters,
      annotations: { readOnlyHint: true },
    },
    async () =>
      answer("list_characters", async () => {
        const list = await listCharactersForUser(ctx.admin, ctx.userId);
        return { characters: list.map(characterView), count: list.length };
      }),
  );

  server.registerTool(
    "list_wardrobe",
    {
      title: "List wardrobe",
      description:
        "The user's wardrobe library: outfits, backgrounds and misc references, each {id, kind, folder, name, url, labels, tags} " +
        "(+ unlabelled: true when it has no labels yet; made_by \"agent\" when the agent put it in), ordered by folder then the user's order. " +
        "The Library is one tree whose top folders are the kinds — outfits / backgrounds / props: `paths` is every folder path (e.g. " +
        "\"outfits/gym\", \"props/cars\"), `folders` the same per kind, `agent_folders` the ones the agent made; `tag_counts` = the 50 most used tags (with counts) in this kind / folder, before the label filters. " +
        "The label filters (tags, any_tags, category, season, setting, color, quality, label_folder, unlabelled) all must " +
        "hold. Use an outfit's id as outfit_id, a background's id as background_id, and a misc item's url (+ a short label you write) in `misc`. " +
        "Label items with wardrobe_label / wardrobe_label_many.",
      inputSchema: READ_SHAPES.list_wardrobe,
      annotations: { readOnlyHint: true },
    },
    async (args) =>
      answer("list_wardrobe", async () => {
        const kind = args.kind === "all" ? undefined : args.kind;
        const folder = normalizeFolder(args.folder ?? "");
        if (folder === null) throw new McpRefusal('That folder path is not valid: names separated by "/", no "..".');
        const filters: WardrobeFilters = {
          tags: args.tags,
          anyTags: args.any_tags,
          category: args.category,
          season: args.season,
          setting: args.setting,
          color: args.color,
          quality: args.quality,
          labelFolder: args.label_folder,
          unlabelled: args.unlabelled,
        };
        const filtering = Object.values(filters).some((v) => (Array.isArray(v) ? v.length > 0 : v !== undefined && v !== "" && v !== false));
        const all = await listWardrobeForUser(ctx.admin, ctx.userId, kind);
        // E3 (phase-ap): the folder asked is read under each item's kind's top folder ("gym" → "outfits/gym" / "props/gym")
        const inFolder = (it: WardrobeItem) => {
          if (!folder) return true;
          const p = libraryPath(it.kind, folder);
          return it.folder === p || it.folder.startsWith(`${p}/`);
        };
        const scope = all.filter(inFolder);
        // the label filters run in SQL where they can (wardrobeServer's WardrobeFilters): a second read, then the folder
        const narrowed = filtering ? await listWardrobeForUser(ctx.admin, ctx.userId, kind, filters) : null;
        const items = narrowed ? narrowed.filter(inFolder) : scope;
        // the folders that hold nothing yet (wardrobe_folders: the owner's empty ones, the agent's) — best-effort: the tree
        // of the pictures still answers without them
        let rows: WardrobeFolderRow[] = [];
        try {
          rows = await listWardrobeFolders(ctx.admin, ctx.userId);
        } catch {
          rows = [];
        }
        const underKind = (k: (typeof WARDROBE_KINDS)[number]) => (p: string) => topKindOf(p) === k;
        const folders = Object.fromEntries(
          WARDROBE_KINDS.filter((k) => !kind || k === kind).map((k) => [
            k,
            folderTree(all.filter((i) => i.kind === k), rows.map((r) => r.path).filter(underKind(k))),
          ]),
        );
        const paths = folderTree(all, rows.map((r) => r.path));
        const agentFolders = rows.filter((r) => r.made_by === "agent").map((r) => r.path);
        return {
          items: items.map(wardrobeView),
          count: items.length,
          paths,
          folders,
          ...(agentFolders.length ? { agent_folders: agentFolders } : {}),
          tag_counts: tagCounts(scope),
        };
      }),
  );

  server.registerTool(
    "get_job",
    {
      title: "Get job",
      description:
        "One job (a video, image, upscale, carousel slide or model run). id = its uuid, 4+ hex of it, an output id (\"5e35/c-005\") or a " +
        "single-output run's id. Compact by default: {id, short_id, status (queued | running | done | failed), kind, model, label, " +
        "output_urls (every output, in order), poster (a video's still), cost (key_usd = the owner's key; analysis_usd / prompt_usd = " +
        "Gemini; swap_usd = the GPU — all on the owner's own keys), error, character_id, created_at, completed_at, sent ({at, by, name} | null), note, " +
        "workflow_run {run_id, item_index}}. full: true adds the prompt that shipped, settings, references, via, settled_by, notes' " +
        "pairs, a swap's raw_urls, a model run's inputs and the whole Job. Status is as stored: reconcile (or wait_for_job) asks the " +
        "provider for news. Free, reads only.",
      inputSchema: READ_SHAPES.get_job,
      annotations: { readOnlyHint: true },
    },
    async (args) =>
      answer("get_job", async () => {
        const row = await readJobRow(ctx.admin, ctx.userId, args.id);
        return args.full ? jobView(row) : jobCompact(row);
      }),
  );

  server.registerTool(
    "list_jobs",
    {
      title: "List jobs",
      description:
        "The owner's jobs, newest first — the Feed's items (archived ones never; failed ones the owner cleared only with include_cleared). " +
        "Each, compact: {id, short_id, status, kind, model, label, output_urls, poster, cost, error, character_id, created_at, " +
        "completed_at, sent, note, workflow_run {run_id, item_index} (the run it belongs to — the Feed groups by it), carousel {id, idx, of, " +
        "style, n, slide} for a slide}; full: true = the full row (settings, via, references, notes' pairs, a model run's inputs). " +
        "Filters: status, mode, since, character_id, sent, id_prefix; a full page answers next_cursor (pass it as cursor). Free, reads only.",
      inputSchema: READ_SHAPES.list_jobs,
      annotations: { readOnlyHint: true },
    },
    async (args) => answer("list_jobs", () => listJobs(ctx, args)),
  );

  server.registerTool(
    "wait_for_job",
    {
      title: "Wait for job",
      description:
        "Wait for a job to finish: asks the providers once for news on the user's running jobs (reconcile), then re-reads the job " +
        `every 3 s until it is done or failed, or timeout_seconds (≤ ${WAIT_MAX_SECONDS}) pass. Answers like get_job (compact; full: true ` +
        "for everything) + elapsed_seconds + timed_out. A Wan video takes a few minutes; timed_out true = still going (call again to " +
        "keep waiting). A model run takes seconds to minutes. Free.",
      inputSchema: READ_SHAPES.wait_for_job,
      annotations: { readOnlyHint: true },
    },
    async (args) => answer("wait_for_job", () => waitForJob(ctx, args)),
  );

  server.registerTool(
    "trim_clip",
    {
      title: "Trim clip",
      description:
        "Cut a part of one of the user's clips into a NEW mp4 on their storage (the original is kept); free, no AI call. Wan 3.0 Prime takes " +
        "at most 14 s of reference clip: trim longer clips before write_video_prompt / generate_video. Answers {url, seconds, width, " +
        "height} — `seconds` is the cut's measured length (shorter than asked when the clip ends first).",
      inputSchema: READ_SHAPES.trim_clip,
    },
    async (args) =>
      answer("trim_clip", async () => {
        const read = readVideoTrimBody(args);
        if (!read.ok) {
          throw new McpRefusal(
            read.error === "The clip must be one of your uploaded files."
              ? `${read.error} Copy a trending item first with copy_trending_media and trim its url.`
              : read.error,
          );
        }
        const out = await trimClip({ userId: ctx.userId, ownerIds: ownerSetOf(ctx), url: read.url, start: read.start, seconds: read.seconds, requireVideo: true });
        return { url: out.url, seconds: out.seconds, width: out.width, height: out.height, start: read.start };
      }),
  );

  server.registerTool(
    "reconcile",
    {
      title: "Reconcile",
      description:
        "Check the user's queued / running jobs (videos and images) for news and settle the finished ones — " +
        "the same sweep the Studio runs. Safe to call any time; stops after ≈ 20 s (the rest waits for the next call). " +
        "Answers counts: {generations: {checked, completed, failed, skipped}}.",
      inputSchema: READ_SHAPES.reconcile,
    },
    async () =>
      answer("reconcile", async () => {
        const generations = await reconcileUserGenerations(ctx.admin, ctx.userId);
        // the user's due workflow runs advance too (docs/WORKFLOWS.md §4 EC — the fallback without pg_cron; 2026-10-07);
        // a dynamic import, never a failure of the sweep
        let workflows: { runs: number; settled: number; started: number } | null = null;
        try {
          const { advanceDueRuns } = await import("@/lib/workflows/tick");
          workflows = await advanceDueRuns(ctx.admin, { userId: ctx.userId, budgetMs: 20_000, source: "mcp" });
        } catch (e) {
          console.error(`mcp reconcile: workflow runs not advanced: ${wordsOf(e)}`);
        }
        // the key appears only when a run was touched (the answer stays { generations } otherwise — the read golden's F)
        return workflows && workflows.runs > 0 ? { generations, workflows } : { generations };
      }),
  );

  server.registerTool(
    "presign_upload",
    {
      title: "Presign upload",
      description:
        "ONLY for a local client that holds the file on its own disk (Claude Code on the owner's machine): get a signed URL to PUT " +
        "one picture, clip or audio file straight onto the user's storage. The web chat (claude.ai) cannot use it — it has no file to send. " +
        `Answers {upload_url, public_url, expires_in_seconds (${PRESIGN_EXPIRES_S}), method, headers, how}: PUT the file bytes to ` +
        "upload_url with exactly that Content-Type and Content-Length, then use public_url (e.g. as clip_url, or in misc). " +
        "A file over 14 s needs trim_clip on public_url before a video job. " +
        "Audio (audio/*, ≤ 50 MB — e.g. a voice track for a lipsync model) goes to uploads, for run_model's file inputs.",
      inputSchema: READ_SHAPES.presign_upload,
    },
    async (args) =>
      answer("presign_upload", async () => {
        const scope =
          args.scope === undefined || args.scope === "uploads"
            ? args.scope
            : args.scope.kind === "refs"
              ? { kind: "refs" as const, characterId: args.scope.character_id }
              : { kind: args.scope.kind };
        const p = await presignUpload(ctx.admin, ctx.userId, {
          filename: args.filename,
          contentType: args.content_type,
          sizeBytes: args.size_bytes,
          scope,
        });
        return {
          upload_url: p.uploadUrl,
          public_url: p.publicUrl,
          expires_in_seconds: PRESIGN_EXPIRES_S,
          method: "PUT",
          headers: { "Content-Type": p.contentType, "Content-Length": String(p.sizeBytes) },
          how: "PUT the file bytes to upload_url with exactly this Content-Type and Content-Length; then use public_url.",
        };
      }),
  );
}
