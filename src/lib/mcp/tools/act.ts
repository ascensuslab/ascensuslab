// MCP act tools (opus5-changes/2026-10-02-mcp/PLAN.md, slice act): generate_video, generate_image, upscale_video,
// save_to_wardrobe. They call the SAME server cores as the Studio's routes (startWanJob / startSwapJob /
// startUpscaleJob — never our own HTTP), as the token's user, with the token's guard.
//
// THE ORDER, every paid tool (rule: no write and no spend before the guard):
//   1. reads only — the job / source checks (refusals in words, nothing written), the Atlas key (no_atlas_key),
//      the duplicate check (below);
//   2. ctx.guard.assertSlot() then ctx.guard.assertCanSpend(estimate) — a refusal ends the call here;
//   3. only then anything that writes or spends: generate_video's trim (a new file in uploads/) and Gemini's
//      analysis (≈ $0.01, the app's key), then the start core, whose generations row is the first DB write.
//      Every row it writes carries ctx.guard.stamp() in params (params.via — what the guard sums).
// Duplicates (the same clip + character, or canvas + character, sent twice — a client that timed out and
// retried): the row id is a claim derived from (kind, user, source, character, a 2-minute bucket); the current
// and the previous bucket's ids are read first (a live or finished row → { skipped: true }, nothing sent); a
// twin racing past that read loses at the generations primary key (the start cores answer 409 → skipped).
// A failed row frees the claim (that attempt runs under a fresh id). `allow_repeat: true` skips the claim
// (deliberate variations). Residual gap: generate_video inserts its row only after the analysis (≈ 20–60 s), so
// a retry in the NEXT bucket that arrives before the first call's insert is not caught (a claims table would
// close it — named in NOTES). upscale_video needs none of this: startUpscaleJob has its own per-source claim.
//
// generate_video never takes a prompt (Daniel, 2026-10-02): the agent gives notes; the analysis (Gemini, Prompt
// enhance) ALWAYS runs here, its answer is merged into the job (mergeAnalysis, as the Studio does) and the
// prompt is composed server-side from the owner's templates by startWanJob; params.analysisUsd records Gemini.
// `note` (2026-10-06, docs/MCP.md "Sent + notes"): generate_video and upscale_video take why the job is made — it
// rides beside the stamp in extraParams (params.note, src/lib/jobNotes.ts noteParams) and History shows it.

import { derivedColumnsOf, withLineOnly } from "@/lib/wardrobeDescribe";
import { createHash, randomUUID } from "node:crypto";
import { join } from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getActiveAtlasKey } from "@/lib/atlasKeyStore";
import { NO_ATLAS_KEY_WORDS, NO_OPENROUTER_KEY_WORDS, NO_RUNPOD_KEY_WORDS, noKeyWords } from "@/lib/mcp/keyWords";
import { getActiveProviderKey, getRunpodAuth } from "@/lib/providerKeyStore";
import { answer } from "@/lib/mcp/tools/read";
import { releasing } from "@/lib/mcp/guard";
import { McpRefusal, type McpCtx } from "@/lib/mcp/types";
import { buildWanJob, isUserFile, wanJobFields } from "@/lib/mcp/wanJobBuild";
import { estSwapUsd, estUpscaleUsd, estWanUsd, UPSCALE_RESOLUTIONS, WAN_USD_PER_SECOND, type UpscaleResolution } from "@/lib/pricing";
import { SWAP_DEFAULTS, SWAP_LIMITS } from "@/lib/swapGraph";
import { SWAP_TASK_MAX } from "@/lib/swapPrompt";
import { parseRefAssets, resolveSwapSlots } from "@/lib/swapSlots";
import { MAX_SWAP_EXTRAS, startSwapJob, type StartSwapInput, type StartSwapResult } from "@/lib/swapStart";
import { trimClip } from "@/lib/trimServer";
import {
  readUpscaleBody, resolveUpscaleSource, startUpscaleJob, UPSCALE_MAX_SECONDS,
  type StartUpscaleResult, type UpscaleBody,
} from "@/lib/upscaleStart";
import { runAnalysis, type WanMediaLoader } from "@/lib/wan/analyze";
import { CLIP_MAX_SECONDS, mergeAnalysis, uploads } from "@/lib/wan/compose";
import {
  downloadOwnMedia, dropTempDir, makeTempDir, MAX_CLIP_BYTES, prepClipFileForLlm, prepImageForLlm, probeClipSeconds,
} from "@/lib/wan/media";
import { clipIsTooLong, clipTooLong, readWanJob } from "@/lib/wan/request";
import { WAN_RATIOS, WAN_RESOLUTIONS, wanAutoDuration, wanSettings } from "@/lib/wan/settings";
import { picUrl, type WanAnalyzeResult, type WanJob, type WanRatio, type WanResolution, type WanSettingsInput } from "@/lib/wan/types";
import { libraryPath, normalizeFolder, topKindOf, WARDROBE_FOLDER_ERROR, type WardrobeKind } from "@/lib/wardrobe";
import { LABELS_INPUT, TAGS_INPUT } from "@/lib/mcp/tools/manage";
import { noteInput } from "@/lib/mcp/tools/notes";
import { noteParams } from "@/lib/jobNotes";
import { ownerSetOf } from "@/lib/storageOwners";
import { actorOf } from "@/lib/team";
import {
  WARDROBE_COLS, checkLibraryPicture, ensureAgentFolder, readWardrobeLabels, toWardrobeItem, wardrobeDbError, writeWardrobeLabels,
} from "@/lib/wardrobeServer";
import { startWanJob, type StartWanInput, type StartWanResult } from "@/lib/wanStart";

type Obj = Record<string, unknown>;

// ── the estimates (what the guard is asked for; pure) ───────────────────────────────────────────────
/** Gemini's analysis per video (the app's LLM key) — the plan's ≈ $0.01 */
export const ANALYZE_EST_USD = 0.01;
/** Gemini writing a swap prompt (the one-click path) — rides on the row as params.promptMeta.usd */
export const SWAP_PROMPT_EST_USD = 0.01;
/** the longest video "auto" can make: the clip's length rounded, and a clip is at most 14 s (wanAutoDuration) */
export const WAN_AUTO_MAX_SECONDS = wanAutoDuration(CLIP_MAX_SECONDS);
const r6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** A video's estimate: Atlas's price × the length (auto = budgeted at its longest, 14 s) + the analysis. */
export function estimateVideoUsd(s: { resolution: WanResolution; duration?: number | "auto" }): number {
  const seconds = typeof s.duration === "number" ? s.duration : WAN_AUTO_MAX_SECONDS;
  return r6(estWanUsd(seconds, s.resolution) + ANALYZE_EST_USD);
}
/** An image's estimate: the swap's per-image price × the batch (estSwapUsd) + the prompt writer. */
export function estimateImageUsd(s: { steps?: number; batch?: number }): number {
  return r6(estSwapUsd(s.steps ?? SWAP_DEFAULTS.steps, s.batch ?? SWAP_DEFAULTS.batch) + SWAP_PROMPT_EST_USD);
}
/** An upscale's estimate: $0.003 × the source's seconds — unknown (an uploaded file) = the longest taken, 60 s. */
export function estimateUpscaleUsd(seconds: number | null, resolution: UpscaleResolution): number {
  return r6(estUpscaleUsd(seconds !== null && seconds > 0 ? seconds : UPSCALE_MAX_SECONDS, resolution));
}

/** upscale_video without a resolution (E3): the options, from the same list the schema takes. */
export const UPSCALE_RESOLUTION_WORDS =
  `Not sent: upscale_video needs a resolution — ${UPSCALE_RESOLUTIONS.map((r) => `"${r}"`).join(" or ")} (60 fps, $0.003 per second of ` +
  "video either way). There is no default: pass resolution and call again.";

// ── the duplicate claim (pure) ─────────────────────────────────────────────────────────────────────
export const CLAIM_BUCKET_MS = 120_000;
/** A UUID (version 8, RFC 9562) from sha256 of the parts and the time bucket: the same call in the same bucket
 *  → the same generations row id, so the primary key refuses the twin. */
export function claimId(parts: readonly string[], bucket: number): string {
  const h = createHash("sha256").update(["mcp-claim-v1", ...parts, String(bucket)].join("\n")).digest("hex");
  const variant = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
/** This call's claim id and the previous bucket's (read together: a duplicate across a bucket edge). */
export function claimIds(parts: readonly string[], nowMs: number): { current: string; previous: string } {
  const b = Math.floor(nowMs / CLAIM_BUCKET_MS);
  return { current: claimId(parts, b), previous: claimId(parts, b - 1) };
}
type ClaimRow = { id: string; status: string; created_at: string };
/** What the claim read says: a live or finished row → skip (nothing is sent); else the id this attempt runs
 *  under — the claim, or a fresh id when the claim's row failed (that attempt is over and billed nothing). */
export function claimDecision(
  rows: readonly ClaimRow[],
  ids: { current: string; previous: string },
  fresh: () => string,
): { skip: ClaimRow } | { id: string } {
  const live = rows.find((r) => r.status !== "failed");
  if (live) return { skip: live };
  return rows.some((r) => r.id === ids.current) ? { id: fresh() } : { id: ids.current };
}

// ── generate_video's trim (pure) ───────────────────────────────────────────────────────────────────
export type TrimAsk = { start?: number; seconds?: number };
/** The cut to make before the job is built: an explicit `trim` always (start 0, 14 s by default); no `trim`
 *  and a clip over Wan's 14 s → its first 14 s (the Studio's on-drop cut); else none. */
export function trimPlan(clipSeconds: number, trim?: TrimAsk | null): { start: number; seconds: number } | null {
  if (trim) return { start: trim.start ?? 0, seconds: trim.seconds ?? CLIP_MAX_SECONDS };
  return clipIsTooLong(clipSeconds) ? { start: 0, seconds: CLIP_MAX_SECONDS } : null;
}

// ── the cores, injectable (the golden runs fakes; the server passes nothing) ─────────────────────────
/** The guard's stamp, merged into params by the start cores (glue: StartWanInput / StartSwapInput /
 *  startUpscaleJob's input gain `extraParams`). */
export type Stamped = { extraParams?: Obj };
export type PreparedClip = {
  /** the job with its clip — the trimmed copy when one was cut */
  job: WanJob;
  seconds: number;
  trimmed: { from: string; url: string; start: number; seconds: number } | null;
  result: WanAnalyzeResult;
};
export type ActDeps = {
  startWanJob: (admin: SupabaseClient, userId: string, input: StartWanInput & Stamped) => Promise<StartWanResult>;
  startSwapJob: (admin: SupabaseClient, userId: string, input: StartSwapInput & Stamped) => Promise<StartSwapResult>;
  startUpscaleJob: (
    admin: SupabaseClient,
    userId: string,
    /** OF1: `ownerIds` = the account's owner-id set the source is checked against (storageOwners) */
    input: { body: UpscaleBody; deadlineMs?: number; ownerIds?: readonly string[] } & Stamped,
  ) => Promise<StartUpscaleResult>;
  /** measure → trim (when trimPlan says so) → the 30 s rule → Gemini's analysis */
  prepareAndAnalyze: (a: {
    userId: string;
    /** OF1: the account's owner-id set the trim's source is checked against (storageOwners); absent = [userId] */
    ownerIds?: readonly string[];
    job: WanJob;
    trim?: TrimAsk | null;
    settings: WanSettingsInput;
    deadline: number;
    /** PK1: the owner's own OpenRouter key (the analysis) */
    llmKey: string;
  }) => Promise<PreparedClip>;
  now: () => number;
  freshId: () => string;
};

/** The clip measured (and cut when needed), the job checked against Wan's 30 s, then Gemini's analysis — the
 *  /api/video/analyze core on a temp copy (always removed). Spends: the trim's new file and ≈ $0.01 Gemini. */
async function prepareAndAnalyze(a: Parameters<ActDeps["prepareAndAnalyze"]>[0]): Promise<PreparedClip> {
  let tmp: string | null = null;
  try {
    tmp = await makeTempDir();
    const dir = tmp;
    let url = picUrl(a.job.clip);
    let path = join(dir, "clip");
    await downloadOwnMedia(url, path, MAX_CLIP_BYTES, "The clip");
    let seconds = await probeClipSeconds(path);
    let trimmed: PreparedClip["trimmed"] = null;
    const plan = trimPlan(seconds, a.trim);
    if (plan) {
      const out = await trimClip({ userId: a.userId, ...(a.ownerIds ? { ownerIds: a.ownerIds } : {}), url, start: plan.start, seconds: plan.seconds, requireVideo: true });
      trimmed = { from: url, url: out.url, start: plan.start, seconds: out.seconds };
      url = out.url;
      path = join(dir, "trimmed");
      await downloadOwnMedia(url, path, MAX_CLIP_BYTES, "The trimmed clip");
      seconds = await probeClipSeconds(path);
    }
    if (clipIsTooLong(seconds)) throw new McpRefusal(`${clipTooLong(seconds)} (Pass trim: {start, seconds} of at most ${CLIP_MAX_SECONDS} s.)`);
    wanSettings(a.settings, seconds); // the 30 s rule (clip + video) — a WanJobError's words, before Gemini is paid
    const job: WanJob = { ...a.job, clip: { url } };
    const clipPath = path;
    const media: WanMediaLoader = (it) => (it.kind === "video" ? prepClipFileForLlm(clipPath, dir) : prepImageForLlm(it.src, it.what));
    const result = await runAnalysis(job, seconds, { media, deadline: a.deadline, key: a.llmKey });
    return { job, seconds, trimmed, result };
  } finally {
    await dropTempDir(tmp);
  }
}

const DEFAULTS: ActDeps = {
  startWanJob,
  startSwapJob,
  startUpscaleJob,
  prepareAndAnalyze,
  now: () => Date.now(),
  freshId: () => randomUUID(),
};

/** startWanJob needs this much of the request after the analysis (download, probe, uploads, submit). */
const SUBMIT_RESERVE_MS = 90_000;
/** ctx.deadlineMs absent: the route's own budget (maxDuration 300 less a margin) */
const DEFAULT_BUDGET_MS = 280_000;

// ── shared reads ───────────────────────────────────────────────────────────────────────────────────
async function activeKey(ctx: McpCtx) {
  const active = await getActiveAtlasKey(ctx.admin, ctx.userId);
  if (!active) throw new McpRefusal(NO_ATLAS_KEY_WORDS);
  return active;
}

/** PK1: the owner's own OpenRouter key — the analysis runs on it (no_openrouter_key before anything is spent). */
async function activeLlmKey(ctx: McpCtx): Promise<string> {
  const k = await getActiveProviderKey(ctx.admin, ctx.userId, "openrouter");
  if (!k) throw new McpRefusal(NO_OPENROUTER_KEY_WORDS);
  return k.key;
}

async function readClaim(ctx: McpCtx, ids: { current: string; previous: string }): Promise<ClaimRow[]> {
  const { data, error } = await ctx.admin
    .from("generations")
    .select("id, status, created_at")
    .eq("user_id", ctx.userId)
    .in("id", [ids.current, ids.previous]);
  if (error) throw new Error(`generations read (duplicate check): ${error.message}`);
  return (data ?? []) as ClaimRow[];
}

const skipped = (row: { id: string; status?: string }, what: string): Obj => ({
  skipped: true,
  id: row.id,
  generationId: row.id,
  ...(row.status ? { status: row.status } : {}),
  reason: `The same ${what} was sent moments ago (generation ${row.id}${row.status ? `, ${row.status}` : ""}); nothing new was sent. `
    + "Follow that one with get_job; pass allow_repeat: true for a deliberate second version.",
});

/** The guard, both checks, before anything is written or spent. */
async function guard(ctx: McpCtx, estUsd: number, what: string): Promise<void> {
  await ctx.guard.assertSlot();
  await ctx.guard.assertCanSpend(estUsd, what);
}

const refusedWith = (r: { error: string; generationId?: string }, lead = "Not sent"): McpRefusal =>
  new McpRefusal(`${lead}: ${r.error}${r.generationId ? ` (generation ${r.generationId} — see get_job)` : ""}`);

// ── the input schemas ──────────────────────────────────────────────────────────────────────────────
const WAN_RES = WAN_RESOLUTIONS as unknown as [WanResolution, ...WanResolution[]];
const WAN_RAT = WAN_RATIOS as unknown as [WanRatio, ...WanRatio[]];
const UP_RES = UPSCALE_RESOLUTIONS as unknown as [UpscaleResolution, ...UpscaleResolution[]];
const price = (r: WanResolution) => `${r} $${WAN_USD_PER_SECOND[r]}/s`;
const allowRepeat = z
  .boolean()
  .optional()
  .describe("true = send even if the same source + character went out in the last ~2 minutes (a deliberate second version). Default false: a repeat is answered { skipped: true } with the first one's id.");

const videoShape = {
  ...wanJobFields,
  resolution: z
    .enum(WAN_RES)
    .describe(`The video's resolution — required, your call: ${WAN_RESOLUTIONS.map(price).join(", ")} of video on the owner's key.`),
  duration: z
    .union([z.literal("auto"), z.number().int().min(2).max(30)])
    .optional()
    .describe(`Seconds of video, 2–30, or "auto" (default) = the clip's length rounded. Clip + video ≤ 30 s. The budget check prices "auto" at ${WAN_AUTO_MAX_SECONDS} s.`),
  ratio: z.enum(WAN_RAT).optional().describe("The frame: \"adaptive\" (default) keeps the clip's shape; else 9:16, 16:9, 1:1, 4:3, 3:4."),
  audio: z.boolean().optional().describe("false = a silent video; default true keeps the clip's sound."),
  trim: z
    .object({
      start: z.number().min(0).optional().describe("Where the cut starts, in seconds from the clip's start (default 0)."),
      seconds: z.number().min(1).max(CLIP_MAX_SECONDS).optional().describe(`How much to keep, 1–${CLIP_MAX_SECONDS} s (default ${CLIP_MAX_SECONDS}).`),
    })
    .optional()
    .describe(
      `Cut the clip first (a new copy in your uploads; the original stays). Without trim, a clip over ${CLIP_MAX_SECONDS} s is cut to its first ${CLIP_MAX_SECONDS} s automatically.`,
    ),
  allow_repeat: allowRepeat,
  dry_run: z
    .boolean()
    .optional()
    .describe("true = check only (free): the job's pictures in @ order, the estimate and any blockers — no analysis, nothing sent."),
  note: noteInput("Unlike the `notes` input, the prompt writer never reads it."),
};

const imageShape = {
  character_id: z.string().describe("The character who goes onto the photo: an id (UUID) from list_characters. Her face is required; her ★ body and expressions go unless ref_assets leaves them out."),
  canvas_url: z
    .string()
    .describe("The photo to edit — one of YOUR files on our storage: a trending photo after copy_trending_media, an upload, a frame you made. Its pose and scene stay; the person becomes the character."),
  task: z
    .string()
    .describe(`Short notes for the prompt writer (Gemini writes the prompt; you do not): what to change or keep, e.g. "keep the beach, she wears the red dress". May be "". At most ${SWAP_TASK_MAX.toLocaleString("en-US")} characters.`),
  outfit_id: z.string().nullable().optional().describe("A wardrobe outfit (list_wardrobe kind \"outfit\") she wears instead of the photo's clothes; omit / null = the photo's clothes."),
  extra_urls: z
    .array(z.string())
    .optional()
    .describe(`Up to ${MAX_SWAP_EXTRAS} extra reference pictures after the outfit — your own files on our storage.`),
  ref_assets: z
    .object({
      face: z.string().optional(),
      body: z.string().nullable().optional(),
      expressions: z.string().nullable().optional(),
    })
    .optional()
    .describe(
      "The three slots, each a POSITION that takes any picture of THIS character (list_characters → assets: a face, a body, an expression sheet or one of her extras — e.g. her \"Full sheet\" extra in face). " +
        "face: required (Qwen 2.1's head swap is built on it) — omit = her ★ face. body / expressions: omit = her ★ one, null = not sent. " +
        "What goes is numbered <image2>… in the fixed order face, body, expressions, the outfit, her extras, the extras — no gaps; at most 10 pictures with the photo. " +
        "A slot holding a picture of another kind is said so to the prompt writer (\"here her Full sheet; use the face on it\").",
    ),
  character_extras: z
    .array(z.string())
    .optional()
    .describe(`Her extras to send (ids of her extra pictures: list_characters → assets.extra), each with its label, after the outfit and before extra_urls; at most ${MAX_SWAP_EXTRAS} with extra_urls.`),
  steps: z
    .number()
    .int()
    .min(SWAP_LIMITS.steps.min)
    .max(SWAP_LIMITS.steps.max)
    .optional()
    .describe(`Sampling steps (default ${SWAP_DEFAULTS.steps}): ≈ $0.043/image at 40, $0.054 at 60, $0.064 at 80 (the app's own GPU).`),
  batch: z
    .number()
    .int()
    .min(SWAP_LIMITS.batch.min)
    .max(SWAP_LIMITS.batch.max)
    .optional()
    .describe(`Images from one prompt + seed, ${SWAP_LIMITS.batch.min}–${SWAP_LIMITS.batch.max} (default ${SWAP_DEFAULTS.batch}); each costs the same.`),
  seed: z.number().int().min(0).max(2 ** 32 - 1).optional().describe("Omit = a random seed (the answer says which ran)."),
  allow_repeat: allowRepeat,
};

const upscaleShape = {
  source_id: z.string().optional().describe("A finished video of yours to upscale: its generation id (get_job / list_jobs). Send this OR url."),
  url: z.string().optional().describe("Or a video file in your own folders on our storage (≤ 60 s). Send this OR source_id."),
  // E3 (docs/HAIRLINE_2026-10.md §5.5 (13)): required in WORDS — left out, the tool answers UPSCALE_RESOLUTION_WORDS (the
  // options listed) instead of a schema error the agent reads as a crash
  resolution: z
    .enum(UP_RES)
    .optional()
    .describe(`Required: ${UPSCALE_RESOLUTIONS.join(" or ")}, 60 fps (BytePlus on the owner's key): $0.003 per second of video either way. There is no default — say which.`),
  note: noteInput(),
};

const wardrobeShape = {
  url: z
    .string()
    .describe("The picture to keep: one of YOUR files on our storage (e.g. a finished generate_image output from get_job → output_urls). The file is not copied — the item points at it."),
  kind: z.enum(["outfit", "background", "misc"]).describe("outfit (→ outfit_id), background (→ background_id) or misc (→ misc[].url of generate_video)."),
  folder: z
    .string()
    .optional()
    .describe(
      "A Library folder (names separated by /). The kinds are the top folders — outfit → \"outfits\", background → \"backgrounds\", " +
        "misc → \"props\" — so \"gym\" with kind outfit files it in \"outfits/gym\"; a path that starts with one of those words is used as " +
        "given. Omit = the kind's top folder. A folder that does not exist yet is made (marked as the agent's).",
    ),
  name: z.string().optional().describe("A display name, ≤ 200 characters."),
  labels: LABELS_INPUT.optional().describe(
    `${LABELS_INPUT.description} Optional: the new item lands labelled in this one call (an item already saved gets them merged in, as wardrobe_label mode merge).`,
  ),
  tags: TAGS_INPUT.optional(),
};

/** The guard's stamp on the row (glue: the start cores spread `extraParams` into params). */
const stampOf = (ctx: McpCtx): Obj => ctx.guard.stamp();
const deadlineOf = (ctx: McpCtx, now: number): number => ctx.deadlineMs ?? now + DEFAULT_BUDGET_MS;

// ── the tools ──────────────────────────────────────────────────────────────────────────────────────
export function registerAct(server: McpServer, ctx: McpCtx, deps: Partial<ActDeps> = {}): void {
  const d: ActDeps = { ...DEFAULTS, ...deps };
  /** answer() + the guard's claims closed when the call ends (phase-aw, Hairline E3 — guard.ts releasing) */
  const paid = releasing(ctx.guard, answer);

  server.registerTool(
    "generate_video",
    {
      title: "Generate a Wan 3.0 Prime video",
      description:
        "Replace the person in a clip with one of the owner's characters (Wan 3.0 Prime on the owner's key). "
        + "The prompt is written by the Gemini analysis from the owner's templates and your notes / extra (this tool takes no prompt; "
        + "run_workflow builtin:video with its prompt input and the analysis off sends a prompt as written). "
        + "The server checks the job (blockers come back in words, nothing sent), checks the budget and in-flight limit, cuts an over-long clip, "
        + "runs the Gemini analysis (Gemini watches the clip, ≈ $0.01), composes the prompt and submits. Takes ≈ 30–90 s; the video itself renders for minutes: "
        + "follow it with reconcile + get_job (or wait_for_job). To use a picture you made with generate_image, pass its URL in misc or ref_assets. "
        + "ref_assets takes the picture per slot (any of hers — her full-sheet extra may be the face); her extras go in misc with their labels (run_workflow builtin:video takes them by id on the character entry: `extras`). "
        + "write_video_prompt previews the prompt without sending. "
        + "One clip per call; run_workflow builtin:video with items runs several (one per clip, up to 8 at once). "
        + "A client timeout while this runs does NOT cancel it: the job goes on (list_jobs / get_job show it).",
      inputSchema: videoShape,
      annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async (args) =>
      paid("generate_video", async () => {
        const started = d.now();
        const deadline = deadlineOf(ctx, started);
        // ── 1. reads only ── (OF1: the files checked against the account's owner-id set — storageOwners)
        const build = await buildWanJob(ctx.admin, ctx.userId, {
          clip_url: args.clip_url,
          character_id: args.character_id,
          ...(args.outfit_id !== undefined ? { outfit_id: args.outfit_id } : {}),
          ...(args.background_id !== undefined ? { background_id: args.background_id } : {}),
          ...(args.misc ? { misc: args.misc } : {}),
          ...(args.notes !== undefined ? { notes: args.notes } : {}),
          ...(args.extra !== undefined ? { extra: args.extra } : {}),
          ...(args.ref_assets ? { ref_assets: args.ref_assets } : {}),
        }, ownerSetOf(ctx));
        const settings: WanSettingsInput = {
          resolution: args.resolution,
          duration: args.duration ?? "auto",
          ratio: args.ratio ?? "adaptive",
          ...(args.audio !== undefined ? { audio: args.audio } : {}),
        };
        const estimate = estimateVideoUsd({ resolution: args.resolution, duration: args.duration });
        if (args.dry_run) {
          const key = build.blockers.length ? null : await getActiveAtlasKey(ctx.admin, ctx.userId);
          const llm = build.blockers.length ? null : await getActiveProviderKey(ctx.admin, ctx.userId, "openrouter");
          return {
            dry_run: true,
            ready: !build.blockers.length && !!key && !!llm,
            ...(build.blockers.length || llm ? {} : { missing: NO_OPENROUTER_KEY_WORDS }),
            blockers: build.blockers,
            ...(build.blockers.length ? {} : { key: key ? { name: key.name, last4: key.last4 } : null }),
            characterId: build.characterId || null,
            job: build.job,
            pictures: uploads(build.job).map((u) => ({ token: u.token, role: u.role, url: u.url, ...(u.label ? { label: u.label } : {}) })),
            settings,
            estimate_usd: estimate,
            note: "Nothing was analyzed or sent. A real call runs the Gemini analysis (Gemini watches the clip, ≈ $0.01) then submits.",
          };
        }
        if (build.blockers.length) {
          throw new McpRefusal(`Not sent — fix these first:\n- ${build.blockers.join("\n- ")}`);
        }
        const { key, ...keyInfo } = await activeKey(ctx);
        const llmKey = await activeLlmKey(ctx);
        let id = d.freshId();
        if (!args.allow_repeat) {
          const ids = claimIds(["video", ctx.userId, args.clip_url.trim(), build.characterId], started);
          const decided = claimDecision(await readClaim(ctx, ids), ids, d.freshId);
          if ("skip" in decided) return skipped(decided.skip, "clip + character");
          id = decided.id;
        }

        // ── 2. the guard ──
        await guard(ctx, estimate, "video");

        // ── 3. the trim, the analysis (spends), then the start core (the first DB write) ──
        const prepared = await d.prepareAndAnalyze({
          userId: ctx.userId,
          ownerIds: ownerSetOf(ctx),
          job: build.job,
          trim: args.trim ?? null,
          settings,
          deadline: Math.max(started + 30_000, deadline - SUBMIT_RESERVE_MS),
          llmKey,
        });
        const merged: WanJob = { ...prepared.job };
        const problems = mergeAnalysis(merged, prepared.result);
        const read = readWanJob(merged);
        if (!read.ok) throw new McpRefusal(`Not sent: ${read.error}`);
        const startedJob = await d.startWanJob(ctx.admin, ctx.userId, {
          id,
          job: read.job,
          settings,
          analysisUsd: prepared.result.usd,
          analysis: prepared.result,
          characterId: build.characterId,
          key,
          keyInfo,
          deadlineMs: deadline,
          // E1 (2026-10-12): the pictures the job carries → params.references (get_job shows them)
          extraParams: { ...stampOf(ctx), ...noteParams(args.note), ...(Object.keys(build.references ?? {}).length ? { references: build.references } : {}) },
        });
        if (!startedJob.ok) {
          if (startedJob.status === 409 && !args.allow_repeat) return skipped({ id }, "clip + character");
          throw refusedWith(startedJob, startedJob.error === "character not found" ? "Not sent (the character was deleted meanwhile)" : "Not sent");
        }
        return {
          id: startedJob.generationId,
          generationId: startedJob.generationId,
          jobRef: startedJob.jobRef,
          prompt: startedJob.prompt,
          settings: startedJob.settings,
          usd: startedJob.usd,
          analysisUsd: prepared.result.usd,
          problems,
          clip: { url: picUrl(read.job.clip), seconds: prepared.seconds, ...(prepared.trimmed ? { trimmed: prepared.trimmed } : {}) },
          next: "Rendering (minutes). reconcile, then get_job(id) — or wait_for_job(id).",
        };
      }),
  );

  server.registerTool(
    "generate_image",
    {
      title: "Generate a Qwen 2.1 image (swap)",
      description:
        "Put one of the owner's characters into a photo (Qwen 2.1 BFS full-body swap on the app's own GPU): the photo's pose and scene stay, "
        + "the person becomes the character. You give notes; Gemini writes the prompt. Checks first (words, nothing sent), then the budget + in-flight guard, "
        + "then the row goes in and Gemini writes the prompt (≈ 20–30 s) before the GPU renders (≈ 2–3 min warm). "
        + "The answer's id: reconcile + get_job(id) — when completed, its images are the graded outputs. Use one as a generate_video reference "
        + "(misc[].url or ref_assets), or keep it with save_to_wardrobe.",
      inputSchema: imageShape,
      annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async (args) =>
      paid("generate_image", async () => {
        const started = d.now();
        const deadline = deadlineOf(ctx, started);
        // ── 1. reads only ──
        if (!isUserFile(args.canvas_url.trim(), ownerSetOf(ctx))) {
          throw new McpRefusal("Not sent: canvas_url must be one of your own files on our storage (copy a trending photo with copy_trending_media first).");
        }
        const extras = args.extra_urls ?? [];
        const foreign = extras.flatMap((u, i) => (isUserFile(u.trim(), ownerSetOf(ctx)) ? [] : [i + 1]));
        if (foreign.length) throw new McpRefusal(`Not sent: extra_urls ${foreign.join(", ")} must be your own files on our storage.`);
        const refAssets = parseRefAssets(args.ref_assets);
        if (refAssets === false) throw new McpRefusal("Not sent: ref_assets must be {face?, body?, expressions?} picture ids of hers (null = not sent).");
        const herExtras = (args.character_extras ?? []).map((x) => x.trim()).filter(Boolean);
        const slots = await resolveSwapSlots(ctx.admin, ctx.userId, {
          characterId: args.character_id,
          canvasUrl: args.canvas_url.trim(),
          outfitId: args.outfit_id ?? null,
          extraUrls: extras.map((u) => u.trim()),
          ...(refAssets ? { refAssets } : {}),
          ...(herExtras.length ? { extraAssets: herExtras } : {}),
        });
        if (!slots.ok) throw new McpRefusal(`Not sent: ${slots.error}`);
        const characterId = slots.value.character.id;
        let id = d.freshId();
        if (!args.allow_repeat) {
          const ids = claimIds(["image", ctx.userId, args.canvas_url.trim(), characterId], started);
          const decided = claimDecision(await readClaim(ctx, ids), ids, d.freshId);
          if ("skip" in decided) return skipped(decided.skip, "photo + character");
          id = decided.id;
        }

        await activeLlmKey(ctx); // PK1: the prompt writer runs on the owner's own OpenRouter key — refused before the guard
        // PK1: the swap runs on the owner's own RunPod key + endpoint — refused before the guard
        if (!(await getRunpodAuth(ctx.admin, ctx.userId, "qwen21-bfs"))) throw new McpRefusal(NO_RUNPOD_KEY_WORDS);

        // ── 2. the guard ──
        await guard(ctx, estimateImageUsd({ steps: args.steps, batch: args.batch }), "image");

        // ── 3. the start core: row first, Gemini, RunPod ──
        const swap = await d.startSwapJob(ctx.admin, ctx.userId, {
          id,
          characterId,
          canvasUrl: args.canvas_url.trim(),
          task: args.task,
          ...(args.seed !== undefined ? { seed: args.seed } : {}),
          ...(args.batch !== undefined ? { batch: args.batch } : {}),
          ...(args.steps !== undefined ? { steps: args.steps } : {}),
          outfitId: args.outfit_id ?? null,
          ...(extras.length ? { extraUrls: extras.map((u) => u.trim()) } : {}),
          ...(refAssets ? { refAssets } : {}),
          ...(herExtras.length ? { extraAssets: herExtras } : {}),
          deadlineMs: Math.max(30_000, deadline - d.now()), // startSwapJob's is relative: ms from its start
          extraParams: stampOf(ctx),
        });
        if (!swap.ok) {
          if (swap.status === 409 && !args.allow_repeat && swap.error === "that swap was already sent") return skipped({ id }, "photo + character");
          if (swap.status === 428) throw new McpRefusal(noKeyWords(swap.error)); // a key went between the reads
          throw refusedWith(swap);
        }
        return {
          id: swap.generationId,
          generationId: swap.generationId,
          jobRef: swap.jobRef,
          seed: swap.seed,
          usd: swap.usd,
          next: "Rendering on the owner's GPU account (≈ 2–3 min warm). reconcile, then get_job(id): when completed, images = the graded outputs.",
        };
      }),
  );

  server.registerTool(
    "upscale_video",
    {
      title: "Upscale a video",
      description:
        "Upscale a finished video (or a video file of yours) to 720p or 1080p at 60 fps — BytePlus on the owner's key, $0.003 per second. "
        + "Checks first (words), then the guard, then the row and the submit. The same video already upscaling to that resolution is refused. "
        + "Follow it with reconcile + get_job(id).",
      inputSchema: upscaleShape,
      annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async (args) =>
      paid("upscale_video", async () => {
        const started = d.now();
        // ── 0. the resolution is the agent's call, never a default (E3) ──
        if (!args.resolution) throw new McpRefusal(UPSCALE_RESOLUTION_WORDS);
        const resolution = args.resolution;
        // ── 1. reads only ──
        const body = readUpscaleBody({ resolution, sourceId: args.source_id, url: args.url });
        if (!body.ok) throw new McpRefusal(`Not sent: ${body.error}`);
        await activeKey(ctx);
        const src = await resolveUpscaleSource(ctx.admin, ctx.userId, body.body, ownerSetOf(ctx));
        if (!src.ok) throw new McpRefusal(`Not sent: ${src.error}`);
        const seconds = src.source.sourceId ? await knownSeconds(ctx, src.source.sourceId) : null;

        // ── 2. the guard ──
        await guard(ctx, estimateUpscaleUsd(seconds, resolution), "upscale");

        // ── 3. the start core ──
        const up = await d.startUpscaleJob(ctx.admin, ctx.userId, {
          body: body.body,
          ownerIds: ownerSetOf(ctx),
          deadlineMs: deadlineOf(ctx, started),
          extraParams: { ...stampOf(ctx), ...noteParams(args.note) },
        });
        if (!up.ok) throw refusedWith(up);
        return {
          id: up.generationId,
          generationId: up.generationId,
          jobRef: up.jobRef,
          usd: up.usd,
          seconds: up.seconds,
          job: up.job as unknown as Obj,
          next: "Upscaling (a few minutes). reconcile, then get_job(id).",
        };
      }),
  );

  server.registerTool(
    "save_to_wardrobe",
    {
      title: "Keep a picture in the wardrobe",
      description:
        "Add one of your own pictures (e.g. a finished generate_image output) to the owner's wardrobe as an outfit, a background or a Misc reference, "
        + "so later videos can use it (outfit_id / background_id / misc). Free; the file is not copied. The same picture saved twice returns the first item. "
        + "Optional labels + tags (lowercase) label it in the same call (see wardrobe_label for the shape). "
        + "The picture is checked first, from the file itself: JPEG, PNG or WebP and at least 240 × 240 px — else it is refused in words "
        + "(nothing is converted or upscaled). The item is marked as the agent's (made_by \"agent\").",
      inputSchema: wardrobeShape,
      annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => answer("save_to_wardrobe", async () => saveToWardrobe(ctx, args)),
  );
}

/** The source row's length in seconds when it says so (a Wan video's settings.duration, an upscale's source
 *  length), else null (the estimate then takes the longest a source may be). */
async function knownSeconds(ctx: McpCtx, sourceId: string): Promise<number | null> {
  const { data, error } = await ctx.admin
    .from("generations")
    .select("duration:params->settings->duration, sourceSeconds:params->upscale->sourceSeconds")
    .eq("id", sourceId)
    .eq("user_id", ctx.userId)
    .maybeSingle();
  if (error || !data) return null;
  const row = data as { duration?: unknown; sourceSeconds?: unknown };
  for (const v of [row.duration, row.sourceSeconds]) if (typeof v === "number" && Number.isFinite(v) && v > 0) return v;
  return null;
}

// ── save_to_wardrobe ───────────────────────────────────────────────────────────────────────────────
const PICTURE_RE = /\.(jpe?g|png|webp|avif|gif|heic)$/i;
const MAX_ITEM_NAME = 200;

/** One wardrobe row for this user pointing at one of their own pictures (the file stays where it is). The
 *  /api/wardrobe POST's insert (sort = last in its folder), but its URL rule is the server's own-file rule
 *  (Daniel, 2026-10-02: a generated picture is kept as is) instead of "under wardrobe/<user>/". */
export async function saveToWardrobe(
  ctx: Pick<McpCtx, "admin" | "userId" | "ownerIds" | "actorId" | "actorColumns">,
  args: { url: string; kind: WardrobeKind; folder?: string; name?: string; labels?: Record<string, unknown>; tags?: string[] },
): Promise<Obj> {
  const url = args.url.trim();
  if (!isUserFile(url, ownerSetOf(ctx))) throw new McpRefusal("Not saved: the url must be one of your own files on our storage.");
  if (!PICTURE_RE.test(new URL(url).pathname)) throw new McpRefusal("Not saved: only pictures (jpg, png, webp, avif, gif, heic) go in the wardrobe.");
  const given = args.folder === undefined ? "" : normalizeFolder(args.folder);
  if (given === null) throw new McpRefusal(`Not saved: ${WARDROBE_FOLDER_ERROR}`);
  // E3 (phase-ap): the kinds are the Library's top folders — "gym" + outfit = "outfits/gym"; a full path stays as given
  const folder = libraryPath(args.kind, given);
  const kind = topKindOf(folder) ?? args.kind;
  const name = (args.name ?? "").trim().slice(0, MAX_ITEM_NAME) || null;
  // labels (2026-10-03): checked before any read or write; absent → the row's defaults ({} / [])
  const labelling = args.labels !== undefined || args.tags !== undefined;
  const fresh = labelling ? readWardrobeLabels({ labels: {}, tags: [] }, { labels: args.labels, tags: args.tags, mode: "set" }) : null;
  if (fresh && "error" in fresh) throw new McpRefusal(`Not saved: ${fresh.error}`);

  const { data: had, error: hadErr } = await ctx.admin
    .from("wardrobe_items")
    .select(WARDROBE_COLS)
    .eq("user_id", ctx.userId)
    .eq("kind", kind)
    .eq("url", url)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (hadErr) throw wardrobeDbError(hadErr);
  if (had) {
    const item = toWardrobeItem(had);
    if (!labelling) return { item: withLineOnly(item), existed: true, use: howToUse(kind) };
    const next = readWardrobeLabels(item, { labels: args.labels, tags: args.tags, mode: "merge" });
    if ("error" in next) throw new McpRefusal(`Not labelled (the picture was already saved): ${next.error}`);
    const now = await writeWardrobeLabels(ctx.admin, ctx.userId, item.id, next);
    return { item: withLineOnly(now ?? item), existed: true, labelled: !!now, use: howToUse(kind) };
  }

  // E3 pre-flight (docs/HAIRLINE_2026-10.md §5.5 (10)): read from the file — JPEG / PNG / WebP, ≥ 240 × 240 px — before
  // anything is written; never converted or upscaled for the caller
  const pic = await checkLibraryPicture(url);
  if (!pic.ok) throw new McpRefusal(`Not saved: ${pic.error}`);
  // E3: a folder the agent creates gets its own row (made_by agent — the Library tree's sparkle)
  const newFolder = await ensureAgentFolder(ctx.admin, ctx.userId, folder);

  const { data: last, error: sortErr } = await ctx.admin
    .from("wardrobe_items")
    .select("sort")
    .eq("user_id", ctx.userId)
    .eq("kind", kind)
    .eq("folder", folder)
    .order("sort", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (sortErr) throw wardrobeDbError(sortErr);
  const sort = last ? (Number((last as { sort: unknown }).sort) || 0) + 1 : 0;
  const { data, error } = await ctx.admin
    .from("wardrobe_items")
    .insert({
      user_id: ctx.userId,
      kind,
      folder,
      url,
      name,
      width: pic.width,
      height: pic.height,
      sort,
      made_by: "agent", // E3 (phase-ap): the agent put it in
      // WD1 (2026-11-06, Fable glue): uploaded_by = the token's person (team.ts actorOf — nothing before phase-by)
      ...(actorOf(ctx) ? { uploaded_by: actorOf(ctx) } : {}),
      // AN1 (2026-10-29): an outfit saved WITH labels gets its derived line in the same insert (free, no model call)
      ...(fresh && !("error" in fresh) ? { labels: fresh.labels, tags: fresh.tags, labelled_at: new Date().toISOString(), ...derivedColumnsOf(kind, fresh.labels, new Date().toISOString()) } : {}),
    })
    .select(WARDROBE_COLS)
    .single();
  if (error) throw wardrobeDbError(error);
  // AN1 (2026-10-29): nothing is described after the save; the answer's item carries `description` only when its labels
  // gave a line (withLineOnly)
  return { item: withLineOnly(toWardrobeItem(data)), saved: true, ...(newFolder ? { new_folder: folder } : {}), use: howToUse(kind) };
}

const howToUse = (kind: WardrobeKind): string =>
  kind === "outfit" ? "generate_video outfit_id = item.id" : kind === "background" ? "generate_video background_id = item.id" : "generate_video misc: [{ url: item.url, label }]";
