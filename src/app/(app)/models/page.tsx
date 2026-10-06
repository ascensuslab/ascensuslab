"use client";

// Models (2026-10-07, docs/MODELS.md §5 "As built — F") — every model the agent can run, priced on the user's own key:
// the picker, the form made from the model's own inputs, the run column, the runs (the agent's and yours). The page is
// src/components/models/ModelsNext.tsx (desktop 1a + phone 1c). Shell + auth live in (app)/layout.tsx.

import ModelsNext from "@/components/models/ModelsNext";

export default function ModelsPage() {
  return <ModelsNext />;
}
