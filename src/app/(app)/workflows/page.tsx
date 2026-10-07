"use client";

// Workflows (slice U1, 2026-10-07; the designer's handoff design/handoff-workflows-2026-10-07/CHANGES.md "Workflows
// library /workflows"): the system workflows, yours, the presets you saved and every model as a one-step workflow. The page is
// src/components/workflows/WorkflowsLibrary.tsx (desktop 2e + phone 2f). Shell + auth live in (app)/layout.tsx.

import WorkflowsLibrary from "@/components/workflows/WorkflowsLibrary";

export default function WorkflowsPage() {
  return <WorkflowsLibrary />;
}
