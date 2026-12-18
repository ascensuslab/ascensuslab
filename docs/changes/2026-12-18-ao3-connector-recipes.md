# AO3 · the connector ready for content: custom engines as recipes (2026-12-18)

**The ask.** Bartolic, 05:50Z: "okay we will be making a lot of contetn today through this please make sure everything
looks good before i start testing and custom engines.. idk what we gonna do with that like i think we should not have
custom engines in the mcp we should have the custom engine RECEPE visible so we can reproduce it but in the end we should
know mostly the final generational model prompt and inputs, the model that is being used and ofc the original video".

**The live check first (12-18, free calls only).** Every read tool answered; two price checks were right. Found:
- `find_engines` with no kind listed 30 models, all videos (the curated list leads with them): no picture model.
- `get_run`'s `open_in_app` opened the Image Studio for a Motion control run (`custom:*` is no catalog model).
- The token's jobs-at-a-time counted the whole account's jobs: at 1, Claude waited for the team's runs.
- `get_run` gave neither the final model call nor the original.

**The decision.**
- The custom engines are never run by the connector. `engine_info custom:…` = the recipe (`lib/mcp/appRecipe.ts`
  `recipeOf`): each step with `by` run / you / app / characters, plus `last_run` (the account's latest finished run: its
  original by `runFromOf`, its final call `made`). The definitions keep placeholder text for some system prompts, so the
  real words are taken from runs. `get_run { detail }` shows the run's steps with their inputs and outputs.
- `made` = model, name, prompt and settings as sent (`params.run.sent`), files from `params.run.inputs`, because `sent`
  holds Atlas's own copies (atlas-img…) and `run` refuses other hosts.
- `run` takes `source` and `recipe`. They go on `params.via` (the run and every row: `rows.ts` copies via), and `source`
  also goes on the Studio stamp (the originals stamp). `feedItems.mcpOf` reads them, so a connector run that remakes
  Motion control looks like an outside row: Side by side shows the exact original, it is named "Motion control", and
  Details says "Motion control · MCP".
- The jobs-in-flight count is per token: the token's own generations (`params.via.token`) plus its open claims.
  - TS: `countInFlight(db, user, now, tokenId)`, used by the guard's early read and the Connections panel's per-token
    "running" line.
  - SQL: `supabase/phase-ao3-token-in-flight.sql`, a new `guard_in_flight_token`. It is `claim_spend`'s live body (with
    phase-by's widened token lookup) with one line changed. **APPLIED 2026-12-18 06:50Z** on his card tap (backup
    checked; a rolled-back test claim answered ok).
- Bartolic 06:11Z, "raise the limit for owner account to unlimited": his two tokens ("Agent", "In-app agent") were set
  to no daily cap and no jobs limit (`null`) in the database. Adam's stays at $10 a day and 3 jobs.
- Bartolic 06:14Z, "ig we can have a file that gives sufficient context on everything without giving away ascensuslab
  source files?": a new `guide` tool (`lib/mcp/guide.ts`) with the app, the tools in order, her pictures, the engines
  as recipes, the money and the agency's rules, written without code. The instructions tell a new Claude to read it
  first. The same text was written to the project files as a Markdown file for a manager's Claude.
- Bartolic 06:25Z, from a blank-chat test, "is this normal? im reffering to this folder": `find_media saved` listed only
  the top-level folders (Elena, 387) and never their subfolders ("outdoor, lifestyle content", 70). It now lists all 34
  folders by path, takes `folder_name` (a name or a path, any case), and shows an open folder's subfolders. Checked on
  the live account: "outdoor, lifestyle content" opens its 70.
- Server 2.3.0. `MCP_INSTRUCTIONS` now explain the recipes and the guide.

**What the connector can't do.** Motion control's control videos (the depth V3 map on WaveSpeed, the skeleton, the face
marks) and the RunPod workers (Krea 2, Qwen 2.1) are made only by the app. A remake reuses those files from an app run
(`get_run detail`), or it sends the reel itself.

**Checked on the live account (writes refused by a proxy, `opus5-changes/2026-12-18-ao3/smoke.mts`).**
- `find_engines` now lists 15 picture models and then 15 video models.
- Every engine's recipe and last run came back. Motion control's last run `5b7c9064` shows its reel, the HappyWan call
  (prompt, 4 pictures + the face-marks depth clip, 14 s 480p), and `open_in_app` with `kind=video`.
- `detail` came to 69 k characters across 9 steps.
- A `run` dry run built from that `made` quoted $1.26, the same as the run cost, and `records` showed the source and
  recipe.
- A `custom:*` engine in `run` is refused with the way to its recipe. A missing or foreign source is refused.

**Gates.**
- tsc 0, wan:golden 7/7.
- guard-golden 42/42 (5 new F checks: the token filter and the SQL).
- feed-ui 360/360 (4 new AO3 checks).
- history-ui 160/160, characters-ui 198/198, saved 420/420, feed-lite and originals all passed, split-run 38/38.
- brand-golden 38/39: A and B repinned to 2.3.0 (AO3 REPIN). D was already red on main (`studio/enhance.ts` names a
  provider id).
- feed-finals 70/71: the voice-engine check, already red on main.
- team-golden 308/310: E and I, both already red on main.
- Lint, build and the walk are in the PR.

**After the merge (PR 517 live 06:40Z).**
- Bartolic 06:48Z, from his blank-chat test, "something failed?": Claude called `characters` with Elena's id, the first
  8 characters right and the rest made up. Every tool's `character` (`characters`, `run`, `find_media`,
  `add_generation`) now takes her name or her id (`appMedia.ts characterRef`: an exact name, or the start of exactly
  one name). A wrong one is refused with the account's characters by name and id. The guide says so.
