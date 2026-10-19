// Workflows (Hairline, slice U3a 2026-10-12 — design/handoff-agent-2026-10-12/CHANGES.md §8): the library is the editor's
// sidebar now (Workflows | Nodes), so /workflows opens the sidebar's first workflow (Yours, else System) —
// src/components/workflows/editor/Editor.tsx with no id. The old library page was retired
// in U8 (2026-10-13). Shell + auth live in (app)/layout.tsx.

import Editor from "@/components/workflows/editor/Editor";
import "@/components/workflows/editor/editor.css";
import "@/components/workflows/editor/hairline-editor.css";
import "@/components/saved/saved.css"; // SV1: Save to… / the Saved clip source

export default function WorkflowsPage() {
  return <Editor id={null} model={null} />;
}
