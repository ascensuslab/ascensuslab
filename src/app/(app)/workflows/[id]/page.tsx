// The workflow editor /workflows/<id> (Hairline, slice U3 2026-10-12 — CHANGES §8; before: slice U4, 2026-10-07 — design/handoff-workflows-2026-10-07/CHANGES.md "Editor ·
// turn 4"): `builtin:<slug>` (a system workflow — the first edit saves a copy of the user's; RAW, 2026-10-07), a saved workflow's id or slug, `new` = a blank workflow,
// `new?model=<id>` = a one-step workflow from a model (PV1: `&advanced=1` — its advanced fields too, the Playground's Run's
// own definition), `new?llm=<id>` = a chat model's one-step workflow (PV1 — the LLM page's "Use in a workflow"). The page is src/components/workflows/editor/Editor.tsx (desktop +
// the phone's read-only view); its sheet editor.css is loaded here (the pure goldens import the editor's modules, which
// load no CSS). Shell + auth live in (app)/layout.tsx.

import Editor from "@/components/workflows/editor/Editor";
import ReuseFrom from "@/components/run/ReuseFrom";
import "@/components/workflows/editor/editor.css";
import "@/components/workflows/editor/hairline-editor.css";
import "@/components/saved/saved.css"; // SV1: Save to… / the Saved clip source

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
  // PV1: the Playground's "Use in a workflow" — the same one-step definition its Run sends
  const llm = typeof sp.llm === "string" && sp.llm.trim() ? sp.llm.trim() : null;
  const advanced = sp.advanced === "1";
  // Hairline (U3a): ?preset=<id> opens the workflow with that preset; ?run=1 opens its Run popover (the Run sheet's
  // openers land here — useRunSheet's hand-off)
  const preset = typeof sp.preset === "string" && sp.preset.trim() ? sp.preset.trim() : null;
  const run = sp.run === "1";
  // U8 (2026-10-13): ?from=<generation id> = "Reuse exact inputs" (the retired Studio's /?reuse=): that row's values
  // prefill the Run popover (ReuseFrom → the run store's hand-off, taken by the editor)
  const from = typeof sp.from === "string" && UUID_RE.test(sp.from.trim()) ? sp.from.trim().toLowerCase() : null;
  return (
    <>
      <Editor id={decode(id)} model={model} llm={llm} advanced={advanced} preset={preset} run={run} />
      {from && <ReuseFrom from={from} workflow={decode(id)} />}
    </>
  );
}
