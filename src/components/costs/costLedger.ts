"use client";

// Costs' LEDGER hook (moved out of CostsNext.tsx by SR4, 2026-12-15): ONE read of the completed, unarchived generations since
// the earliest day either range needs (ledgerSince), each row's money by the ONE rule in src/lib/costLedger.ts (SR3, pure: the
// Atlas line = params.atlasUsd, an upscale's estimate when unstamped; the OpenRouter line = the LLM money the row carries; the
// RunPod line = the swap's GPU seconds) with the run, the workflow and the character it came from. The Costs page
// (CostsNext.tsx), Settings › Costs (the month's number, costsView(…, "month", …).total) and Settings › Activity's runs export
// (server side, lib/activityExportServer.ts) all count with costRowOf, so the app has ONE money rule. The words are costsModel.ts's.

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { pageAll } from "@/lib/pageAll";
import { characterAvatar, fetchCharacters } from "@/lib/characters";
import { LEDGER_GEN_COLS, LEDGER_RUN_COLS, costRowOf, ledgerCharactersOf, ledgerRunIdOf, type LedgerGen, type LedgerRun } from "@/lib/costLedger";
import { ledgerSince, type CostRow } from "@/components/costs/costsModel";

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
          .select(LEDGER_GEN_COLS)
          .eq("status", "completed")
          .is("archived_at", null)
          .gte("created_at", since)
          .order("created_at", { ascending: false })
          .range(from, to)
          .returns<LedgerGen[]>(),
      );
      // the workflow runs the rows came from (a batch child names its parent): the workflow's name, the character
      const runIds = [...new Set(gens.map(ledgerRunIdOf).filter(Boolean))];
      const runs = new Map<string, LedgerRun>();
      for (let i = 0; i < runIds.length; i += 150) {
        const { data } = await sb.from("workflow_runs").select(LEDGER_RUN_COLS).in("id", runIds.slice(i, i + 150));
        for (const r of (data ?? []) as unknown as LedgerRun[]) runs.set(r.id, r);
      }
      const chars = await fetchCharacters().catch(() => []);
      // the rows → the ledger (lib/costLedger.ts — the one money rule)
      const idx = ledgerCharactersOf(chars.map((c) => ({ id: c.id, name: c.name, avatar: characterAvatar(c) })));
      const out: CostRow[] = gens.map((g) => costRowOf(g, runs.get(ledgerRunIdOf(g)), idx));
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
