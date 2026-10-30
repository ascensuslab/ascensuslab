// MCP tools · prompt (opus5-changes/2026-10-02-mcp/PLAN.md "Build contract", slice read): write_video_prompt — the
// Studio's Gemini analysis WITHOUT a submit, so the agent can read the prompt Wan would get, adjust its notes /
// extra, and call again. A PREVIEW: generate_video (slice act) runs its own analysis and records its cost.
//   1. the job, server-side: buildWanJob (src/lib/mcp/wanJobBuild.ts, slice act — the batch-wan snapshot path:
//      the character's pictures / ref_assets picks, the outfit, background, misc, the character's notes / extra
//      as fallbacks, readWanJob + checkJob). Any blocker → refused in words, nothing spent;
//   2. ctx.guard.assertCanSpend(0.01, "prompt") — the token paused or over its cap → refused, nothing spent;
//   3. Gemini (analyzeOwnClip, src/lib/mcp/analyzeClip.ts: the clip measured first — over 14 s refused before
//      any call; ≈ $0.01 on the owner's own OpenRouter key — PK1: no key → no_openrouter_key, nothing spent);
//   4. promptFromAnalysis (pure): mergeAnalysis → compose (src/lib/wan/compose.ts — the SAME composer
//      /api/video ships, `npm run wan:golden`), the 20 000-character cap, wanSettings (the clip + video ≤ 30 s
//      rule) and Atlas's estimate (estWanUsd). A job compose refuses comes back as a blocker, with the analysis.
// src/lib/wan/** is read-only here.
// H2 (2026-10-24, spend caps — docs/MCP_CHEATSHEET.md "Spend caps (H2)"): step 2 also claims PROMPT_EST_USD of the app's
// daily cap (src/lib/appSpend.ts — the writer runs on the app's key), and after step 3 BOTH claims are CHARGED at the
// call's real cost (analysis.usd; the estimate when the call threw): the token's (guard.ts chargeClaims — it counts for
// the rest of the UTC day, no longer refilling every 6 min: audit F6) and the app's (settleAppSpend). A refusal of the
// app's cap spends nothing and frees the token's claim.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { claimAppSpend, settleAppSpend } from "@/lib/appSpend";
import { analyzeOwnClip, type AnalyzedClip } from "@/lib/mcp/analyzeClip";
import { NO_OPENROUTER_KEY_WORDS } from "@/lib/mcp/keyWords";
import { getActiveProviderKey } from "@/lib/providerKeyStore";
import { chargeClaims, guardSpendCtx, releaseClaims } from "@/lib/mcp/guard";
import { answer } from "@/lib/mcp/tools/read";
import { McpRefusal, type McpCtx } from "@/lib/mcp/types";
import { buildWanJob, wanJobFields, type WanJobBuild, type WanJobInput } from "@/lib/mcp/wanJobBuild";
import { estWanUsd } from "@/lib/pricing";
import { compose, MAX_PROMPT_CHARS, mergeAnalysis } from "@/lib/wan/compose";
import { wanSettings } from "@/lib/wan/settings";
import { WanJobError, type ComposeResult, type WanJob, type WanSettings, type WanSettingsInput } from "@/lib/wan/types";
import type { SupabaseClient } from "@supabase/supabase-js";

type Obj = Record<string, unknown>;

/** what one prompt write is estimated to spend (Gemini, the app's key) — what the guard is asked for */
export const PROMPT_EST_USD = 0.01;

export type PromptDeps = {
  build: (admin: SupabaseClient, userId: string, input: WanJobInput) => Promise<WanJobBuild>;
  analyze: (job: WanJob, deadlineMs: number, key: string) => Promise<AnalyzedClip>;
};
const DEPS: PromptDeps = { build: buildWanJob, analyze: analyzeOwnClip };

/** The analysis merged into the job, composed and priced (pure). Never throws for a job to fix: compose's
 *  refusal, the prompt cap and the length rule come back as blockers; Gemini's own problems and the answer
 *  checks as warnings (the Studio shows them; they do not stop a generate). */
export function promptFromAnalysis(job: WanJob, analyzed: AnalyzedClip, settingsIn: WanSettingsInput): Obj {
  const merged: WanJob = { ...job };
  const warnings = mergeAnalysis(merged, analyzed.result);
  const blockers: string[] = [];
  let composed: ComposeResult | null = null;
  try {
    composed = compose(merged);
  } catch (e) {
    if (!(e instanceof WanJobError)) throw e;
    blockers.push(e.message);
  }
  if (composed && composed.prompt.length > MAX_PROMPT_CHARS) {
    blockers.push(`The prompt is ${composed.prompt.length.toLocaleString("en-US")} characters; Wan 3.0 takes at most 20,000 characters — shorten the notes / extra.`);
  }
  let settings: WanSettings | null = null;
  try {
    settings = wanSettings(settingsIn, analyzed.seconds);
  } catch (e) {
    if (!(e instanceof WanJobError)) throw e;
    blockers.push(e.message);
  }
  const estVideo = settings ? Math.round(estWanUsd(settings.duration, settings.resolution) * 1e4) / 1e4 : null;
  const usdAnalysis = analyzed.result.usd;
  return {
    ready: blockers.length === 0,
    prompt: composed?.prompt ?? null,
    blockers,
    warnings,
    targets: merged.characters.map((c, i) => ({
      subject: `Subject ${i + 1}`,
      name: c.name ?? null,
      target: c.target ?? null,
      figure: c.figure ?? null,
    })),
    analysis: analyzed.result,
    usd: { analysis: usdAnalysis, est_video: estVideo, est_total: estVideo === null ? null : Math.round((usdAnalysis + estVideo) * 1e4) / 1e4 },
    uploads_order: (composed?.uploads ?? []).map((u) => ({
      token: u.token,
      role: u.role,
      subject: u.char === null ? null : u.char + 1,
      ...(u.label ? { label: u.label } : {}),
      url: u.url,
    })),
    clip_seconds: analyzed.seconds,
    settings,
  };
}

export type WritePromptArgs = WanJobInput & {
  resolution?: "480p" | "720p" | "1080p";
  duration?: number | "auto";
  ratio?: "adaptive" | "9:16" | "16:9" | "1:1" | "4:3" | "3:4";
  audio?: boolean;
};

/** write_video_prompt's work (see the header). Every refusal before step 3 spends nothing. */
export async function writeVideoPrompt(ctx: McpCtx, args: WritePromptArgs, deps: PromptDeps = DEPS): Promise<Obj> {
  const { resolution, duration, ratio, audio, ...input } = args;
  const built = await deps.build(ctx.admin, ctx.userId, input);
  if (built.blockers.length) {
    throw new McpRefusal(`Nothing was spent — fix this first: ${built.blockers.join(" ")}`);
  }
  if (!built.job.clip || !built.job.characters.length) throw new McpRefusal("Nothing was spent — the job has no clip or no character.");
  // PK1: the owner's own OpenRouter key, before the guard is asked (nothing spent without one)
  const llm = await getActiveProviderKey(ctx.admin, ctx.userId, "openrouter");
  if (!llm) throw new McpRefusal(NO_OPENROUTER_KEY_WORDS);
  await ctx.guard.assertCanSpend(PROMPT_EST_USD, "prompt");
  // H2: the app's daily cap — a claim of the estimate (a guard createGuard did not make checks nothing: guardSpendCtx)
  const app = guardSpendCtx(ctx.guard);
  let appClaim: string | null = null;
  if (app) {
    const c = await claimAppSpend(app.db, app.userId, PROMPT_EST_USD, "prompt", `token:${ctx.tokenId}`, app.now());
    if (!c.ok) {
      await releaseClaims(ctx.guard); // nothing is spent: the token's claim frees at once
      throw new McpRefusal(c.error);
    }
    appClaim = c.claimId;
  }
  /** both claims charged at what the call cost (F6: they count for the rest of the UTC day, not 6 min) */
  const charge = async (usd: number) => {
    await Promise.all([chargeClaims(ctx.guard, usd), ...(app && appClaim ? [settleAppSpend(app.db, app.userId, appClaim, usd)] : [])]);
  };
  const deadline = (ctx.deadlineMs ?? Date.now() + 280_000) - 5_000;
  let analyzed: AnalyzedClip;
  try {
    analyzed = await deps.analyze(built.job, deadline, llm.key);
  } catch (e) {
    await charge(PROMPT_EST_USD); // the call may have been billed: the estimate stands
    throw e;
  }
  const spent = analyzed.result.usd;
  await charge(typeof spent === "number" && Number.isFinite(spent) && spent >= 0 ? spent : PROMPT_EST_USD);
  return {
    character_id: built.characterId,
    ...promptFromAnalysis(built.job, analyzed, { resolution, duration, ratio, audio }),
    note: "A preview: nothing was submitted. generate_video with the same fields runs its own analysis and submits.",
  };
}

// ── the tool's input (wanJobFields = slice act's, shared with generate_video; + the video settings) ──
export const PROMPT_SHAPES = {
  write_video_prompt: {
    ...wanJobFields,
    resolution: z
      .enum(["480p", "720p", "1080p"])
      .default("480p")
      .describe('The video\'s resolution (for the price estimate and the length check): "480p" (default), "720p", "1080p".'),
    duration: z
      .union([z.literal("auto"), z.number().int().min(2).max(30)])
      .default("auto")
      .describe('The video\'s length: "auto" (default — the clip\'s own length, capped so clip + video ≤ 30 s) or whole seconds 2–30.'),
    ratio: z
      .enum(["adaptive", "9:16", "16:9", "1:1", "4:3", "3:4"])
      .default("adaptive")
      .describe('"adaptive" (default — the clip\'s shape) or a fixed ratio.'),
    audio: z.boolean().default(true).describe("Keep the clip's sound (default true); false = a silent video."),
  },
} as const;

// ── registration ─────────────────────────────────────────────────────────────
export function registerPrompt(server: McpServer, ctx: McpCtx): void {
  registerPromptWith(server, ctx, DEPS);
}

/** registerPrompt with the job build and the analysis injected (the golden). */
export function registerPromptWith(server: McpServer, ctx: McpCtx, deps: PromptDeps): void {
  server.registerTool(
    "write_video_prompt",
    {
      title: "Write video prompt (preview)",
      description:
        "The Gemini analysis WITHOUT generating: builds the Wan 3.0 job server-side (the character's pictures or your ref_assets " +
        "picks, outfit, background, misc), lets Gemini watch the clip (≈ $0.01 on the app's key; refused once the token's daily " +
        "cap is reached), and composes the exact prompt the owner's templates make from your notes / extra. " +
        "Answers {ready, prompt, blockers (fix before generating), warnings (Gemini's notes on its answer — read them), targets " +
        "(who replaces whom), analysis, usd {analysis, est_video, est_total}, uploads_order (@Video1, @Image1…), clip_seconds, " +
        "settings}. Nothing is submitted; adjust notes / extra and call again, or call generate_video with the same fields. " +
        "Refusals before Gemini spend nothing: a clip not on your storage (copy_trending_media first), over 14 s (trim_clip), " +
        "a character without a face picture, an outfit not in the wardrobe, more than 10 pictures, the daily cap.",
      inputSchema: PROMPT_SHAPES.write_video_prompt,
    },
    async (args) => answer("write_video_prompt", () => writeVideoPrompt(ctx, args, deps)),
  );
}
