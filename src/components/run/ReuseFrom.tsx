"use client";

// "Reuse exact inputs" → the workflow editor with its Run popover prefilled (Hairline U8, 2026-10-13 — UX_MAP
// "Cross-cutting": the Studio's `/?reuse=<id>` is retired; `/` turns it into /workflows/<built-in>?run=1&from=<job id>).
// Rendered by the editor's page when `from` is given: the row is read under the user's own rows (RLS), its values are
// rebuilt by presetFromRow (the inverse of the bars' Reuse) with the lookups that turn its pictures back into ids (the
// characters with their versions, the wardrobe, the workflow run that made it — then ITS inputs exactly), and handed to
// the editor through the run store (runSheet.open → RunHandoff → the editor's takeHandoff → the popover). A row the
// workflow cannot take (another built-in's, not the user's, gone) hands nothing: the popover opens as ?run=1 alone.

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import { ROW_COLUMNS, type GenRow } from "@/lib/jobs";
import { fetchCharacters } from "@/lib/characters";
import { fetchWardrobe } from "@/lib/wardrobe";
import { presetFromRow, type PresetLookups } from "@/lib/workflows/presets";
import { feedRunOf } from "@/components/feed/jobsView";
import { runSheet } from "@/components/run/useRunSheet";

export default function ReuseFrom({ from, workflow }: { from: string; workflow: string }) {
  useEffect(() => {
    let on = true;
    void (async () => {
      const supabase = createClient();
      const { data } = await supabase.from("generations").select(ROW_COLUMNS).eq("id", from).maybeSingle();
      const row = data as GenRow | null;
      if (!on || !row) return;
      const runId = feedRunOf(row)?.runId ?? null;
      const [characters, wardrobe, runs] = await Promise.all([
        fetchCharacters().catch(() => undefined),
        fetchWardrobe().catch(() => undefined),
        runId
          ? supabase
              .from("workflow_runs")
              .select("id, workflow_slug, inputs")
              .eq("id", runId)
              .then((r) => (r.data ?? []) as NonNullable<PresetLookups["runs"]>)
          : Promise.resolve(undefined),
      ]);
      const draft = presetFromRow(row, { characters, wardrobe, runs });
      if (!on || !draft || draft.workflow !== workflow) return;
      runSheet.open({ workflow, values: draft.values, source: "lightbox" });
    })();
    return () => {
      on = false;
    };
  }, [from, workflow]);
  return null;
}
