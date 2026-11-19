# 2026-11-19 · RC4a — recipes, stage 4 (part a): the workflow editor and authoring removed

**Why.** Stage 4 of the recipes plan (`docs/RECIPES.md`), approved by the owner: the Studio modes run as code recipes
(`src/lib/recipes/`), so the visual editor and the tools that write workflow definitions have nothing left to serve.
This slice removes the editor and authoring only; the graph runner itself is changed separately (the rest of stage 4).

**What went.**
- The pages `/workflows` and `/workflows/[id]` and the editor (`src/components/workflows/**`, `libraryView.ts`,
  `components/run/ReuseFrom.tsx`). `/workflows` and `/workflows/*` now 308 to `/studio` (`next.config.ts`).
- Workflows in the navigation (`dest.ts`: Create = Studio · Playground), the ⌘K Workflows group, the Playground's
  "Use in a workflow", the Studio's "Open the workflow", and every link to `/workflows/<ref>` (History list, board and
  lightbox, the run view, the Feed's lightbox, Costs' By workflow): the workflow's name stays, as plain text.
- The authoring routes: `POST /api/workflows`, `POST /api/workflows/validate`, `PATCH` / `DELETE /api/workflows/[id]`,
  `POST /api/workflows/[id]/restore`, `GET /api/workflows/export/[id]`, `POST /api/workflows/import`; their handlers,
  the client helpers and `src/lib/workflows/exportImport.ts`; `brand.ts isOwnExportApp`.
- MCP: `validate_workflow`, `save_workflow`, `delete_workflow`, `restore_workflow`, `export_workflow`,
  `import_workflow` — 90 → 84 tools.
- The goldens `editor:ui-golden` and `workflows:library-ui-golden` (their callView section moved to `runs:ui-golden`).

**What stays.** `GET /api/workflows` (the built-ins and presets only), `GET /api/workflows/[id]` (the Studio's
Prepare and Trending's copy read it), `[id]/run`, `run-definition` (the Playground), `runs/*`, `presets/*`, `advance`,
`tick`. `list_workflows` (system workflows only), `get_workflow`, `run_workflow`, `run_preset`, the run tools, the
recipes tools. `AnchoredPop` moved to `src/components/ui/`; `namesAgree` / `shortModelName` to
`src/lib/workflows/modelNames.ts`.

**Saved workflows no longer run.** The run route, `run_workflow` and `run_preset` refuse a ref that is not
`builtin:<slug>` with 400 / a refusal: "Saved workflows no longer run. Use a Studio mode or a recipe (list_recipes)."
(`SAVED_NO_RUN`, `src/lib/mcp/tools/workflows.ts`). An unsaved definition still runs (`run-definition`,
`run_workflow {definition}`). The `workflows` table and its rows are untouched.

**Left for the runner side.** `store.ts`' `saveWorkflow`, `archiveWorkflow`, `listWorkflows`, `hide/restoreSystemWorkflow`,
`hiddenSystemSlugs` and `SYSTEM_WORDS.hidden` / `copied` have no caller in the routes or the MCP any more;
`components/run/` (RunPopover, RunPresetDialog, the useRunSheet hand-off, `run-sheet.css`) has no opener left in the app.

**Proof.** workflows:routes 238 · mcp:workflows 148 · mcp:notes (84 tools) · team 301/302 (M EM4 fails on main too) ·
brand · history:ui 96 · feed:ui 293 · models:page 320 · runs:ui · search · shell · workflows:presets · workflows:parity;
tsc 0 · lint 0 errors · wan 7/7 · build clean.
**Undo.** Revert the commit.
