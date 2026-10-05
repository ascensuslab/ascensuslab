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
//   reconcile   reconcileUserGenerations + reconcileUserDescribes (the /api/reconcile core, this user only)
//   presign     presignUpload (src/lib/mcp/presign.ts — /api/upload/presign's rules, the route's core being inline):
//               a signed PUT to R2 for a LOCAL client (Claude Code) that holds the file; the web chat cannot use it
// Also the answer helpers the other read-slice modules (trending.ts, prompt.ts) share: a result is JSON in a text
// block + structuredContent; a refusal is isError with words — never a stack trace, never a key.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { CHARACTER_ROLES, defaultAsset, type CharacterWithAssets } from "@/lib/characters";
import { listCharactersForUser, readUuid } from "@/lib/charactersServer";
import { reconcileUserDescribes } from "@/lib/describes";
import { reconcileUserGenerations } from "@/lib/generations";
import { readCarouselParams } from "@/lib/carousel/types";
import { ROW_COLUMNS, isVideoJob, readUpscaleParams, rowToJob, type GenRow } from "@/lib/jobs";
import { PRESIGN_EXPIRES_S, PRESIGN_MAX_IMAGE_BYTES, PRESIGN_MAX_VIDEO_BYTES, presignUpload } from "@/lib/mcp/presign";
import { McpRefusal, type McpCtx } from "@/lib/mcp/types";
import { estSwapUsd } from "@/lib/pricing";
import { readVideoTrimBody, trimClip } from "@/lib/trimServer";
import { folderTree, itemsIn, normalizeFolder, WARDROBE_KINDS, type WardrobeItem } from "@/lib/wardrobe";
import { listWardrobeForUser, tagCounts, type WardrobeFilters } from "@/lib/wardrobeServer";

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

// ── characters ───────────────────────────────────────────────────────────────
/** A character as the agent sees it: `assets` = every picture version per role (sort order, the ★ default
 *  flagged), `default_assets` = the asset id a job uses per role when none is picked (defaultAsset: the ★ one, else
 *  the first), its default outfit, its notes / extra instruction / video settings (a job's blank notes / extra
 *  take the character's). */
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
        width: a.width,
        height: a.height,
      })),
    ]),
  );
  const uses = Object.fromEntries(CHARACTER_ROLES.map((role) => [role, defaultAsset(c, role)?.id ?? null]));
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
const STATUS_WORD: Record<string, string> = { pending: "queued", processing: "running", completed: "done", failed: "failed" };
const TERMINAL = new Set(["completed", "failed"]);
const posNum = (v: unknown): number | null => {
  const n = Number(v);
  return v !== null && v !== undefined && v !== "" && Number.isFinite(n) && n >= 0 ? n : null;
};
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

/** A generations row → what the agent reads about it (get_job / wait_for_job): the feed's Job (rowToJob) plus the
 *  output URLs (a swap row's GRADED images; its raw decodes apart), the prompt that shipped, the settings, the
 *  cost, who settled it and which token made it. `full` adds the whole Job (with its params). */
export function jobView(row: GenRow, full = true): Obj {
  const job = rowToJob(row);
  const p: Obj = isObj(row.params) ? row.params : {};
  const swapP = isObj(p.swap) ? p.swap : null;
  const swap = row.mode === "swap" || swapP !== null;
  const up = readUpscaleParams(p);
  const kind = swap ? "image" : isVideoJob(job) || p.wan === true ? "video" : "image";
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
    atlas_usd: posNum(p.atlasUsd),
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
    model: row.model ?? null,
    created_at: row.created_at,
    completed_at: row.completed_at ?? null,
    error: row.error,
    output_urls: job.images ?? [],
    ...(swap ? { raw_urls: job.rawImages ?? [] } : {}),
    // a Wan row's `prompt` column is its label ("[video] …"); what shipped is params.prompt. A swap row's column IS the prompt.
    prompt: kind === "video" ? str(p.prompt) : row.prompt || null,
    ...(p.promptEdited === true ? { prompt_edited: true } : {}),
    label: kind === "video" ? row.prompt : null,
    settings,
    cost,
    character_id: row.character_id ?? null,
    settled_by: str(p.settledBy),
    settled_at: str(p.settledAt),
    via,
    ...(bulk ? { bulk } : {}),
    ...(carousel ? { carousel } : {}),
    job_ref: row.provider_job_id,
  };
  if (full) out.job = job;
  return out;
}

/** list_jobs' row: jobView without the shipped prompt and the whole Job (a list of 20 full prompts is too much to read). */
export function jobSummary(row: GenRow): Obj {
  const v = jobView(row, false);
  delete v.prompt;
  return v;
}

async function readJobRow(admin: SupabaseClient, userId: string, id: string): Promise<GenRow> {
  const gid = readUuid(id);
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
  mode?: "video" | "swap" | "upscale" | "carousel" | "any";
  since?: string;
  limit?: number;
  character_id?: string;
  include_cleared?: boolean;
  only_this_token?: boolean;
};

export async function listJobs(ctx: Pick<McpCtx, "admin" | "userId" | "tokenId">, args: ListJobsArgs): Promise<Obj> {
  let q = ctx.admin.from("generations").select(ROW_COLUMNS).eq("user_id", ctx.userId).is("archived_at", null);
  if (!args.include_cleared) q = q.is("dismissed_at", null);
  const statuses = STATUS_FILTER[args.status ?? "all"];
  if (statuses) q = q.in("status", statuses);
  if (args.mode && args.mode !== "any") q = q.eq("mode", args.mode);
  if (args.since) q = q.gte("created_at", new Date(args.since).toISOString());
  if (args.character_id) q = q.eq("character_id", args.character_id.toLowerCase());
  if (args.only_this_token) q = q.eq("params->via->>token", ctx.tokenId);
  const { data, error } = await q.order("created_at", { ascending: false }).limit(args.limit ?? 20);
  if (error) throw new Error(`generations read: ${error.message}`);
  const rows = (data ?? []) as unknown as GenRow[];
  return { jobs: rows.map(jobSummary), count: rows.length };
}

// ── wait_for_job ─────────────────────────────────────────────────────────────
export const WAIT_MAX_SECONDS = 50;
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
  args: { id: string; timeout_seconds?: number },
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
  return {
    ...jobView(row),
    elapsed_seconds: Math.round((Date.now() - started) / 100) / 10,
    timed_out: !done,
    ...(done ? {} : { hint: "Still generating — call wait_for_job again (a Wan 3.0 video usually takes a few minutes)." }),
  };
}

// ── the tools' inputs (exported: the golden parses the documented examples against them) ──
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
      .describe('Only this folder and its subfolders, e.g. "gym" or "anna/dresses". Absent or "" = the whole library. `folders` in the answer lists every folder path.'),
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
    id: uuid("id").describe("The job's id: `id` from list_jobs, or `generationId` from generate_video / generate_image / upscale_video."),
  },
  list_jobs: {
    status: z
      .enum(["running", "done", "failed", "all"])
      .default("all")
      .describe('"running" = queued or generating, "done" = finished with output, "failed" = ended with an error, "all" (default).'),
    mode: z
      .enum(["video", "swap", "upscale", "carousel", "any"])
      .default("any")
      .describe('"video" = Wan 3.0 videos, "swap" = Qwen character images, "upscale" = upscaled videos, "carousel" = carousel slides (one row per slide; get_carousel groups them), "any" (default).'),
    since: z.string().datetime({ offset: true }).optional().describe('Only jobs created at or after this ISO time, e.g. "2026-10-02T00:00:00Z".'),
    limit: z.number().int().min(1).max(100).default(20).describe("How many, newest first: 1–100 (default 20)."),
    character_id: uuid("character_id").optional().describe("Only jobs made with this character (an `id` from list_characters)."),
    include_cleared: z
      .boolean()
      .default(false)
      .describe('Also failed jobs the user cleared from the Studio ("Clear failed"). Default false, like the Studio feed.'),
    only_this_token: z.boolean().default(false).describe("Only jobs made through THIS connection's token (the agent's own work)."),
  },
  wait_for_job: {
    id: uuid("id").describe("The job to wait for (generationId from a generate answer, or a list_jobs id)."),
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
      .describe("The clip to cut: one of YOUR storage files (https://storage.realstagram.ai/…) — e.g. a url from copy_trending_media. mp4 / mov / webm."),
    start: z.number().min(0).max(3600).optional().describe("Where the cut starts, in seconds from the clip's beginning (default 0). Decimals allowed, e.g. 3.5."),
    seconds: z
      .number()
      .min(1)
      .max(30)
      .optional()
      .describe("How long the cut is, 1–30 s (default 14 — the most Wan 3.0 takes as a reference clip). Shorter when the clip ends first."),
  },
  reconcile: {},
  presign_upload: {
    filename: z
      .string()
      .min(1)
      .max(255)
      .describe('The local file\'s name, e.g. "gym-clip.mp4" — only its extension is kept (the storage path is chosen by the server).'),
    content_type: z
      .string()
      .regex(/^(image|video)\/[A-Za-z0-9.+-]{1,60}$/, "image/* or video/*")
      .describe('The file\'s MIME type: image/* or video/*, e.g. "video/mp4", "image/jpeg". The PUT must send exactly this Content-Type.'),
    size_bytes: z
      .number()
      .int()
      .min(1)
      .max(PRESIGN_MAX_VIDEO_BYTES)
      .describe(`The file's exact size in bytes (the PUT's Content-Length). At most ${PRESIGN_MAX_IMAGE_BYTES / 1024 / 1024} MB for a picture, ${PRESIGN_MAX_VIDEO_BYTES / 1024 / 1024} MB for a video.`),
    scope: z
      .union([
        z.literal("uploads"),
        z.object({ kind: z.enum(["wardrobe", "backgrounds", "misc"]) }),
        z.object({ kind: z.literal("refs"), character_id: uuid("character_id") }),
      ])
      .optional()
      .describe(
        'Where the file goes: "uploads" (default — clips and pictures to use in a job); {kind: "wardrobe"} (outfits), ' +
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
        "The user's saved characters, newest first. Each has `assets` = EVERY version of its face / body / expressions pictures " +
        "(id, url, name, is_default = the ★ one, sort), `default_assets` = the asset id a job uses per role when you pick none, " +
        "`default_outfit` (worn unless you pick another outfit or none), and its notes / extra / settings. " +
        "`has_face: false` means the character cannot be used until the user adds a face picture. " +
        "To use another version, pass its id in `ref_assets` ({face?, body?, expressions?}) to write_video_prompt / generate_video. " +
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
        "(+ unlabelled: true when it has no labels yet), ordered by folder then the user's order. `folders` lists every folder path per kind " +
        "(e.g. \"gym\", \"anna/dresses\"); `tag_counts` = the 50 most used tags (with counts) in this kind / folder, before the label filters — " +
        "reuse that vocabulary. The label filters (tags, any_tags, category, season, setting, color, quality, label_folder, unlabelled) all must " +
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
        const scope = folder ? itemsIn(all, folder, true) : all;
        // the label filters run in SQL where they can (wardrobeServer's WardrobeFilters): a second read, then the folder
        const narrowed = filtering ? await listWardrobeForUser(ctx.admin, ctx.userId, kind, filters) : null;
        const items = narrowed ? (folder ? itemsIn(narrowed, folder, true) : narrowed) : scope;
        const folders = Object.fromEntries(
          WARDROBE_KINDS.filter((k) => !kind || k === kind).map((k) => [k, folderTree(all.filter((i) => i.kind === k))]),
        );
        return { items: items.map(wardrobeView), count: items.length, folders, tag_counts: tagCounts(scope) };
      }),
  );

  server.registerTool(
    "get_job",
    {
      title: "Get job",
      description:
        "One job (a video, image or upscale) by id: status (queued | running | done | failed), output_urls (the video, or a swap's " +
        "graded images; raw_urls = a swap's un-graded versions), the prompt that shipped, settings, cost (atlas_usd = the user's " +
        "Atlas key; analysis_usd / prompt_usd = Gemini; swap_usd = RunPod), error, settled_by, via (the token that made it). " +
        "Status is as stored: call reconcile first (or use wait_for_job) to ask the provider for news.",
      inputSchema: READ_SHAPES.get_job,
      annotations: { readOnlyHint: true },
    },
    async (args) => answer("get_job", async () => jobView(await readJobRow(ctx.admin, ctx.userId, args.id))),
  );

  server.registerTool(
    "list_jobs",
    {
      title: "List jobs",
      description:
        "The user's jobs, newest first, as the Studio feed shows them (archived ones never; failed ones the user cleared only with " +
        "include_cleared). Each: id, status, kind, output_urls, settings, cost, error, character_id, via — no prompt (get_job has it). " +
        "A carousel slide (mode \"carousel\") also carries carousel {id, idx, of, style, n, slide}: list_carousels / get_carousel show the whole group.",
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
        `every 3 s until it is done or failed, or timeout_seconds (≤ ${WAIT_MAX_SECONDS}) pass. Answers like get_job + elapsed_seconds + ` +
        "timed_out. A Wan video takes a few minutes: while timed_out is true, call it again.",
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
        "Cut a part of one of the user's clips into a NEW mp4 on their storage (the original is kept); free, no AI call. Wan 3.0 takes " +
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
        const out = await trimClip({ userId: ctx.userId, url: read.url, start: read.start, seconds: read.seconds, requireVideo: true });
        return { url: out.url, seconds: out.seconds, width: out.width, height: out.height, start: read.start };
      }),
  );

  server.registerTool(
    "reconcile",
    {
      title: "Reconcile",
      description:
        "Ask the providers (Atlas for videos, RunPod for images) about the user's queued / running jobs and settle the finished ones — " +
        "the same sweep the Studio runs. Safe to call any time; stops after ≈ 20 s (the rest waits for the next call). " +
        "Answers counts: {generations: {checked, completed, failed, skipped}, describes}.",
      inputSchema: READ_SHAPES.reconcile,
    },
    async () =>
      answer("reconcile", async () => {
        const [generations, describes] = await Promise.all([
          reconcileUserGenerations(ctx.admin, ctx.userId),
          reconcileUserDescribes(ctx.admin, ctx.userId).catch(() => null),
        ]);
        return { generations, describes };
      }),
  );

  server.registerTool(
    "presign_upload",
    {
      title: "Presign upload",
      description:
        "ONLY for a local client that holds the file on its own disk (Claude Code on the owner's machine): get a signed URL to PUT " +
        "one picture or clip straight onto the user's storage. The web chat (claude.ai) cannot use it — it has no file to send. " +
        `Answers {upload_url, public_url, expires_in_seconds (${PRESIGN_EXPIRES_S}), method, headers, how}: PUT the file bytes to ` +
        "upload_url with exactly that Content-Type and Content-Length, then use public_url (e.g. as clip_url, or in misc). " +
        "A file over 14 s needs trim_clip on public_url before a video job.",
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
