// Workflows — the dry run's QUOTE PASS (slice QP1, 2026-10-21; docs/MODELS.md "Quoted prices (QP1)"). SERVER ONLY.
// After estimateRun (pure, unchanged — the price list's figures), each paid MODEL step is asked of the provider on the
// user's own key with the same body the estimate priced (the step's literal fields with the inputs resolved + its
// `budget` stand-ins — nodes/model.ts modelEstimateParts) and its usd / text replaced by the quote; the run's usd /
// paidUsd / text re-summed. LLM steps are never quoted (the app pays those from its own table).
//   quoteJobs(estimate, { def, inputs, items }) — pure: one job per quotable model step (not skipped, a model the catalog
//       holds), in the steps' order, with how many times the estimate counted it (a map's items × the batch's runs: the
//       step's usd over one call's) and `partial` (a field of the model that takes a video comes from an earlier step —
//       the clip is not on our storage yet: quoted without it);
//   applyQuotes(estimate, quoted) — pure: the quoted steps replaced (usd = the quote × the count; text = the quote's
//       words, "× N" after a count over 1; quoted / partial / discount), the sums, `estimated` (a quoted step the
//       provider estimates, a paid model step left unquoted, or any other step that costs — an LLM's figure is always
//       an estimate), `quoted` = every paid model step was quoted, the line ("quoted on your key $1.76");
//   quoteSteps(estimate, { key, keyId?, def, inputs, items?, quote? }) — at most 4 quotes per dry run, in parallel
//       (quoteEstimate: 8 s each, 60 s cache); never throws;
//   quoteRunEstimate(admin, userId, estimate, ctx) — the user's ACTIVE key read (no key → the estimate unchanged: the
//       existing "no key" refusal stays the run's), then quoteSteps. What the run route, the MCP's run_workflow (its dry
//       run and its cap check) and the stamped `cost.estimatedUsd` take.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { AtlasQuote } from "@/lib/atlas";
import { getActiveAtlasKey } from "@/lib/atlasKeyStore";
import { quoteEstimate } from "@/lib/models/quote";
import type { CatalogModel, ModelEstimate } from "@/lib/models/types";
import { noProvider } from "@/lib/mcp/tools/read";
import { modelEstimateParts } from "./nodes/model";
import { partialFields, runEstimateText } from "./estimate";
import { parseRef } from "./types";
import { resolveRef, withDefaults, type ResolveScope } from "./resolve";
import type { RunEstimate, WorkflowDefinition } from "./types";

type Obj = Record<string, unknown>;
const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** at most this many quotes per dry run */
export const MAX_QUOTES = 4;

export type QuoteJob = {
  /** the step's key */
  step: string;
  model: CatalogModel;
  body: Obj;
  base: ModelEstimate;
  inputSeconds?: number;
  /** how many calls the estimate counted for the step (map items × runs) */
  count: number;
  partial: boolean;
};
export type QuoteCtx = {
  def: WorkflowDefinition;
  inputs: Obj | null | undefined;
  items?: readonly Obj[] | null;
};

const VIDEO_KEY = /video/i;
/** how many calls the step's words count ("… × 8"), else 1 */
const callsOf = (text: string): number => {
  const m = /× (\d+)\s*$/.exec(text.trim());
  return m ? Math.max(1, Number(m[1])) : 1;
};

/** The quotable model steps (see the header). Pure. */
export function quoteJobs(estimate: RunEstimate, ctx: QuoteCtx): QuoteJob[] {
  const first = ctx.items && ctx.items.length ? ctx.items[0] : null;
  const values = withDefaults(ctx.def.inputs, { ...(ctx.inputs ?? {}), ...(first ?? {}) });
  const scope: ResolveScope = { inputs: values, steps: {}, run: { id: "" } };
  const jobs: QuoteJob[] = [];
  for (const s of ctx.def.steps) {
    if (s.kind !== "model") continue;
    const est = estimate.steps.find((x) => x.key === s.key);
    if (!est || /^(skipped|no items)/.test(est.text)) continue;
    let w: Obj;
    if (s.map !== undefined) {
      const r = parseRef(s.map);
      const list = r && r.root === "inputs" ? resolveRef(r, scope) : undefined;
      w = Array.isArray(list) && list.length
        ? (partialFields(s.with ?? {}, { ...scope, item: list[0] }, true) as Obj)
        : (partialFields(s.with ?? {}, scope, false) as Obj);
    } else w = partialFields(s.with ?? {}, scope, false) as Obj;
    let parts: ReturnType<typeof modelEstimateParts>;
    try {
      parts = modelEstimateParts(w);
    } catch {
      parts = null;
    }
    if (!parts) continue;
    const one = parts.estimate.usd;
    const count = one > 0 ? Math.round(est.usd / one) : est.usd > 0 ? 1 : callsOf(est.text);
    if (!(count > 0)) continue;
    jobs.push({
      step: s.key,
      model: parts.model,
      body: parts.body,
      base: parts.estimate,
      ...(parts.inputSeconds !== undefined ? { inputSeconds: parts.inputSeconds } : {}),
      count,
      partial: parts.unresolved.some((k) => VIDEO_KEY.test(k)),
    });
  }
  return jobs;
}

/** The estimate with the quoted steps joined (see the header). `quoted` maps a step's key to its quote (quoted: true)
 *  or to the list's figure (quoted: false — left as it was), with the count the job had. Pure. */
export function applyQuotes(estimate: RunEstimate, quoted: ReadonlyMap<string, { estimate: ModelEstimate; count: number }>): RunEstimate {
  if (!quoted.size) return estimate;
  let anyQuoted = false;
  let quotedEstimated = false;
  let unquotedModel = false;
  let otherCosts = false;
  const steps = estimate.steps.map((s) => {
    const q = quoted.get(s.key);
    if (q && q.estimate.quoted) {
      anyQuoted = true;
      if (q.estimate.estimated) quotedEstimated = true;
      const text = noProvider(q.estimate.text);
      return {
        ...s,
        usd: round6(q.estimate.usd * q.count),
        text: q.count > 1 ? `${text} × ${q.count}` : text,
        quoted: true,
        ...(q.estimate.partial ? { partial: true } : {}),
        ...(q.estimate.discount !== undefined ? { discount: q.estimate.discount } : {}),
      };
    }
    if (s.kind === "model" && s.usd > 0) unquotedModel = true;
    else if (s.usd > 0) otherCosts = true;
    return s;
  });
  if (!anyQuoted) return estimate;
  const sum = (by?: string) => round6(steps.filter((s) => !by || s.paidBy === by).reduce((n, s) => n + s.usd, 0));
  const usd = sum();
  const llmUsd = sum("app");
  const paidUsd = sum("key");
  const estimated = quotedEstimated || unquotedModel || otherCosts;
  const allQuoted = !unquotedModel;
  return {
    ...estimate,
    usd,
    llmUsd,
    paidUsd,
    estimated,
    steps,
    quoted: allQuoted,
    text: runEstimateText({ usd, llmUsd, paidUsd, estimated, items: estimate.items, quoted: allQuoted }),
  };
}

type Quoter = (key: string, body: Obj, opts: { timeoutMs?: number }) => Promise<AtlasQuote | null>;

/** The quote pass on a key (see the header). Never throws: any trouble → the estimate as it was. */
export async function quoteSteps(estimate: RunEstimate, ctx: QuoteCtx & { key: string; keyId?: string | null; quote?: Quoter; timeoutMs?: number }): Promise<RunEstimate> {
  try {
    const jobs = quoteJobs(estimate, ctx).slice(0, MAX_QUOTES);
    if (!jobs.length) return estimate;
    const answers = await Promise.all(
      jobs.map((j) =>
        quoteEstimate({
          key: ctx.key,
          keyId: ctx.keyId,
          model: j.model,
          body: j.body,
          base: j.base,
          ...(j.inputSeconds !== undefined ? { inputSeconds: j.inputSeconds } : {}),
          partial: j.partial,
          ...(ctx.timeoutMs !== undefined ? { timeoutMs: ctx.timeoutMs } : {}),
          ...(ctx.quote ? { quote: ctx.quote } : {}),
        }),
      ),
    );
    return applyQuotes(estimate, new Map(jobs.map((j, i) => [j.step, { estimate: answers[i], count: j.count }])));
  } catch (e) {
    console.warn(`[quote] the dry run's quote pass failed: ${e instanceof Error ? e.message : String(e)}`);
    return estimate;
  }
}

/** The user's ACTIVE key, then the quote pass (no key, or the key unreadable → the estimate unchanged). Never throws. */
export async function quoteRunEstimate(admin: SupabaseClient, userId: string, estimate: RunEstimate, ctx: QuoteCtx): Promise<RunEstimate> {
  if (!estimate.steps.some((s) => s.kind === "model")) return estimate;
  try {
    const active = await getActiveAtlasKey(admin, userId);
    if (!active) return estimate;
    return await quoteSteps(estimate, { ...ctx, key: active.key, keyId: active.id });
  } catch (e) {
    console.warn(`[quote] the key could not be read for the quote pass: ${e instanceof Error ? e.message : String(e)}`);
    return estimate;
  }
}
