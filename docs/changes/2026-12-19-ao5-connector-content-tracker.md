# AO5 · the Claude connector sends to the Content Tracker (2026-12-19)

**The ask.** Bartolic, 12-19 14:51Z, on his 93 Elena carousel picks in Saved › Elena / outdoor carousel picks: "ok can
we also send them to content tracker via mcp? … with native export on … yes i want the connector to be able to do that".
The connector had no Content Tracker tool: the send and Native Export lived only in the app's "Send to the Content
Tracker" dialog.

**The decision.** Two tools over the app's own send, no second path (`src/lib/mcp/appTracker.ts`, server 2.7.0):
- `send_to_content_tracker` — a Saved folder (id, or name / path) or up to 200 files (URLs, generation ids, `<id>#<n>`).
  `dry_run: true` runs the app's dry check (`exportOutputs` with `dry`) plus the Content Tracker's state of each file and
  answers `show_the_person` (files, character, her CT model, Native Export in words, already there / on its way / will be
  sent / can't go and why) with a confirm code. The send needs that code, the same rule as `run` (AO4): the code binds the
  files (labIds in order), the character asked, the Native Export settings, `replace` and a model the send sets
  (`confirm.ts ConfirmSend`, kept apart from a run's code by its `action` key). Then `exportOutputs` in batches of 50.
- `content_tracker_status` (read-only) — where each file is.
- Native Export **on by default**, from her saved settings (else the app's defaults), each field changeable; off with
  `enabled: false`. Her model unknown → `missing_model` with the CRM's list, no code; `ct_model` answers it and the send
  stores it on her (`setCtModel`). The gate is the app's: the token's person connected to the CRM (Settings › Trend Hub).
- A whole saved output stands for the files the app shows of it (`rowToJob`): a swap row's graded pictures only. Rows
  added from outside with two files (the 12-18 Vast Qwen 2.1 originals: `output` + `raw`, mode "model") show both, so a
  folder send takes both; name the files to send one.

**Files.** `src/lib/mcp/appTracker.ts` (new), `server.ts` (registers it, 2.7.0), `types.ts` (instructions), `guide.ts`
(a section), `confirm.ts` (`ConfirmSend`), `appRead.ts` (exports the folder helpers), `lib/ctExport/route.ts`
(`reportCtFailuresAfter`, shared with the app's send), `scripts/guard-golden.mts` (section H), docs/MCP.md, CODE_MAP.

**Gates.** tsc 0 · lint 0 errors · `guard:golden` 69/69 (H new) · `ct:golden` · `wan:golden` 7/7 · build clean.

**Migration?** None.
