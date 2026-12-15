# SR3 · Settings › Activity: the export (2026-12-15)

**Ask (Bartolic, 2026-12-01):** *"Activity is useless … export the logs and see the full activity of everything"*. The Settings
redesign's canvas (the one SR1 links) shows the section as an export panel; it was OK'd on 12-15 (*"looks good"*). This slice builds
it; SR1 built the frame, SR2 builds Team, SR4 Costs.

**The section** (`settings/activity/ActivitySection.tsx` + `activity.css`, owners only as before): "Activity" → the group "Export
activity" → one panel: a range (Today · Last 7 days, the default · This month · Custom, then From / To — the viewer's own calendar
days, editable on Custom), People (Everyone + the account's people; `/settings?person=<id>#activity` picks one), two tick boxes —
Events "Who did what, and when" · Runs "Each run with its cost, status, model and character", at least one — and the black "Export 2
files" (Export events / Export runs) with "CSV files, they open in Numbers or Excel". While it builds: "Your exports" with a 2 px bar
and "Preparing · N events, M runs"; then the browser downloads the files and each has a quiet Download (this visit's). The phone:
stacked, 44 px targets, 16 px inputs.

**The server:** `GET /api/account/export/events` and `GET /api/account/export/runs` (`?from=&to=&person=`, ISO instants with the
viewer's offset) answer `text/csv` as an attachment — `ascensus-events-2026-12-09-to-2026-12-15.csv` (+ the person's name). Owners
only (a manager → 403 "Only owners export the activity."); the account's rows only; at most 366 days (else 400 in words); at most
100,000 rows a file (the last line says it stopped); read a page of 1,000 at a time and streamed. RFC 4180 with a UTF-8 BOM; a cell
starting with `=` `+` `-` `@` gets a leading `'` (no formula runs). `GET /api/account/export` = the People list.
- **events.csv:** Time (UTC) · Person · Action (the log's words) · Via (app / connector) · Status (ok / failed / —) · Target ids.
- **runs.csv:** Started (UTC) · Person · What · Models · Character · Status · Cost USD · Outputs · Run id — one line per run as Costs
  groups them, the cost Costs' own number.

**One money rule:** the Costs ledger's row rule (`costRowOf`, the Wan / carousel / model-run / upscale / swap prices) moved out of
`CostsNext.tsx` and `useSpend.ts` (a client module) into the pure `src/lib/costLedger.ts`; the Costs page and the export both build
their rows with it (`useSpend` re-exports its old names). No price changed.

**Removed (no patchwork):** the WD1 list — `settings/ActivityBox.tsx`, `GET /api/account/events`, the `.co-activity` / `.av-*` rules,
`activityWords`' list helpers (`activityLineOf`, `activityText`, `activityWhen`, `nextBefore`, `ACTIVITY_ANCHOR`, `ACTIVITY_PAGE`)
and `accountEvents.readEventsQuery`. The log's writes and its words stay (the export reads them); `readEvents` now takes a range and
a person, `countEvents` is new. No migration; no route writes anything.

**Proven offline:** `npm run activity-export:golden` (new) and `team:golden` X (repinned: the owners' export replaces the list).
Contract: `docs/SETTINGS.md` "Activity export (SR3)".
