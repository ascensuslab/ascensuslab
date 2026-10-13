"use client";

// The run hand-off (Hairline U8, 2026-10-13 — HAIRLINE_PLAN D9 / D10): what is left of the Run sheet. Every opener still
// asks through the store (run/useRunSheet.ts: `runSheet.open({ workflow, presetId?, values?, items?, source? })` — the
// Agent's reviews, the editor, a Reuse); nothing is drawn here any more:
//   - a workflow → the editor with its Run popover open (`editorUrl`: /workflows/<ref>?run=1[&preset=<id>]); the editor
//     takes the request's values / items from the store (`takeHandoff`, U3a);
//   - a model (`model:<catalog id>`) → its Playground page /playground/<id> with the request's values handed over
//     (modelPageView.handOff — the page fills them once the model's inputs are read; U4). Nothing runs from here.
// Before U8 this was the Run sheet (the 2026-10-07 sheet: its form, list staging and run column — retired by U3a for
// workflows, by U4 for models) + its model sheet. Mounted once in the shell (AppShell).

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { handOff } from "@/components/playground/modelPageView";
import { editorUrl, runSheet, useRunSheet } from "@/components/run/useRunSheet";

/** /playground/<catalog id> (the page takes the catalog id as well as the id it shows) */
export const playgroundHrefOf = (modelId: string): string => `/playground/${modelId.split("/").map(encodeURIComponent).join("/")}`;

export function RunHandoff() {
  const s = useRunSheet();
  const router = useRouter();
  // a workflow's run opens in the editor, its Run popover open (the editor takes the request from the store)
  const handoff = s.handoff;
  useEffect(() => {
    if (handoff) router.push(editorUrl(handoff));
  }, [handoff, router]);
  // a model's run opens on its Playground page with the request's values
  const request = s.isOpen ? s.request : null;
  useEffect(() => {
    if (!request || !request.workflow.startsWith("model:")) return;
    const modelId = request.workflow.slice("model:".length);
    handOff(modelId, { values: request.values });
    runSheet.close();
    router.push(playgroundHrefOf(modelId));
  }, [request, router]);
  return null;
}
export default RunHandoff;
