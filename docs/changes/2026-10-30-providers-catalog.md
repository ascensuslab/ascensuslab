# 2026-10-30 · PV1: one catalog over the providers, the Playground's Run through the engine

**Ask.** Daniel, 2026-10-30: "in the playground section there's a lot of models … do the same thing with OpenRouter … have
multiple providers in the playground … it needs to show if it's from OpenRouter or from Atlas … everything needs to be
reproducible with workflows … we input the images, we describe them with an OpenRouter LLM, and then we generate with Atlas."

**Decision** (final, the plan's "Slice PV1"). Provider names QUIET: a badge + a filter in the Playground, named in History and
a run's details; Feed cards and editor node headers keep model names only. A Playground Run IS a one-step workflow run. The
LLM list = the curated seven as tiles + Others with search and filters over all of them. The contract and what was built:
`docs/MODELS.md` "Providers (PV1)".

**Files.**
- The one list: `src/lib/models/unified.ts` (new — `listUnified`, `getUnifiedEntry`, the chat-model and worker adapters),
  `models/types.ts` (`CatalogEntry.provider`, `LlmEntry`, `GpuEntry`, `AnyEntry`), `models/catalog.ts` (provider at load),
  `GET /api/models?providers=`, the favourites route over the one list; `models/appModels.ts` deleted.
- The engine path: `src/lib/workflows/oneStep.ts` (new — `modelDefinition` / `llmDefinition` / `inputFromField`, moved from
  the editor), `POST /api/workflows/run-definition` (new route; `handlers.ts` `startRun` + `runDefinitionRoute`), `client.ts
  runDefinition`, `jobs.ts adoptRunRows`, `RESERVED_SLUGS`, `llmEstimate.ts` (new — the estimate's math without the JSON).
- The Playground: `catalogView.ts`, `Catalog.tsx`, `ModelPage.tsx`, `modelPageView.ts`, `useModelRuns.ts`,
  `usePlaygroundData.ts`, `InputsPanel.tsx`, `playground.css`, the two pages; new `LlmModelPage.tsx`, `llmPageView.ts`,
  `usePlaygroundRuns.ts`; the editor's `?llm=` / `&advanced=1` (`useEditorState.ts`, `Editor.tsx`, the page).
- Quiet visibility: `NodeShape.model.provider` (the three nodes, `shapedNode`, `NodeCard`), `callView`, `runViewModel`,
  `useRunData`, `RunView`, `historyModel` + `useHistoryRuns` (the endpoint), `costsModel`; the words that lied — the model
  node's estimate, `modelsView.WORDS.noKey`, the MCP's `noKeyWords`, the llm node's description.
- MCP: `mcp/tools/models.ts` (`list_models.provider`, a chat model's view, `model_info` / `run_model` on one), `read.ts runView`.
- Docs: `MODELS.md` (§3E + "Providers (PV1)"), `WORKFLOWS.md` (CL / AD / EF), `MCP.md` "Models", `BRAND.md`, `CHANGELOG.md`.
- Goldens: models 164 (E) · models:page 290 (K, G) · routes 292 (F′) · mcp:models 130 (P) · catalog 55 · editor:ui 813 (N) ·
  runs:ui 117 · history:ui 90 · feed:ui 286; repins in nodes, quote, mcp:notes.

**Gates.** tsc 0 · lint 0 errors (27 old warnings) · wan 7/7 · every runnable golden green (carousel:golden and
studio:ui-golden need `design/` files this repository does not have) · build clean. Counts and the deviations from the plan:
`opus5-changes/2026-10-30-providers-catalog/NOTES.md`.

**Migration?** None. The app and the worker both change (the nodes' shapes and estimate words): the deploy carries the worker.
Live checks (Daniel): a Wan run from a model page lands in History as ONE run with its clip folded; a Gemini call from
`/playground/llm/google/gemini-3.8-flash` with a picture → the text card, History's step shows the request and the answer with
"· OpenRouter".
