> **REMOVED 2026-11-19** (Bartolic: the in-app review / mark features are leftovers of the in-app agent, not used, to be
> redesigned later — `docs/changes/2026-11-19-remove-reviews.md`). The board, the pages, `/api/reviews`, `src/lib/reviews/`,
> the four MCP tools, the History badge, the ⌘K group and the lightbox's Pick mode are gone; `/reviews*` redirects to
> /history. **The `reviews` table and its rows stay** (nothing reads them). This page is kept as the record of what it was.

# Reviews — the agent's "show me / let me pick / queue" loop, rendered by the app (Hairline A1, 2026-10-12)

The agent no longer writes HTML pages for Daniel to click through (docs/HAIRLINE_2026-10.md §5). It **presents a
review** — JSON in one of five shapes — and the app renders it at **`/reviews`** (the Agent tab until R2, 2026-10-17 — the
tab went; the strip lights History for `/reviews*`); Daniel marks it there and presses its
one button; the agent reads the marks back and acts. The four MCP tools serve Claude over MCP (the in-app agent, A3, was
retired 2026-10-15 — docs/AGENT.md). Design: round 7 `design/handoff-agent-2026-10-12/CHANGES.md` §4–§6, the phone package §2–§3. Slice
log: `opus5-changes/2026-10-12-hairline/a1/NOTES.md`.

## The loop, for an agent (ten lines)
1. Gather what Daniel asked for (sources, a plan, the outputs of a run).
2. `present_review({kind, title, character_id, workflow_id?, model?, settings?, items, note})` → `{review_id, number, url}`.
3. Tell Daniel "Plan 3 is ready" (the waiting count on History's tab and the board's "Waiting for you" column show it too).
4. `get_review({review_id, wait_seconds: 45})` — call again while `status` is `waiting`: **you are blocked**; an
   unanswered paid question is not a yes.
5. `marked` (Sources / Results / Compare / Custom: Daniel pressed Send) → act on `items[].decision` / `pick` / `rank` /
   `note` and `settings_changes`.
6. `queued` (a Plan: Daniel pressed Queue) → the app already started ONE run of the approved items (`run_ids[0]`); follow it
   with `get_run` / `wait_for_run`. Never start it again.
7. When that run settles the plan becomes `done` and the **app** presents a Results review for it (`created_by: "app"`,
   the same run id in `run_ids`) — `list_reviews({status: "waiting", kind: "results"})` finds it.
8. Results: everything not picked is a no once sent (`decision: "no"`); failed outputs read `failed`.
9. `close_review({review_id, status: "done", run_ids})` once you acted (or `cancelled`).
10. Ids are the bridge: item labels are "`{id} · {place}`", output ids "`{run}/c-NNN`" — Daniel copies them back to you.

## The table (`supabase/phase-au-reviews.sql`, applied 2026-10-12)
`reviews`: `id` uuid · `user_id` · `number` (per user and kind: "Plan 3"; unique with them) · `kind` sources | plan |
results | compare | custom · `title` · `character_id` (null) · `workflow_id` text (an id or `builtin:…`) · `model` ·
`settings` jsonb · `items` jsonb (the typed items) · `decisions` jsonb · `status` waiting | marked | queued | done |
cancelled · `run_ids` text[] · `note` · `created_by` agent | app · `created_at` · `updated_at` · `marked_at` ·
`locked_at`. RLS select-own; writes service-role (the routes + the MCP). Indexes: (user_id, status, created_at desc),
unique (user_id, kind, number), GIN (run_ids). In the Realtime publication (`/reviews` follows its rows live).

## Settings (the strip, shown once)
`{ fields: [{ key, label, kind: "seg" | "value" | "text", options?, value, reprices?: true }], estimate_usd?, budget_cap_usd? }`
- A field whose `key` is an input of the review's workflow is **sent with the run** (shared inputs): `resolution`,
  `duration`, `audio`… Others are display only ("8 at a time").
- Daniel can change a **seg** field (the segmented control). `reprices: true` → the app asks the engine for the price at
  the new value (two dry runs of the first item, free) and keeps the ratio as `decisions.estimate_factor`; when the engine
  cannot price it the factor is `null` and no price is shown (never a wrong one).
- `budget_cap_usd`: over it the strip warns "Over the $25.00 cap for this plan." and the button reads "Queue the first N ·
  ≈ $x" (the approved items in order while the sum stays within the cap — the Workflows popover's rule).
- Results: `{key: "spent_usd", kind: "value", value: 19.84}` = what the run spent (the strip, the cards).
- Custom: `{key: "instruction", kind: "text", value: "…"}` = the instruction line (rank defaults to "Click in order:
  first click is 1, the best. Click again to clear.").

## The items — one example each
Every item: `key` (unique), `label` (the id · place line), its media, its `choice`. Optional extras beyond the contract
are marked ⁺.
```jsonc
// plan  (choice "approve")
{ "key": "239d", "label": "239d · café",
  "source": { "kind": "clip", "url": "https://storage.realstagram.ai/uploads/<u>/239d.mp4", "poster": "…jpg", "seconds": 9.6 },
  "companion": { "url": "…png", "label": "frame of this video (Qwen pick)" },
  "outfit": null, "keep_own_clothes": true,
  "outfit_alternatives": [{ "id": "aa0bf343-…", "name": "black-slip-dress", "url": "…jpeg" }],
  "references": { "face": { "assetId": "…", "url": "…" }, "expressions": { "assetId": "…", "url": "…", "label": "Frame 46" } },
  "reason": "café · own clothes", "prompt": "She does the same moves…", "estimate_usd": 0.59,
  "flag": "Two people in frame",            // ⁺ drawn on the clip
  "inputs": { "clip": "…", "characters": [{ "characterId": "…" }] },  // ⁺ this item's run values; else derived
  "choice": "approve" }
// sources  (choice "use") — U10 (2026-10-14): url / poster = the feed item's media[].url / poster AS THE FEED GIVES THEM
// (the agency's media host, src/lib/trending/mediaHosts.ts — display only) or our storage; any other host is refused.
// key = the feed item's id; get_review answers `picked` (those keys, in order) — copy only them, one batch.
{ "key": "profile:instagram:DAbc123", "label": "c123 · @chxrryxft", "source": { "url": "https://ascensus-storage…/x.mp4",
  "poster": "…jpg", "seconds": 15, "platform": "instagram", "handle": "@chxrryxft", "views": 2100000 /* ⁺ */ },
  "done_for": ["<character id>"], "choice": "use" }
// results  (choice "yes_no", one mark per output id)
{ "key": "069f", "label": "069f · street", "source": { "url": "…", "poster": "…" },
  "outputs": [{ "id": "41d2/p-041", "url": "…png", "label": "before", "status": "done" },
              { "id": "41d2/p-043", "url": null, "status": "failed", "error": "Ran out of time sending the files; nothing was generated." }],
  "choice": "yes_no" }
// compare  (choice "pick_one": before | after | neither)
{ "key": "069f", "label": "069f · street", "before": { "id": "3c07/p-001", "url": "…", "poster": "…", "label": "before" },
  "after": { "id": "41d2/p-001", "url": "…", "poster": "…", "label": "28 Sep sheet" }, "choice": "pick_one" }
// custom  (choice rank | pick_one | yes_no | multi)
{ "key": "069f", "label": "069f · street", "media": { "url": "…mp4", "poster": "…", "seconds": 15 },
  "options": [{ "id": "<outfit id>", "url": "…", "label": "Red tee, light barrel jeans" }], "choice": "rank", "note": true }
```
`decisions` = `{ items: { <item key | output id>: { decision?: approved | rejected | use | skip | yes | no, pick?, rank?,
outfit?: id | null, keep_own_clothes?, note? } }, settings_changes: {…}, estimate_factor?, queued_keys? }` (`rank` also
carries a `multi` row's picks, in click order; `queued_keys` = the item keys the plan's run got, child i = key i).

## A media list with marks — custom, choice "mark" (R1, 2026-10-15)
The review of Daniel's 14–15 Oct session asked for it in several forms ("source beside result, sound on hover, click
anywhere to select, good / needs fix / skip, a note per item"). It is ONE `present_review` call, kind `custom`:
```jsonc
{ "kind": "custom", "title": "Elena · 33 results", "items": [
  { "url": "…/result.mp4", "poster": "…jpg", "label": "5e35/c-001 · gym", "pair": { "url": "…/source.mp4", "label": "Source" }, "note": "looks down at the bar" },
  { "key": "c2", "label": "5e35/c-002 · mirror", "media": { "url": "…" }, "pair": { "url": "…" }, "meta": "…", "choice": "mark" } ] }
```
The shorthand (the first item) = url / poster → `media`, a string `note` → `meta` (the agent's line under the card), no
`key` → its place ("1", "2", …), no `choice` + a url → `"mark"`. A mark item has no `options`; `pair` is drawn LEFT of
`media`. The page (`templates.tsx` MarkList): a grid of cards (≥ 300 px — 4 a row at 1440; one a row on the phone), the two media side by
side, each plays WITH SOUND on hover (VideoStill `sound`; a browser that refuses unmuted play plays it muted) — the phone:
a ▶ per media; a click anywhere on the card = Good (again = clear); the marks Good · Needs fix · Skip under it; the
owner's note field always there; the filter All · To mark · Good · Needs fix · Skip + "3 good · 2 need a fix"; the
button "Send N marks". `decisions.items[key].decision` = `good` | `fix` | `skip` (counts: good = yes, fix / skip = no);
`get_review` answers per item `{key, label, mark: good | fix | skip | null, note?}`.

## The tools (`src/lib/mcp/tools/reviews.ts`)
| Tool | Takes | Answers |
|---|---|---|
| `present_review` | kind, title, character_id?, workflow_id? (required for a plan), model?, settings?, items (1–200), note? | `{review_id, number, url: "/reviews/<id>", status: "waiting"}`; bad shapes → every problem in words, nothing saved |
| `get_review` | review_id, wait_seconds? ≤ 45 | the review: status, counts {to_mark, yes, no, failed, total}, estimate_usd (a plan), settings_changes, items with the effective marks (a plan: the outfit it goes with now / keep_own_clothes), run_ids, `next` |
| `list_reviews` | status?, kind?, limit ≤ 50, cursor? | `{reviews: [{review_id, number, kind, title, status, counts, run_ids, created_by, created_at}], next_cursor}` |
| `close_review` | review_id, status done / cancelled, run_ids? | `{review_id, status, run_ids}` |
All free; not stopped by the Agent switch (no spend). A queued plan closes on reads too (`settleDue`).

## Routes (`src/app/api/reviews/`)
- `GET /api/reviews?status&kind&cursor&limit` → `{reviews, names {characters, workflows, runs}, next_cursor, tools}` (`tools` =
  the MCP server's live tool count — the Agent tab's Connect button showed it; no UI reads it since R2).
- `GET /api/reviews/[id]` → `{review, names}`.
- `PATCH /api/reviews/[id]` `{items?: {key: mark | null}, settings_changes?}` while waiting (409 once locked); merged over
  the row's version (`updated_at`) — a clash merges again; the client sends one PATCH at a time.
- `POST /api/reviews/[id]/queue` (a plan): LOCKS first (conditional on waiting), then ONE run through the workflows run route
  (`runWorkflowRoute` as the user: its validation, its estimate, the worker's wake; the inline advance is skipped — the
  page nudges `/api/workflows/advance`, which carries the ffmpeg tracing; the tick takes the rest), `run_ids`, `queued`.
  A refused run puts the plan back to waiting with its marks. D16: no confirm.
- `POST /api/reviews/[id]/send` (the other kinds): `marked`, locked.

## The settle
`src/lib/workflows/settleHook.ts` → `afterRunSettled(admin, user, runId)` after every workflow row settles: one cheap read of
the user's queued plans; when the plan's run (the batch parent) has ended: the plan → `done`, and the app presents
"Results {n} · run {id}" — child i ↔ `queued_keys[i]`, every job its steps linked = an output (`{run}/c-NNN`, the poster,
failed with its error), `spent_usd` from the run's cost, the note "Run fde5 settled: 26 finished, 2 failed, $19.84." Made
once (a Results review holding that run id). In trigger mode, and for a run that ended in the tick, the read path
(`settleDue` on the list / one review / get_review) does the same.

## Sources, as built in U10 (2026-10-14 — Daniel: "the selection needs to be more visible, I should be able to play the videos")
- The loop: list the reels → present the Sources review from the feed's own URLs (no copies) → the owner picks → get_review
  `picked` → copy_trending_media `{items}` ONE batch (6 side by side) → the Plan with the copies. Nothing on the server ever
  fetches a feed URL from a review (every run still takes only our own files).
- The page: ONE grid of every reel at full width (no columns), tiles ≥ 280 px (4 a row at 1440; 2 on the phone), 9:16, the
  real poster; the filter All · Picked · Skipped above it; ✓ = Picked (a 2 px --m-ink ring + a 24 px ink disc + "Picked"),
  ✕ = Skipped (55 % + a small ✕ disc), again = undo; "3 picked · 27 not" beside the primary "Send 3 picks"; hover plays the
  clip muted (desktop), a tap on ▶ plays / pauses it (phone), elsewhere opens the lightbox.
- The lightbox (`variant: "review"` + `pick`): "Pick" / "Picked ✓" in the top bar and the panel's first row, Space toggles,
  ← → in the review's order, Esc back with the marks; the strip rings the picks; the phone's action bar carries it.

## The UI (`src/components/reviews/`)
`/reviews` = the board (`ReviewsBoard.tsx`: by state, newest first, Any kind / Any character; empty: "No reviews yet" +
Connect → `/settings#connect` — ST1, 2026-11-05; the phone: a pushed screen, Back → History), `/reviews/[id]` = an opened review
(`ReviewPage.tsx` + `templates.tsx`; Back / "Reviews" / Esc → `/reviews`). **R2 (2026-10-17, Daniel: "remove the agent tab
completely"):** the Agent tab's Thread, its Thread | Reviews switch and the Connect button went; `/agent` → `/reviews` and
`/agent/reviews/:id` → `/reviews/:id` redirect (next.config.ts); Connect is the "Claude connector" box on Costs
(`src/components/costs/ConnectPanel.tsx`; on Settings since ST1, 2026-11-05). Slice logs: `opus5-changes/2026-10-12-hairline/a1/NOTES.md` (every decision the
design left open), `opus5-changes/2026-10-17-agent-tab/NOTES.md` (R2).
