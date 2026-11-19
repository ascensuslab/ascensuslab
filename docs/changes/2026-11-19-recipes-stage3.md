# 2026-11-19 · RC3 — recipes, stage 3: the connector, the switch back, Adam's note

**Why.** Stage 3 of the recipes plan (`docs/RECIPES.md`). Bartolic, 2026-11-19, after stage 2: "Can we just continue
whatever we need to do next?" — the live per-mode check skipped for now, so the switch back stays at hand.

**What changed.**
- MCP: `list_recipes` (read-only: each recipe's `settings` — its SETTINGS block —, steps, inputs, whether it is off) and
  `run_recipe {recipe, inputs, items?, …}` (runCore with `builtin:<recipe>`: the same checks, estimate, budget and answer
  as `run_workflow`). 88 → 90 tools; `run_recipe` logged as "Started a run" in Settings › Activity.
- `Recipe.settings` on every recipe (`one`: none).
- `RECIPES_OFF` (`all` or slugs): `recipeForNewRun` answers null for those, so new runs go to the graph runner.
- `docs/WORKING_TOGETHER.md`: what recipes mean for Adam's agent. `docs/MCP.md`, `MCP_CHEATSHEET.md`, CLAUDE.md counts.

**Not changed.** `run_workflow builtin:*`, Trending's copy route (it calls the run route: recipes since stage 2),
History, saved workflows.

**Proof.** mcp:workflows 173 (run_recipe's dry run = run_workflow's, an unknown recipe refused, list_recipes' six
recipes with their settings); mcp:notes 48 (90 tools); brand 52; team 301/302 — the one failure (M EM4, the invite
store's code shape) fails on main as well, before this change. workflows:parity 536; tsc 0; lint 0 errors; build clean.
**Undo.** Revert the commit.
