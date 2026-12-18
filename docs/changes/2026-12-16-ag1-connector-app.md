# AG1 · the connector reads the whole app and runs models (2026-12-16)

**The ask.** Bartolic, 15:49Z: "we need to be able to see all references when we want to we need to be able to use all
tools … instead of using atlas also i could be using the app … just as fast as the api mcp of atlas". Research first
(the Claude Doc linked in the thread "Let Claude use the whole app"), then his pick "Core: whole app + chat cards".

**The decision.** Build on MC1's server (no SDK move yet). Seven tools beside `get_studio` / `write_prompt`:
`find_engines`, `engine_info`, `characters`, `find_media`, `view_media` (read-only) and `run`, `get_run`. A run goes
through the Studio's own path, not a copy: `runDefinitionFor` (a plain model, `modelDefinition` + `buildStudioInputs`,
the Studio's stamp) or `runSystemFor` (`tool:cutout`, SAM 3). The token's guard is a new optional `gate` in
`RunStartMeta`, called in `startRun` after the worker check and before `createRun`, so a dry run and every refusal the
Studio gives come first and nothing is made when the token's cap or slot refuses. The custom engines are listed and
described but run only from the Studio until AG2 (each has its own body builder).

**Files.** `src/lib/mcp/appRead.ts`, `appRun.ts`, `appMedia.ts`, `appEngines.ts` (new); `server.ts` (registers them,
version 2.1.0), `types.ts` (instructions rewritten); `app/api/workflows/_lib/handlers.ts` (`gate`);
`lib/studio/live.ts` + `components/studio/play/StudioPlay.tsx` (the live state carries the open session, so a run lands
in it); docs `MCP.md`, `CODE_MAP.md`.

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · workflows-routes 251 · system-runs 25/25 · guard 37 ·
hardening 128/128 · studio-play 143/143 · brand-golden A + B **AG1 REPIN** (version 2.1.0, the instructions' first words);
its D (a model id in `studio/enhance.ts`) was red on main before · clean-batch G handlers + G OC1 handlers **AG1 REPIN**
(the `"gate"` in the `Pick`s, `...(gated?.params ?? {})` after `extraParams`); its last G item (store.ts `itemMachine`)
and team-golden E + I were red on main before. No paid run was made.

**Test before merge (Bartolic 12-17 01:57Z: "ok wait the mcp needs testing").** In-memory MCP client on the team
account, a proxy that refuses every DB write and captures the run row instead of writing it, Atlas keys swapped for a fake,
the worker's wake sent to a closed port (scripts in the untracked `opus5-changes/2026-12-16-ag1/`). Found and fixed:
the Studio's starting values and option check were not applied (Nano Banana 3 went out at thinking "default", the
Studio sends "high"; a bad size was sent through), a model with an optional prompt (Bria RMBG) was refused, a Smart
duration gave no word that its price is the most. Checked: the run row = the Studio's (stamp, note, model, provider,
`params.via`, character), the cap and slot refusals stop before `createRun`, 13 wrong inputs answer in words, every read
source (Trending through the store, Saved, the Feed), and the Studio page (1440 light + dark, 390, Image + Video): 0
console errors, its live state carries the open session. Not checkable here: a video's frames (this container's
ffmpeg cannot open https; over http the 4 frames come), a real paid run (Daniel's, in Claude).

**Migration?** None.
