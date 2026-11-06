# 2026-11-06 · WD1 — who did it, shown once the item is opened (the Feed / History lightbox, her references, the MCP's adds)

**The ask (Daniel, 2026-11-06).** "Now that we have a team, everything that is being done, there must be a log who did what. So if
somebody adds an image, it needs to be recorded somewhere who added that image. Obviously, it shouldn't be visible immediately, but
if you click on it on the lightbox, for example, it should show who added that image."

**The decision (Fable's brief, opus5-changes/2026-11-06-who-did-it-wd1/).** Saved's idiom ("Saved by Daniel · 4 Nov", TM1), applied to
three more places, TEAM MODE only, and only in the opened item — never on a tile, a row, a section's title or a header (the SR6 rule:
one row, no explainer). An individual account sees exactly what it saw before.
- **The Feed's and History's lightbox:** the last Info row **By | daniel · 5 Nov** — who started the run that made the output
  (`workflow_runs.started_by` + its `created_at`; a batch child's batch), else the row's own `generations.started_by` (a Studio
  carousel's slides — `/api/models/run`, a Playground model run). The phone's details sheet: a line under the facts, "By daniel · 5 Nov".
- **Her references' lightbox** (`/characters/<id>`): **Added by | daniel · 5 Nov** — the new `character_assets.added_by` (phase-cd)
  + the picture's `created_at`; stamped by the one insert of a reference (`charactersServer.addCharacterAsset`) from the character
  page's upload (the signed-in person) and the MCP's `character_asset_add` (the token's person). The MCP's `character_create` now
  stamps `characters.created_by` too (the route did; the tool did not).
- **Tolerance:** every new actor read asks again without the column on a 42703 / PGRST204 naming it (`team.ts missingColumn`); before
  phase-cd the character reads go again without `added_by` and the insert goes again without the stamp (once, one server warning).

**Parts 6 + 7 (Daniel, minutes later: "this should be for anything really — like when someone generates content or marks content
done" · "we just need a log on everything in the settings visible to all"; the Trending / character "Made by" rows were cut).**
`public.account_events` (phase-ce) — one row per write a person makes, ids only (never a body, a URL, a name, a prompt or a key),
from two choke points: the app's session gate `apiRoute.requireUser` (the middleware hands it the method + path; POST / PATCH /
PUT / DELETE → one row per request, `"<METHOD> <path>"` with ids as `:id`, the path's + query's ids, **status null — the attempts,
the outcome not recorded**: the routes share no wrapper that sees the answer) and the MCP's `buildServer` (every tool not declared
read-only → one row per call, 200 / 400 / 500, the answer untouched). After the response, never failing a request; the table missing
→ one warning per process. Read by `GET /api/account/events` → **Settings › Activity** (every person of the account): "daniel · 5 Nov
14:02 · Added a picture to the Library" (`activityWords.ts`; "· connector", "· failed", an unknown action in mono), Load more,
"Nothing yet.".

**Files.** `src/lib/team.ts` (TEAM_COPY `by` / `addedBy`, `whoRowOf`, `peopleNames`, `missingColumn`) ·
`src/components/lightbox/{lightboxModel.ts (LbRow.who, whoRowsOf, withWhoRow), Lightbox.tsx (data-who on the row), PhoneLightbox.tsx
(the sheet's line)}` · `src/components/feed/{feedItems.ts (FeedRunInfo.startedBy / at, starterOf, lightboxItemsOf's byOf), FeedNext.tsx
(the runs read + started_by, created_at with the fallback; stored entries before WD1 read again; useFeedRowStarters — team mode only)}`
· `src/components/history/{useHistoryRuns.ts (RUN_COLS_BY / BAR_COLS_BY + the fallback), historyModel.ts (startedBy on the run,
lbItemsOf(r, by)), HistoryPage.tsx}` · `src/components/characters/References.tsx (withAddedBy)` · `src/lib/characters.ts`
(`CharacterAsset.added_by?`) · `src/lib/charactersServer.ts` (ASSET_COLS_BY, the reads' fallback, the stamp + its retry) ·
`src/app/api/characters/assets/route.ts` · `src/lib/mcp/tools/manage.ts` · `supabase/phase-cd-character-assets-added-by.sql` + rollback ·
`docs/TEAM.md` ("Who did it (WD1)") · goldens: `scripts/{feed-ui,history-ui,team,mcp-manage}-golden.mts` (new sections, no repin).
Parts 6 + 7: `src/lib/accountEvents.ts` (new) · `src/lib/apiRoute.ts` (the gate notes) · `src/middleware.ts` (the op header — one
statement) · `src/lib/mcp/server.ts` (`logToolCalls`) · `src/app/api/account/events/route.ts` (new) · `src/lib/activityWords.ts` (new)
· `src/components/settings/{ActivityBox.tsx (new), SettingsPage.tsx, settings.css}` · `supabase/phase-ce-account-events.sql` +
rollback · `docs/SETTINGS.md` ("Activity (WD1)") · `docs/TO_IMPLEMENT.md` (the outcome of the app's rows, parked).

**Not covered / open.** The MCP's `save_to_wardrobe` (it lives in `src/lib/mcp/tools/act.ts`, not manage.ts) does NOT stamp
`wardrobe_items.uploaded_by` — a two-line change outside this slice's files. The run view `/history/<run>/<item>` shows no By (its read
is `components/runs/useRunData.ts`). Made with (the character page's outputs) shows no By. A workflow step's generations, the MCP's
direct jobs and every row before 2026-11-04 carry no actor; a removed seat's work shows no row (the browser's seed names the live
people only).

**Migrations** (FOR DANIEL TO REVIEW AND RUN, each with its rollback). `supabase/phase-cd-character-assets-added-by.sql` (`add column
if not exists added_by uuid`, no foreign key, no backfill) — until it runs: no "Added by", nothing refused.
`supabase/phase-ce-account-events.sql` (the table + the (account_id, at desc, id desc) index, RLS on, no policy) — until it runs:
nothing recorded (one server warning per process), Activity reads "Nothing yet.".

**Gates (the agent, 2026-11-06).** See opus5-changes/2026-11-06-who-did-it-wd1/REPORT-agent.md: feed:ui 293 (was 286) · history:ui 96
(92) · team 283 (245) · mcp:manage 237 (229) · mcp:read 298 · mcp:act 114 · mcp:notes 48 (92 tools, unchanged) · wan 7/7.
