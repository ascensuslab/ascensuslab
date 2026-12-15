"use client";

// Costs' LEDGER (moved out of CostsNext.tsx by SR4, 2026-12-15, unchanged): ONE read of the completed, unarchived generations
// since the earliest day either range needs (ledgerSince), each row's money by the Costs page's rules — the Atlas line =
// params.atlasUsd (an upscale's estimate when unstamped), the OpenRouter line = the LLM money the row carries (a Wan row's
// Gemini analysis, a carousel's reading, the swap writer's), the RunPod line = the swap's GPU seconds — with the run, the
// workflow and the character it came from. The Costs page (CostsNext.tsx) and Settings › Costs (the month's number,
// costsView(…, "month", …).total) both read it, so the app has ONE money rule. The words are costsModel.ts's.

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { pageAll } from "@/lib/pageAll";
import { isWanRow, rowUsd, wanAnalysisUsd, wanAtlasUsd, type SpendRow } from "@/lib/useSpend";
import { upscaleOf, upscaleUsdOf } from "@/lib/upscaleView";
import { characterAvatar, fetchCharacters } from "@/lib/characters";
import { barWorkflowOf, stillOf } from "@/components/history/historyModel";
import { ledgerSince, type CostRow } from "@/components/costs/costsModel";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
type LedgerGen = SpendRow & { id: string; created_at: string; batch_id?: string | null };
type RunRef = { id: string; parent_run_id: string | null; name: string | null; workflow_id: string | null; workflow_slug: string | null; characterId: string | null };
const VIDEO_RE = /\.(mp4|webm|mov)(\?|#|$)/i;

/** a Wan video's seconds: the bar's settings.duration, a model run's duration input (or what it sent) */
function wanSeconds(p: Obj): number | null {
  const set = isObj(p.settings) ? p.settings : {};
  const run = isObj(p.run) ? p.run : {};
  const ins = isObj(run.inputs) ? run.inputs : {};
  const sent = isObj(run.sent) ? run.sent : {};
  for (const v of [set.duration, ins.duration, sent.duration]) {
    const n = typeof v === "number" ? v : Number(v);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
}
/** a positive finite number, else 0 */
const posNum = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);
const isWanVideo = (p: Obj): boolean => {
  if (p.wan) return true;
  const run = isObj(p.run) ? p.run : null;
  return !!run && run.kind === "video" && /^wan\b/i.test(str(run.name));
};

/** the ledger (null while it is read); read again on "credits-changed" (work that lands: a submit, a refund) */
export function useCostLedger(): CostRow[] | null {
  const [rows, setRows] = useState<CostRow[] | null>(null);
  useEffect(() => {
    let on = true;
    const load = async () => {
      const sb = createClient();
      const since = new Date(ledgerSince(Date.now())).toISOString();
      // paged past the PostgREST 1,000-row clamp; archived rows are not counted
      const gens = await pageAll<LedgerGen>((from, to) =>
        sb
          .from("generations")
          .select("id, mode, prompt, params, image_urls, created_at, batch_id")
          .eq("status", "completed")
          .is("archived_at", null)
          .gte("created_at", since)
          .order("created_at", { ascending: false })
          .range(from, to)
          .returns<LedgerGen[]>(),
      );
      // the workflow runs the rows came from (a batch child names its parent): the workflow's name, the character
      const runIds = [...new Set(gens.map((g) => (isObj(g.params) && isObj(g.params.workflow) ? str(g.params.workflow.runId) : "")).filter(Boolean))];
      const runs = new Map<string, RunRef>();
      for (let i = 0; i < runIds.length; i += 150) {
        const { data } = await sb
          .from("workflow_runs")
          .select("id, parent_run_id, name:definition->>name, workflow_id, workflow_slug, characterId:inputs->>characterId")
          .in("id", runIds.slice(i, i + 150));
        for (const r of (data ?? []) as unknown as RunRef[]) runs.set(r.id, r);
      }
      const chars = await fetchCharacters().catch(() => []);
      const byId = new Map(chars.map((c) => [c.id, { name: c.name, avatar: characterAvatar(c) }]));
      const byName = new Map(chars.map((c) => [c.name.toLowerCase(), { id: c.id, name: c.name, avatar: characterAvatar(c) }]));
      const out: CostRow[] = gens.map((g) => {
        const p = isObj(g.params) ? g.params : {};
        const row = { mode: g.mode, prompt: g.prompt, params: g.params, image_urls: g.image_urls };
        const keyUsd = upscaleOf(row) ? (upscaleUsdOf(row) ?? 0) : isWanRow(row) ? wanAtlasUsd(row) : 0;
        // the rest is on the user's other keys — the LLM money a row carries (a Wan row's analysis, a
        // carousel's reading, the swap writer's) on OpenRouter, a swap's GPU seconds on RunPod
        const llmUsd = isWanRow(row) ? wanAnalysisUsd(row) : posNum(p.analysisUsd) + (isObj(p.promptMeta) ? posNum(p.promptMeta.usd) : 0);
        const gpuUsd = isObj(p.swap) ? rowUsd(row) : 0;
        const appUsd = llmUsd + gpuUsd;
        const rid = isObj(p.workflow) ? str(p.workflow.runId) : "";
        const run = rid ? runs.get(rid) : undefined;
        const bar = barWorkflowOf({ mode: g.mode, model: null, params: p });
        const job = isObj(p.job) ? p.job : {};
        const ch0 = Array.isArray(job.characters) && isObj(job.characters[0]) ? (job.characters[0] as Obj) : {};
        const runP = isObj(p.run) ? p.run : {};
        const cid = str(p.characterId) || str(runP.characterId) || run?.characterId || null;
        const cname = str(ch0.name) || str(runP.characterName) || null;
        const hitId = cid ? byId.get(cid) : undefined;
        const hitName = !hitId && cname ? byName.get(cname.toLowerCase()) : undefined;
        const c = hitId ?? hitName;
        const url = g.image_urls?.[0] ?? null;
        return {
          id: g.id,
          at: g.created_at,
          keyUsd,
          appUsd,
          byProvider: { atlas: keyUsd, openrouter: llmUsd, runpod: gpuUsd },
          workflow: run?.name || bar.name,
          workflowRef: run ? (run.workflow_id ?? run.workflow_slug) : bar.ref,
          characterId: hitName ? hitName.id : cid,
          character: c?.name ?? cname,
          avatar: c?.avatar ?? null,
          thumb: stillOf(url),
          group: run ? (run.parent_run_id ?? run.id) : (g.batch_id ?? g.id),
          video: !!url && VIDEO_RE.test(url),
          wan: isWanVideo(p) ? { seconds: wanSeconds(p), analysisUsd: wanAnalysisUsd(row) } : null,
        };
      });
      if (on) setRows(out);
    };
    void load();
    // the chip's cadence: work that lands (submit / refund) refreshes the page too
    const onChange = () => void load();
    window.addEventListener("credits-changed", onChange);
    return () => {
      on = false;
      window.removeEventListener("credits-changed", onChange);
    };
  }, []);
  return rows;
}
