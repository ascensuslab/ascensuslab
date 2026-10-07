// The workflow editor /workflows/<id> (slice U4, 2026-10-07 — design/handoff-workflows-2026-10-07/CHANGES.md "Editor ·
// turn 4"): `builtin:<slug>` (a system workflow — the first edit saves a copy of the user's; RAW, 2026-10-07), a saved workflow's id or slug, `new` = a blank workflow,
// `new?model=<id>` = a one-step workflow from a model. The page is src/components/workflows/editor/Editor.tsx (desktop +
// the phone's read-only view); its sheet editor.css is loaded here (the pure goldens import the editor's modules, which
// load no CSS). Shell + auth live in (app)/layout.tsx.

import Editor from "@/components/workflows/editor/Editor";
import "@/components/workflows/editor/editor.css";

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

export default async function WorkflowEditorPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const model = typeof sp.model === "string" && sp.model.trim() ? sp.model.trim() : null;
  return <Editor id={decode(id)} model={model} />;
}
