// AG1 (2026-12-16 — the owner: "instead of using atlas also i could be using the app right too … it would just as fast
// as the api mcp of atlas"): the connector's RUN tools. A run is the Studio's own run, through the run route's one order
// (app/api/workflows/_lib/handlers.ts runDefinitionFor / runSystemFor → startRun: the values checked, the price quoted
// on the account's own key, 428 when a key is missing, a member's daily cap, the row, the worker woken) — so it is a try
// of the Studio like a Generate pressed there (params.source "studio" + params.studio: the page as it was for it, in the
// session open on the page when the page said which — lib/studio/live.ts `session`), in History and the Feed, and its
// result is mirrored to our storage as every run's is.
//   run      engine = a catalog model id: prompt (the @img1 / @vid1 tags written the model's way at send time —
//            studio/tags.ts), pictures (files in order, each into the field that takes its kind — the Studio's
//            buildStudioInputs), settings by name over the Studio's defaults (sentSettings: "Like picture 1" sizes read
//            from the first picture's header). engine = tool:cutout: SAM 3's cut-out. The custom engines come in AG2
//            (appEngines.ts runs). dry_run: the price and what the model would get — no run, nothing spent (a Trending file is
//            copied to our storage as a drop in the Studio does: once, reused after).
//            tries = separate runs of the same request (as calling run again; the Studio's Tries went 2026-12-17, TR1). wait_seconds: wait for the result in the same call.
//   get_run  one run: its status, steps, cost, output files (and, with show, the pictures / a video's frames);
//            wait_seconds = re-read every 3 s until it is over (each read nudges a live run, as the Studio's open does).
// THE TOKEN'S GUARD (guard.ts): the run route's gate (RunStartMeta.gate, last before the row) takes a slot and the
// quoted price atomically (claim_spend) and stamps params.via (the token, the claim) — the row covers the claim, and
// each paid step of the run claims under the token as it starts (claimForWorkflowStep). A dry run claims nothing.
// SERVER ONLY.

import { randomUUID } from "node:crypto";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getModel } from "@/lib/models/catalog";
import type { CatalogModel, FieldSpec } from "@/lib/models/types";
import { modelDefinition } from "@/lib/workflows/oneStep";
import { isTerminalRun, type RunView } from "@/lib/workflows/types";
import { placeMedia } from "@/lib/blueprints/model";
import { initialValues, inputsOf } from "@/components/models/modelsView";
import { panelOf } from "@/components/playground/modelPageView";
import { buildStudioInputs } from "@/lib/studio/studioInputs";
import { normalizeTags, toModelPrompt } from "@/lib/studio/tags";
import { SMART_DURATION, autoDurationOf, fittingSettings, sentSettings, studioDefaults, studioNoteOf, studioStarts, type StudioPic, type StudioStamp, type StudioValue } from "@/lib/studio/play";
import { videoSeconds } from "@/lib/mcp/studioMedia";
import { readLive } from "@/lib/studio/liveStore";
import { studioHref } from "@/lib/studio/studioHref";
import { CUTOUT, toolStampOf } from "@/lib/studio/helperTools";
import { SAM_CUTOUT_MODEL } from "@/lib/studio/samCutout";
import { probePicture } from "@/lib/picturePreflight";
import { BRAND } from "@/lib/brand";
import { headR2, R2_PUBLIC } from "@/lib/r2";
import { appEngineOf } from "@/lib/mcp/appEngines";
import { CONFIRM_TTL_MIN, checkConfirm, confirmCodeOf, confirmRefusal, type ConfirmRequest } from "@/lib/mcp/confirm";
import { QWEN21_ENGINE, qwen21Body, qwen21PicsOf } from "@/lib/studio/qwen21Engine";
import { QWEN21_DEFAULT_STEPS, QWEN21_NAME, QWEN21_STEP_CHOICES } from "@/lib/qwen21/constants";
import { CHARACTER_ARG, characterRef, cut, jsonText, previewOf, resolveFiles, type Content, type UsedFile } from "@/lib/mcp/appMedia";
import { finalsOf, stepsOf } from "@/lib/mcp/appRecipe";
import { runFromOf } from "@/lib/feedRunRows";
import { isSlotRefusal, releaseClaims } from "@/lib/mcp/guard";
import { McpRefusal, type McpCtx } from "@/lib/mcp/types";
import type { RunStartMeta } from "@/app/api/workflows/_lib/handlers";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** the most a call waits for a result (the route's request ends at 280 s; a client gives up sooner) */
export const WAIT_MAX_S = 50;
const WAIT_STEP_MS = 3_000;
const TRIES_MAX = 4;
const FILES_MAX = 14;
const SHOW_MAX = 4;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** the run route's deps for this token: its account and person (never a session cookie), the service client */
export function routeDepsOf(ctx: McpCtx) {
  return {
    requireUser: async () => ({ id: ctx.userId, actorId: ctx.actorId ?? ctx.userId, role: ctx.role ?? "owner", ...(ctx.actorColumns !== undefined ? { actorColumns: ctx.actorColumns } : {}) }),
    admin: () => ctx.admin,
  };
}

/** the run route's gate: the token's slot + the quoted price, claimed at once; the guard's stamp goes on the run */
export function tokenGate(ctx: McpCtx, what: string, told?: Told): NonNullable<RunStartMeta["gate"]> {
  return async (est) => {
    try {
      await ctx.guard.assertSlot();
      await ctx.guard.assertCanSpend(est.usd, what);
    } catch (e) {
      if (e instanceof McpRefusal) return { refuse: e.message, status: isSlotRefusal(e.message) ? 429 : 402 };
      throw e;
    }
    const { none: _none, ...kept } = told ?? {};
    void _none;
    return { params: { via: { ...ctx.guard.stamp().via, ...kept } } };
  };
}
/** AO3: what the connector's run was told besides the request — the original it is made from and the custom engine's
 *  recipe it reproduces — kept on params.via (the run's and each of its rows': rows.ts stepCtx copies via), so the Feed
 *  shows the original in Side by side and names the try by the engine (feedItems.ts mcpOf) */
export type Told = { source?: string; recipe?: string; /** AO4c: source "none" — made from scratch, on purpose (never on params.via) */ none?: true };

/** the settings as the Studio keeps them: words, numbers and switches by the field's name */
function cleanSettings(v: Record<string, unknown> | undefined): Record<string, StudioValue> {
  const out: Record<string, StudioValue> = {};
  for (const [k, x] of Object.entries(v ?? {}).slice(0, 60)) {
    if (typeof x === "string" || typeof x === "boolean" || (typeof x === "number" && Number.isFinite(x))) out[k.slice(0, 80)] = x;
  }
  return out;
}

/** a model with no prompt (a cut-out, a depth map): its files into the fields that take them, its settings as the
 *  Studio's tools send them (components/studio/play/tools/toolInputs.ts buildToolInputs, with the settings given) */
function noPromptInputs(fields: readonly FieldSpec[], media: readonly { url: string; kind: "image" | "video" }[], settings: Record<string, StudioValue>): { ok: true; inputs: Obj } | { ok: false; error: string } {
  const placed = placeMedia(fields, media);
  if (!placed.ok) return placed;
  const files: Obj = {};
  for (const [name, items] of Object.entries(placed.into)) {
    const f = fields.find((x) => x.name === name)!;
    if (f.kind === "upload") files[name] = items[0].url;
    else if (f.itemObject) {
      const { urlKey, typeKey } = f.itemObject;
      files[name] = items.map((m) => (typeKey ? { [urlKey]: m.url, [typeKey]: m.kind } : { [urlKey]: m.url }));
    } else files[name] = items.map((m) => m.url);
  }
  const panel = panelOf({ fields: [...fields] }, settings);
  const own = [...panel.settings.map((r) => r.field), ...panel.fixed, ...(panel.seed ? [panel.seed] : [])];
  const { inputs, bad } = inputsOf(own, { ...initialValues(own), ...studioDefaults(own), ...settings });
  const k = Object.keys(bad)[0];
  if (k) return { ok: false, error: `${own.find((f) => f.name === k)?.label ?? k}: ${bad[k]}` };
  return { ok: true, inputs: { ...inputs, ...files } };
}

const promptFieldsOf = (m: Pick<CatalogModel, "fields">) => m.fields.filter((f) => !f.hidden && (f.name === "prompt" || f.kind === "textarea"));
/** the prompt goes in: the model has a prompt box and the prompt is written, or the box is required (its own words then) */
const usesPrompt = (m: Pick<CatalogModel, "fields">, prompt: string) => {
  const boxes = promptFieldsOf(m);
  return boxes.length > 0 && (prompt.trim() !== "" || boxes.some((f) => f.required));
};
const SMART_NOTE = "duration is Smart: the model picks the length and bills what it makes; the price is the most it can be (the token's cap counts that). Set settings.duration in seconds for a set price.";
const picOf = (f: UsedFile): StudioPic => ({ url: f.url, kind: f.kind, label: f.label || "From Claude", from: f.from || "Claude" });
const studioName = (k: "image" | "video") => (k === "video" ? "Video Studio" : "Image Studio");
const openLink = (k: "image" | "video", id: string) => `${BRAND.appUrl}${studioHref(k, `open=${id}`)}`;

/** the run route's answer as JSON (its words when refused) */
async function answerOf(res: Response): Promise<{ ok: boolean; status: number; body: Obj }> {
  const body = (await res.json().catch(() => ({}))) as Obj;
  return { ok: res.ok, status: res.status, body: isObj(body) ? body : {} };
}
const KEY_WORDS = "Add the key in the app: Settings › Keys.";
function refusalOf(a: { status: number; body: Obj }): string {
  const words = typeof a.body.error === "string" && a.body.error ? a.body.error : `The app answered ${a.status}.`;
  const errors = Array.isArray(a.body.errors) ? (a.body.errors as { path?: string; message?: string }[]).slice(0, 6).map((e) => `${e.path ? `${e.path}: ` : ""}${e.message ?? ""}`) : [];
  return [words, ...errors, ...(a.status === 428 ? [KEY_WORDS] : [])].join("\n");
}
const estimateView = (e: unknown) => {
  if (!isObj(e)) return null;
  return {
    usd: e.usd,
    ...(typeof e.text === "string" ? { text: e.text } : {}),
    ...(Array.isArray(e.steps) ? { steps: (e.steps as Obj[]).map((s) => ({ step: s.key, usd: s.usd, ...(typeof s.text === "string" ? { text: s.text } : {}) })) } : {}),
  };
};

// ── reading a run back ───────────────────────────────────────────────────────────────────────────────────────────
/** `version` (LT2): which of a Qwen 2.1 swap's two pictures this is — "with LUT" (output_<k>.png, graded towards the
 *  photo's colours) or "no LUT" (raw_<k>.png, the same picture before it); absent on every other file */
type OutFile = { url: string; kind: "image" | "video"; generation_id: string; status: string; version?: string };
/** LT2: a swap row's file → its version, by the worker's own list (swapOutputs: prefix "output" graded, "raw" raw), else
 *  by its file name; null = not a swap's pair (no version said) */
export function lutVersionOf(url: string, swapOutputs: unknown, lut: unknown): string | null {
  const outs = Array.isArray(swapOutputs) ? (swapOutputs as unknown[]).filter(isObj) : [];
  const prefix = outs.find((o) => o.url === url)?.prefix ?? /\/(output|raw)_\d+\.png(\?|$)/i.exec(url)?.[1]?.toLowerCase() ?? null;
  const strength = typeof lut === "number" && Number.isFinite(lut) ? ` ${Math.round(lut * 100) / 100}` : "";
  return prefix === "output" ? `with LUT${strength}` : prefix === "raw" ? "no LUT" : null;
}
async function runOutputs(ctx: McpCtx, ids: readonly string[]): Promise<OutFile[]> {
  const { data, error } = await ctx.admin
    .from("generations")
    .select("id, status, mode, image_urls, created_at, final:params->workflow->final, swapOutputs:params->swapOutputs, lut:params->swap->lutStrength")
    .eq("user_id", ctx.userId)
    .in("run_id", [...ids])
    .order("created_at", { ascending: true })
    .limit(200);
  if (error) return [];
  const rows = (data ?? []) as { id: string; status: string; mode: string | null; image_urls: unknown; final?: unknown; swapOutputs?: unknown; lut?: unknown }[];
  // the run's final outputs (FG1: params.workflow.final); a run without the mark → every row's files
  const finals = rows.some((r) => r.final === true) ? rows.filter((r) => r.final === true) : rows;
  return finals.flatMap((r) =>
    (Array.isArray(r.image_urls) ? r.image_urls : [])
      .filter((u): u is string => typeof u === "string" && /^https:\/\//.test(u))
      .map((url) => {
        const version = r.mode === "swap" ? lutVersionOf(url, r.swapOutputs, r.lut) : null;
        return { url, kind: /\.(mp4|mov|webm|m4v)(\?|$)/i.test(url) ? ("video" as const) : ("image" as const), generation_id: r.id, status: r.status, ...(version ? { version } : {}) };
      }),
  );
}

type ReadRun = { ok: true; view: RunView } | { ok: false; error: string };
async function readRun(ctx: McpCtx, id: string): Promise<ReadRun> {
  const { getRunRoute } = await import("@/app/api/workflows/_lib/handlers");
  const a = await answerOf(await getRunRoute(new Request("https://mcp.invalid/run"), { params: Promise.resolve({ id }) }, routeDepsOf(ctx)));
  return a.ok ? { ok: true, view: a.body as unknown as RunView } : { ok: false, error: refusalOf(a) };
}

/** the Studio a run opens in: a custom engine's own (custom:* is no catalog model — AO3: a Motion control run opened the
 *  Image Studio), else its model's kind */
async function studioOfRun(st: Obj | null): Promise<"image" | "video"> {
  const model = st && typeof st.model === "string" ? st.model : null;
  if (!model) return "image";
  const app = appEngineOf(model);
  if (app) return app.studio;
  return (await getModel(model).catch(() => null))?.kind === "video" ? "video" : "image";
}
/** what a run was made from: its inputs' original (the reel / the picture — runFromOf), else what the connector's run
 *  was told (params.via.source, AO3) */
const originalOfRun = (v: RunView, via: Obj | null): string | null => runFromOf(isObj(v.inputs) ? v.inputs : {}) ?? (via && typeof via.source === "string" ? via.source : null);

/** a run as the agent reads it (the steps in one line each; the final model call; the files the run made) */
async function runView(ctx: McpCtx, v: RunView, detail?: { only?: string[] }): Promise<Obj & { files: OutFile[] }> {
  const ids = [v.id, ...(v.children ?? []).map((c) => c.id)];
  const [files, made, via] = await Promise.all([runOutputs(ctx, ids), finalsOf(ctx, ids), viaOfRun(ctx, v.id)]);
  const st = isObj(v.studio) ? v.studio : null;
  const studio = await studioOfRun(st);
  const original = originalOfRun(v, via);
  const recipe = via && typeof via.recipe === "string" ? via.recipe : null;
  return {
    run_id: v.id,
    status: v.status,
    engine: v.workflow.name,
    ...(recipe ? { recipe } : {}),
    ...(v.error ? { error: v.error } : {}),
    ...(original ? { original } : {}),
    ...(made.length ? { made } : {}),
    ...(detail
      ? stepsOf(v.steps, detail.only)
      : { steps: v.steps.map((s) => ({ step: s.key, ...(s.title ? { title: s.title } : {}), status: s.status, ...(s.error ? { error: cut(s.error, 300) } : {}), ...(s.usd ? { usd: s.usd } : {}) })) }),
    ...(v.children?.length ? { children: v.children.map((c) => ({ run_id: c.id, item: c.itemIndex, status: c.status, ...(c.error ? { error: c.error } : {}) })) } : {}),
    ...(stalledOf(v) ? { stalled: stalledOf(v) } : {}),
    cost: v.cost,
    created: v.createdAt,
    ...(v.finishedAt ? { finished: v.finishedAt } : {}),
    ...(st ? { open_in_app: openLink(studio, v.id) } : {}),
    files,
  };
}

/** the run's connector stamp (params.via: the token, and what the run was told — source, recipe) */
async function viaOfRun(ctx: McpCtx, id: string): Promise<Obj | null> {
  const { data } = await ctx.admin.from("workflow_runs").select("via:params->via").eq("user_id", ctx.userId).eq("id", id).maybeSingle();
  const via = (data as { via?: unknown } | null)?.via;
  return isObj(via) ? via : null;
}

/** AO4 (2026-12-18: the blank Claude waited call after call for 4½ minutes on a run that never started — Trigger.dev
 *  had stopped taking runs): a run still queued, never started, this long after it was made is STALLED — the app's
 *  worker is not taking it; waiting does not help, the agent says so instead */
export const STALL_S = 120;
const STALLED_NEXT = "Stalled (see stalled): tell the person and do not call get_run again until they ask.";
const NOT_YET_NEXT = "Not finished yet (a video takes a few minutes): get_run again with wait_seconds, or tell the person it is running (open_in_app).";
export function stalledOf(v: Pick<RunView, "status" | "createdAt" | "startedAt">, nowMs: number = Date.now()): string | null {
  if (v.status !== "queued" || v.startedAt) return null;
  const s = (nowMs - Date.parse(v.createdAt)) / 1000;
  if (!Number.isFinite(s) || s < STALL_S) return null;
  const min = Math.max(2, Math.round(s / 60));
  return (
    `This run has waited ${min} minutes and has not started: the app's worker is not taking runs right now. It is not the request, ` +
    `and nothing is spent while it waits; it starts by itself once the worker is back. Tell the person now and stop waiting for it.`
  );
}

/** re-read a run until it is over, stalled (AO4) or the wait is up (each read nudges a live run — getRunRoute's look) */
async function waitFor(ctx: McpCtx, id: string, seconds: number): Promise<ReadRun> {
  const until = Math.min(Date.now() + seconds * 1000, (ctx.deadlineMs ?? Infinity) - 20_000);
  let v = await readRun(ctx, id);
  while (v.ok && !isTerminalRun(v.view.status) && v.view.status !== "paused" && !stalledOf(v.view) && Date.now() + WAIT_STEP_MS < until) {
    await sleep(WAIT_STEP_MS);
    v = await readRun(ctx, id);
  }
  return v;
}

/** what a finished run shows: its files' line, then (show) the first pictures / a video's frames */
async function shown(ctx: McpCtx, views: (Obj & { files: OutFile[] })[], show: boolean): Promise<Content[]> {
  if (!show) return [];
  const files = views.flatMap((v) => v.files.filter((f) => f.status === "completed")).slice(0, SHOW_MAX);
  const parts = await Promise.all(files.map((f, i) => previewOf(ctx, f, `Output ${i + 1}${f.version ? ` (${f.version})` : ""} — ${f.url}`)));
  return parts.flat();
}

export function registerAppRun(server: McpServer, ctx: McpCtx): void {
  server.registerTool(
    "run",
    {
      title: "Make pictures or videos",
      description:
        "SPENDS MONEY ONLY ON THE PERSON'S YES: first call it with dry_run: true (free) and show the person what it returns — the model, the " +
        "files (view_media shows them as pictures), the prompt, the settings and the price — then wait for their yes in the chat. Only then call " +
        "run again with the same request and confirm = the dry run's code (a changed request needs a new dry run and a new yes). Never start a " +
        "run the person has not confirmed, not even to test or to compare versions: dry runs price them. Name what it is made from: " +
        'source = the original reel or picture it remakes (Side by side shows it beside the result), or "none" for something made from ' +
        "scratch — a dry run without one gives no confirm code. " +
        "Runs a model (any catalog id from find_engines), Qwen 2.1 (custom:qwen21) or a tool through the app, on the account's own key, exactly as the Studio's Generate: " +
        "the try shows in the Image / Video Studio's Output (the session open there), in History and the Feed, and its files are kept on our " +
        "storage. prompt = the words with @img1, @img2, @vid1 for the pictures; pictures = files in order (URLs from find_media / characters / " +
        "get_run, or trending:<post>#<n>); settings = the model's settings by name (engine_info lists them), the Studio's own starting values " +
        "otherwise (a video's duration starts on Smart: priced at the most it can be, so set duration in seconds). dry_run: true = the price and what " +
        "the model would get, nothing spent. It spends: the token's daily cap and jobs-in-flight limit apply (Settings › Connectors). " +
        "Qwen 2.1 (custom:qwen21, the head swap on the account's RunPod GPU): pictures = [the photo], character = her; Gemini writes the swap " +
        "prompt as in the Studio (engine_info lists its inputs). The other custom engines (Motion control, Pose control, …) are not run here: " +
        "engine_info gives their recipe; make the same thing with the model of its final call, and pass source (the original) and recipe (the " +
        "engine's name) so the app records what it was made from.",
      inputSchema: {
        engine: z.string().min(1).max(200).describe('a model id (e.g. "bytedance/seedream-v5.5/edit"), "custom:qwen21" (Qwen 2.1) or "tool:cutout"; the other custom engines are not run here — engine_info gives their recipe'),
        prompt: z.string().max(20_000).optional().describe("the prompt; refer to the pictures as @img1, @img2 and to a video as @vid1"),
        pictures: z.array(z.string().min(1).max(1000)).max(FILES_MAX).optional().describe("the input files, in order: @img1 is the first picture, @vid1 the first video"),
        settings: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional().describe("the model's settings by field name (size, resolution, duration …); left out = the Studio's defaults"),
        inputs: z.record(z.string(), z.unknown()).optional().describe("a tool's own inputs (engine_info lists them), e.g. tool:cutout { samPrompt }"),
        character: z.string().min(1).max(80).optional().describe(`the character this is of (${CHARACTER_ARG}): the try is hers in the Feed`),
        source: z
          .string()
          .min(1)
          .max(1000)
          .optional()
          .describe('the original this is made from (the reel or picture it remakes, from Trending, Saved, … — never a control video such as a depth map): a URL on our storage or trending:<post id>#<n>; Side by side shows it beside the result. "none" = made from scratch. Needed unless the engine takes the original itself (Qwen 2.1\'s photo, the cut-out\'s picture)'),
        recipe: z.string().min(1).max(60).optional().describe('the custom engine this run reproduces, by its name (e.g. "Motion control"): the try is named by it, marked MCP'),
        tries: z.number().int().min(1).max(TRIES_MAX).optional().describe("separate runs of the same request, as calling run again (default 1)"),
        dry_run: z.boolean().optional().describe("true = the price and the inputs only, and the confirm code; nothing is run or spent. Always first"),
        confirm: z
          .string()
          .max(80)
          .optional()
          .describe(`the code the dry run of this SAME request gave — pass it only after the person saw that dry run and said yes (valid ${CONFIRM_TTL_MIN} min)`),
        wait_seconds: z.number().int().min(0).max(WAIT_MAX_S).optional().describe(`wait for the result in this call, up to ${WAIT_MAX_S} s (default 0: answer at once, then get_run)`),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async (a) => {
      try {
        return await runTool(ctx, a);
      } finally {
        // the rows written carry their claims (they count now); a call that wrote nothing frees its slot at once
        await releaseClaims(ctx.guard);
      }
    },
  );

  server.registerTool(
    "get_run",
    {
      title: "A run's result",
      description:
        "One run (any run of the account: the Studio's, a custom engine's, the connector's): its status, the original it was made from, the " +
        "final model call (made: the model, the prompt as sent, the files by field, the settings), its steps, what it cost and the files it " +
        `made (URLs on our storage). detail: true = every step's exact inputs and outputs (an engine's LLM prompts and answers, the files each ` +
        `step made) — the recipe as it ran. wait_seconds = wait until it is over (up to ${WAIT_MAX_S} s). show (default true) = its first ` +
        "pictures, or a video's frames, as pictures you can see. Free.",
      inputSchema: {
        run_id: z.string().regex(UUID_RE),
        wait_seconds: z.number().int().min(0).max(WAIT_MAX_S).optional().describe("wait for it to finish, up to this long (default 0)"),
        show: z.boolean().optional().describe("show the finished pictures / a video's frames (default true)"),
        detail: z
          .union([z.boolean(), z.array(z.string().min(1).max(40)).max(20)])
          .optional()
          .describe("true = every step's inputs and outputs as the run kept them; a list of step keys = only those steps"),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ run_id, wait_seconds, show, detail }) => {
      const got = await waitFor(ctx, run_id.toLowerCase(), wait_seconds ?? 0);
      if (!got.ok) throw new McpRefusal(got.error);
      const view = await runView(ctx, got.view, detail ? { ...(Array.isArray(detail) ? { only: detail } : {}) } : undefined);
      const over = isTerminalRun(got.view.status);
      return {
        content: [
          jsonText({ ...view, ...(over ? {} : { next: view.stalled ? STALLED_NEXT : NOT_YET_NEXT }) }),
          ...(over ? await shown(ctx, [view], show !== false) : []),
        ],
      };
    },
  );
}

type RunArgs = {
  engine: string;
  prompt?: string;
  pictures?: string[];
  settings?: Record<string, string | number | boolean>;
  inputs?: Record<string, unknown>;
  character?: string;
  source?: string;
  recipe?: string;
  tries?: number;
  dry_run?: boolean;
  confirm?: string;
  wait_seconds?: number;
};

/** one engine's run body and how it is started */
type Prepared = {
  /** the engine's id (the confirm code's request: the engine, the inputs the model gets, her id, the tries) */
  engine: string;
  studio: "image" | "video";
  name: string;
  what: string;
  body: Obj;
  start: (body: Obj, gate: RunStartMeta["gate"] | undefined) => Promise<Response>;
  /** what the agent should know about the price or the inputs (e.g. a Smart duration) */
  notes?: string[];
  /** AO3: the original and the recipe the agent named (params.via) */
  told?: Told;
};

/** AO3: the original the agent named → our storage's URL (a Trending file copied, as a drop in the Studio does; ours must
 *  be there — a mistyped key would show a black Original) and the recipe's name, trimmed */
async function toldOf(ctx: McpCtx, a: Pick<RunArgs, "source" | "recipe">): Promise<Told> {
  const told: Told = {};
  const src = a.source?.trim();
  // AO4c: "none" = made from scratch, said on purpose (no original: Side by side has nothing to show)
  if (src && src.toLowerCase() === "none") told.none = true;
  else if (src) {
    const [f] = await resolveFiles(ctx, [src]).catch((e: unknown) => {
      throw new McpRefusal(`source: ${e instanceof Error ? e.message : String(e)}`);
    });
    if (f.url.startsWith(`${R2_PUBLIC()}/`) && !(await headR2(f.url.slice(R2_PUBLIC().length + 1)).catch(() => false))) {
      throw new McpRefusal("source: that file is not on our storage. Nothing was run.");
    }
    told.source = f.url;
  }
  const recipe = a.recipe?.replace(/\s+/g, " ").trim().slice(0, 60);
  if (recipe) told.recipe = recipe;
  return told;
}

async function prepare(ctx: McpCtx, a: RunArgs): Promise<Prepared> {
  const files = await resolveFiles(ctx, a.pictures ?? []);
  const told = await toldOf(ctx, a);
  // the original goes on the Studio's page too: the run route's originals stamp reads it there (lib/originals.ts) —
  // "Made from this" counts the try
  const sourceStamp = told.source ? { source: told.source } : {};
  const settings = cleanSettings(a.settings);
  const characterId = a.character ? (await characterRef(ctx, a.character)).id : null;
  const live = (studio: "image" | "video") => readLive(ctx.admin, ctx.userId, ctx.actorId ?? ctx.userId, studio).catch(() => null);
  const H = await import("@/app/api/workflows/_lib/handlers");

  // ── a tool of the Studio's ──
  const app = appEngineOf(a.engine);
  if (app) {
    if (app.id === QWEN21_ENGINE) return prepareQwen21(ctx, a, files, characterId, told, sourceStamp, (await live("image"))?.session ?? null);
    if (!app.runs) {
      throw new McpRefusal(
        `${app.name} is a custom engine: the connector does not run it. engine_info { engine: "${app.id}" } gives its recipe and its last run's final ` +
          `model call (the model, the prompt, the files, the settings): run that model, with source = the original and recipe = "${app.name}". Nothing was run.`,
      );
    }
    // tool:cutout — SAM 3 (the Studio's /api/studio/cutout)
    const image = typeof a.inputs?.image === "string" ? (await resolveFiles(ctx, [a.inputs.image]))[0] : files.find((f) => f.kind === "image");
    if (!image || image.kind !== "image") throw new McpRefusal("tool:cutout takes one picture: pictures: [<its URL>]. Nothing was run.");
    const samPrompt = typeof a.inputs?.samPrompt === "string" ? a.inputs.samPrompt.trim().slice(0, 200) : "";
    const session = (await live("image"))?.session ?? null;
    const [{ systemWorkflow }, { samCutoutDefinition }] = await Promise.all([import("@/lib/workflows/system"), import("@/lib/studio/samCutout")]);
    return {
      engine: app.id,
      studio: "image",
      name: app.name,
      what: "cut-out",
      body: {
        inputs: { image: image.url, ...(samPrompt ? { samPrompt } : {}) },
        ...(characterId ? { characterId } : {}),
        note: "Studio · Cut-out · SAM 3",
        studio: { ...toolStampOf(CUTOUT, SAM_CUTOUT_MODEL, image.url, samPrompt || undefined), ...(session ? { session } : {}), ...sourceStamp },
      },
      start: (body, gate) => H.runSystemFor(systemWorkflow(samCutoutDefinition), SAM_CUTOUT_MODEL, body, gate ? { gate } : {}, routeDepsOf(ctx)),
      told,
    };
  }

  // ── a catalog model: the Studio's plain Generate ──
  const m = await getModel(a.engine);
  if (!m) throw new McpRefusal(`No model or engine "${a.engine}". find_engines lists them. Nothing was run.`);
  if (m.unsupported) throw new McpRefusal(`${m.name} does not run in the app: ${m.unsupported}. Nothing was run.`);
  const studio = m.kind === "video" ? "video" : "image";
  const media = files.map((f) => ({ url: f.url, kind: f.kind }));
  // "Like picture 1" sizes: the first picture's size from its header (as the bar reads it)
  const first = files.find((f) => f.kind === "image");
  const facts = first ? await probePicture(first.url).catch(() => null) : null;
  const size = facts && facts.width && facts.height ? { w: facts.width, h: facts.height } : null;
  // the Studio's own order (StudioPlay): its starting values, what was set over them (kept to the model's options),
  // the Duration's Auto (= the reference video's length), then the sizes that follow the first picture
  const set = { ...studioStarts(m.fields, studio), ...fittingSettings(m.fields, settings) };
  const refVideo = studio === "video" ? files.find((f) => f.kind === "video") : undefined;
  const refSeconds = !refVideo ? false : await videoSeconds(refVideo.url).catch(() => null);
  const dur = autoDurationOf(m.kind === "video" ? m.fields : [], set, refSeconds);
  const sent = sentSettings(m.fields, dur.sent, size, studio);
  const prompt = normalizeTags(a.prompt ?? "");
  const built = usesPrompt(m, prompt) ? buildStudioInputs(m.fields, toModelPrompt(prompt, m.id, studio), sent.settings, media) : noPromptInputs(m.fields, media, sent.settings);
  if (!built.ok) throw new McpRefusal(`${built.error} Nothing was run.`);
  const notes = Number(built.inputs.duration) === SMART_DURATION ? [SMART_NOTE] : [];
  const session = (await live(studio))?.session ?? null;
  const stamp: StudioStamp & { session?: string } = {
    v: 1,
    model: m.id,
    prompt,
    pictures: files.map(picOf),
    settings,
    characterId,
    template: null,
    edited: false,
    ...(session ? { session } : {}),
  };
  return {
    engine: m.id,
    told,
    studio,
    name: m.name,
    what: `${m.name} run`,
    body: {
      definition: modelDefinition(m, { advanced: true }),
      inputs: built.inputs,
      ...(characterId ? { characterId } : {}),
      note: studioNoteOf(m.name),
      stamp: { model: m.id, provider: "atlas" },
      studio: { ...(stamp as unknown as Obj), ...sourceStamp },
    },
    start: (body, gate) => H.runDefinitionFor(body, gate ? { gate } : {}, routeDepsOf(ctx)),
    ...(notes.length ? { notes } : {}),
  };
}

/** AO4 (2026-12-18, Bartolic: "also has no access to qwen 2.1 … qwen 2.1 is in custom engines"): Qwen 2.1 as the Image
 *  Studio's Generate makes it (components/studio/play/qwen21/useQwen21Press.ts → POST /api/studio/qwen21): the photo,
 *  her pictures for Qwen 2.1 by id (qwen21PicsOf: her face, her knee-up body, her expressions — the bar's own), the
 *  outfit (inputs.outfit: she wears it instead of the photo's clothes), the steps; Gemini 3.8 Flash writes the swap
 *  prompt unless prompt is a finished one (it skips the writer). One take per run (TR1); tries = more runs. */
async function prepareQwen21(
  ctx: McpCtx,
  a: RunArgs,
  files: UsedFile[],
  characterId: string | null,
  told: Told,
  sourceStamp: Obj,
  session: string | null,
): Promise<Prepared> {
  const fromInputs = typeof a.inputs?.place === "string" ? (await resolveFiles(ctx, [a.inputs.place]))[0] : null;
  const photo = fromInputs ?? files.find((f) => f.kind === "image");
  if (!photo || photo.kind !== "image") throw new McpRefusal(`${QWEN21_NAME} takes one photo: pictures: [<its URL>] (the person in it becomes her). Nothing was run.`);
  if (!characterId) throw new McpRefusal(`${QWEN21_NAME} needs her: character = her name or id. Nothing was run.`);
  const { getCharacterForUser } = await import("@/lib/charactersServer");
  const her = await getCharacterForUser(ctx.admin, ctx.userId, characterId);
  if (!her) throw new McpRefusal("No such character on this account. Nothing was run.");
  const pics = qwen21PicsOf(her);
  if (!pics.some((p) => p.role === "face")) throw new McpRefusal(`${her.name} has no face picture yet: add one on her page. Nothing was run.`);
  const outfitRef = typeof a.inputs?.outfit === "string" && a.inputs.outfit.trim() ? (await resolveFiles(ctx, [a.inputs.outfit]))[0] : null;
  if (outfitRef && outfitRef.kind !== "image") throw new McpRefusal("inputs.outfit takes a picture of the clothes. Nothing was run.");
  const wantSteps = Number(a.inputs?.steps ?? a.settings?.steps ?? QWEN21_DEFAULT_STEPS);
  if (!(QWEN21_STEP_CHOICES as readonly number[]).includes(wantSteps)) throw new McpRefusal(`steps: one of ${QWEN21_STEP_CHOICES.join(", ")} (default ${QWEN21_DEFAULT_STEPS}). Nothing was run.`);
  const steps = wantSteps as (typeof QWEN21_STEP_CHOICES)[number];
  const finished = (a.prompt ?? "").trim();
  const body = qwen21Body({
    id: "",
    place: { url: photo.url, kind: "image", label: photo.label, from: photo.from || "Connector" },
    characterId: her.id,
    pics,
    tries: 1,
    settings: { stop: false, steps },
    outfit: outfitRef ? { url: outfitRef.url, label: outfitRef.label || "Outfit" } : null,
    ...(finished ? { reuse: { prompt: finished } } : {}),
  });
  const { id: _id, ...rest } = body;
  void _id;
  const [{ systemWorkflow }, { definition }] = await Promise.all([import("@/lib/workflows/system"), import("@/lib/qwen21/definition")]);
  const H = await import("@/app/api/workflows/_lib/handlers");
  return {
    engine: QWEN21_ENGINE,
    told,
    studio: "image",
    name: QWEN21_NAME,
    what: `${QWEN21_NAME} swap`,
    body: { ...rest, studio: { ...(rest.studio as unknown as Obj), ...(session ? { session } : {}), ...sourceStamp } },
    start: (b, gate) => H.runSystemFor(systemWorkflow(definition), QWEN21_ENGINE, b, gate ? { gate } : {}, routeDepsOf(ctx)),
    notes: [
      `Her pictures (her picks for ${QWEN21_NAME}, as the Studio's bar): ${pics.map((p) => `${p.role} ${p.asset.url}`).join(" · ")}.`,
      finished ? "prompt = a finished swap prompt: the writer is skipped." : "Gemini 3.8 Flash writes the swap prompt from the photo and her pictures (in the price).",
    ],
  };
}

/** AO4: what the person is shown before a yes — the model, the files, the prompt, the settings, the price — out of the
 *  inputs the model gets (a file = a URL on our storage; the prompt by its key; the rest are settings) */
function askOf(name: string, estimate: unknown, inputs: unknown, tries: number): Obj {
  const files: string[] = [];
  const settings: Obj = {};
  let prompt: string | null = null;
  const isUrl = (v: unknown): v is string => typeof v === "string" && /^https:\/\//.test(v);
  for (const [k, v] of Object.entries(isObj(inputs) ? inputs : {})) {
    if (k === "prompt" && typeof v === "string") prompt = v;
    else if (isUrl(v)) files.push(`${k}: ${v}`);
    else if (Array.isArray(v) && v.length && v.every(isUrl)) v.forEach((u, i) => files.push(`${k} ${i + 1}: ${u}`));
    else if (v !== null && v !== undefined && v !== "" && !(Array.isArray(v) && !v.length)) settings[k] = v;
  }
  const est = estimateView(estimate) as Obj | null;
  const usd = est && typeof est.usd === "number" ? est.usd : null;
  const price = tries > 1 && usd !== null ? { each_usd: usd, total_usd: Math.round(usd * tries * 10000) / 10000, runs: tries } : est;
  return { model: name, price, files, ...(prompt ? { prompt } : {}), settings };
}

/** AO4c (2026-12-18 — Bartolic, 08:56Z: "in the app i still cant see side by side with the original why do i need to
 *  repeat myself": a run from a Saved reel went without its original): what the run is made from — the source named,
 *  else what the engine takes as its original (Qwen 2.1's photo: runFromOf; the cut-out's picture); null = none named */
export function originalOfPrepared(p: Pick<Prepared, "told" | "body" | "engine">): string | null {
  if (p.told?.source) return p.told.source;
  const inputs = isObj(p.body.inputs) ? p.body.inputs : {};
  const own = runFromOf(inputs);
  if (own) return own;
  return p.engine === "tool:cutout" && typeof inputs.image === "string" ? inputs.image : null;
}
export const NO_ORIGINAL =
  "No original is named, so Side by side would show nothing beside the result. Pass source = what this remakes (the reel or " +
  'picture you worked from — its trending:<post>#<n> ref or its URL on our storage, never a control video), or source: "none" ' +
  "when it is made from scratch.";

async function runTool(ctx: McpCtx, a: RunArgs): Promise<{ content: Content[] }> {
  const p = await prepare(ctx, a);
  const tries = a.tries ?? 1;
  const original = originalOfPrepared(p);
  // AO4: the request the person says yes to — what is sent, not how the agent spelled it (AO4c: and its original)
  const scope = { tokenId: ctx.tokenId, userId: ctx.userId };
  const asked: ConfirmRequest = {
    engine: p.engine,
    inputs: p.body.inputs ?? null,
    characterId: typeof p.body.characterId === "string" ? p.body.characterId : null,
    tries,
    source: original ?? (p.told?.none ? "none" : null),
  };
  if (!a.dry_run) {
    if (!original && !p.told?.none) throw new McpRefusal(`${NO_ORIGINAL} Nothing was run.`);
    const ok = checkConfirm(scope, asked, a.confirm);
    if (!ok.ok) throw new McpRefusal(confirmRefusal(ok.why));
  }
  if (a.dry_run) {
    const [res, budget] = await Promise.all([p.start({ ...p.body, dryRun: true }, undefined).then(answerOf), ctx.guard.budget().catch(() => null)]);
    if (!res.ok) throw new McpRefusal(refusalOf(res));
    const missing = Array.isArray(res.body.missing) ? (res.body.missing as string[]) : [];
    return {
      content: [
        jsonText({
          dry_run: true,
          engine: p.name,
          studio: studioName(p.studio),
          estimate: estimateView(res.body.estimate),
          ...(missing.length ? { missing_keys: missing, ready: false, fix: KEY_WORDS } : { ready: true }),
          sends: res.body.inputs,
          ...(p.told?.source || p.told?.recipe ? { records: { ...(p.told.source ? { source: p.told.source } : {}), ...(p.told.recipe ? { recipe: p.told.recipe } : {}) } } : {}),
          ...(p.notes ? { notes: p.notes } : {}),
          ...(budget ? { token_today: { cap_usd: budget.capUsd, spent_usd: budget.spentTodayUsd, in_flight: budget.inFlight, max_in_flight: budget.maxInFlight, ...(budget.paused ? { paused: true } : {}) } } : {}),
          note: "Nothing was run.",
          // AO4: what the person sees and the code their yes unlocks
          show_the_person: { ...askOf(p.name, res.body.estimate, res.body.inputs, tries), original: original ?? (p.told?.none ? "none: made from scratch" : "NOT SET") },
          ...(missing.length || (!original && !p.told?.none) ? {} : { confirm: confirmCodeOf(scope, asked), confirm_valid_min: CONFIRM_TTL_MIN }),
          ...(!original && !p.told?.none ? { missing_original: NO_ORIGINAL } : {}),
          next:
            !original && !p.told?.none
              ? "Name the original first (missing_original), then dry run again: no confirm code until it is set."
              : "Show the person show_the_person (the files as pictures with view_media, and the original) and ask whether to run it. Only " +
                "after their yes: run again with the same request and confirm. Do not run it on your own.",
        }),
      ],
    };
  }
  const started: { run_id: string; status: string }[] = [];
  let estimate: unknown = null;
  let stopped: string | null = null;
  for (let i = 0; i < tries; i++) {
    const res = await answerOf(await p.start({ ...p.body, id: randomUUID() }, tokenGate(ctx, p.what, p.told)));
    if (!res.ok) {
      if (!started.length) throw new McpRefusal(refusalOf(res));
      stopped = refusalOf(res);
      break;
    }
    estimate ??= res.body.estimate;
    started.push({ run_id: String(res.body.id), status: String(res.body.status) });
    // the next try's claim needs a slot the one before may still hold: release now (the row covers it)
    await releaseClaims(ctx.guard);
  }
  const wait = a.wait_seconds ?? 0;
  const head = {
    engine: p.name,
    studio: studioName(p.studio),
    estimate: estimateView(estimate),
    ...(p.notes ? { notes: p.notes } : {}),
    ...(stopped ? { stopped_after: started.length, why: stopped } : {}),
  };
  if (!wait) {
    return {
      content: [
        jsonText({
          ...head,
          runs: started.map((s) => ({ ...s, open_in_app: openLink(p.studio, s.run_id) })),
          next: "get_run with run_id (wait_seconds up to 50) for the files.",
        }),
      ],
    };
  }
  const views = await Promise.all(
    started.map(async (s) => {
      const got = await waitFor(ctx, s.run_id, wait);
      return got.ok ? runView(ctx, got.view) : { run_id: s.run_id, status: s.status, error: got.error, files: [] as OutFile[] };
    }),
  );
  const over = views.every((v) => typeof v.status === "string" && isTerminalRun(v.status));
  return {
    content: [
      jsonText({ ...head, runs: views, ...(over ? {} : { next: views.some((v) => "stalled" in v && !!v.stalled) ? STALLED_NEXT : NOT_YET_NEXT }) }),
      ...(await shown(ctx, views, true)),
    ],
  };
}
