"use client";

// The run view /runs/<id> (slice U3, 2026-10-07 — design/handoff-workflows-2026-10-07/CHANGES.md "Run view"; replaces
// the batch monitor /bulk/[id] once Daniel retires it): one view for every workflow. The page is
// src/components/runs/RunView.tsx. Shell + auth live in (app)/layout.tsx; the stylesheet is loaded here.

import { useParams } from "next/navigation";
import RunView from "@/components/runs/RunView";
import "@/components/runs/runs.css";

export default function RunPage() {
  const { id } = useParams<{ id: string }>();
  return <RunView key={id} id={id} />;
}
