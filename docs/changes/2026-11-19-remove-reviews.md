# 2026-11-19 — Remove the Reviews board and its badge

**Ask.** Bartolic (2026-11-19): the "4" on Media › History is unclear and unused; reviewing happens outside the app
for now; the review / mark / select features left over from the in-app AI agent should go and be redesigned later.

**What the badge was.** The count of *reviews waiting* (`reviews.status = 'waiting'`): pages the agent built with
`present_review` for Daniel to pick / approve / mark at `/reviews`. Nothing in the app creates them any more except a
queued Plan's Results review, so the count only ever showed stale items.

**Removed (code, not data).**
- The badge on the Media tab, the History menu item, the phone bar and the Media sheet (`AppShell`, `Strip`, `TabBar`, CSS).
- `/reviews` and `/reviews/[id]` pages, `src/components/reviews/`, `src/lib/reviews/`, `src/app/api/reviews/**`.
  `/reviews*` and `/agent*` now redirect to `/history` (`next.config.ts`).
- The four MCP tools (`present_review`, `get_review`, `list_reviews`, `close_review`): the connector has 88 tools.
- ⌘K's "Reviews" group, the `rv_…` / "Plan 3" query words and the waiting reviews in the empty-state suggestions.
- The lightbox's review variant (Pick / Picked ✓, Space to pick, the picked rings on the strip).
- The after-run hook that turned a queued Plan into a Results review (`settleHook.ts`, `recipes/runtime.ts` — two
  try/catch blocks, nothing else in the engine changed).
- Goldens: `reviews:golden`, `reviews:ui-golden`, `mcp:reviews-golden` deleted; shell-ui, search, brand, feed-ui,
  seedance, hardening, slots-cards, team, mcp-notes repinned (no badge, 88 tools, no Reviews group).

**Kept.** The `reviews` table and its rows (nothing reads them; dropping is a separate call). History's runs listing
is untouched. Trending's Select mode and its done / queued marks, Saved, and the generations' notes and "sent" marks
(written by the MCP's `set_job_note` / `mark_sent`, no screen in the app) are untouched: they were listed back to
Bartolic to decide.
