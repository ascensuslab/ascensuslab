# CS4 · Create · Studio: Blueprint mode (2026-12-01)

Bartolic (owner), on the handoff's new section 9: "implement that too instead of old blueprint mode". Slice 4 of the
designer's handoff (`design/2026-12-01-creation-brief/handoff/studio/`, README 9a–9d, boards CB-P1 / CB-P2). Built in the
cloud, on the PR's branch, not merged without Bartolic's go.

**What it is.** The third tab of the Studio: Image | Video | **Blueprint** (`/studio/blueprint`). One blueprint on many
reels with one character = a batch. No feed: the blueprint is the page, top to bottom. The first (and for now only)
blueprint is the approved reel recipe (RL1, `src/lib/reels/definition.ts` + `src/lib/recipes/reel.ts`) for any character:
Reels → (Read the reel) → **Frame** → (Describe the frame · Clean clip · Motion script · Depth map) → **Swap** →
**Cut-out** → **Video** → (1×4 export).

**A batch is the engine's batch run.** One parent run with a child run per reel (`items`, the reel in `clip`, its
post's handle as the child's label), stamped `params.source = "batch"`, `params.batch = { v: 1, blueprint, settings }`.
Each child pauses after the step you check (`stop_after`); Run for N sets the next check's stop and continues the reels
you OK'd (`continueItems` in `lib/workflows/cancel.ts`); the last check runs on to the end. Her pictures (face, the
expressions picture Wan takes, the body pictures ★ first) are picked on the server from her character; her look is the
recipe's own (Aria's, as approved) — a per-character look comes with the Blueprints dialog. The OK of a check is the
child's `params.ok` (the checks you OK'd). Leave a reel out = cancel its run. No migration: rows and columns as they are.

**The page** (`components/studio/blueprint/`, its logic pure in `lib/blueprintMode/`):
- The line under the bar: Image | Video | Blueprint · the blueprint pick · the batch pick (New batch; this blueprint's
  batches, newest first, with where their reels wait: "9 at Swap · 1 running") · − + and sound on the same line, right.
- A new batch: the Reels row (the + cell opens the library sheet: Trending, Saved, upload; video files dropped on the row
  upload; drag to reorder; × takes one out) with the character pick in its header. The draft is kept in this browser.
- Steps you check are rows: the step, its model's mark and name, "8 of 10 OK", OK all, and a 9:16 tile per reel (12
  columns at 1440 on the middle size). Every reel keeps its column in every row. A tile: waiting, running (what it is
  doing, a sweep), ready (an empty tick box), OK (a tick), failed (the reason, where it stopped), left out (dimmed where it
  stopped, an empty place after). A row with every reel OK'd hides its ticks and says "10 OK".
- Steps that run by themselves are chips between the rows (a green tick when done for every reel; "3/10" while running).
  They sit where the recipe runs them: Clean clip and Motion script run before the swap (the drawing puts them after the
  cut-out; the recipe's order is the approved RL1 one and stays).
- A step not reached yet is a slim dashed line with its price each; the next one is solid and carries the black
  **Run for N · $X**: the chips before that step and the step, for every reel OK'd at the check before (a new batch:
  every reel in). Its price is the per-step estimate (`estimateRun`, ≈) times the reels. Nothing paid runs without it.
- A batch keeps going when the page is closed; it waits at its checks. The page reads the batch again every 3 s while a
  reel is in flight.
- Trending's and Saved's Select → "Open in Blueprints" now opens Blueprint mode with those reels as a new batch (each
  copied to our storage first, free). `/blueprints` leads to `/studio/blueprint`.

**Routes** (session, the account's own): `GET /api/blueprints/batches?blueprint=reel[&resolution=]` (the batch pick +
the price list) · `POST /api/blueprints/batches` (start: the run route's own order — key checks 428, the quote, the
member cap) · `GET /api/blueprints/batches/<id>` (the batch: its reels, their steps' states and outputs, the OKs) ·
`POST …/<id>/ok` `{ check, reels, ok }` · `POST …/<id>/run` `{ check, reels }` · leave out = `DELETE
/api/workflows/runs/<reel's run>`.

**The old Blueprints test page is gone** (`BlueprintPage`, `ReelPanel`, `StepPanel`, `ReelStrip`, `ModelMenu`, the
General and Anna-walking blueprints — in git history before this commit). Kept, because the Studio uses them:
`components/blueprints/bits.tsx` (icons), `FramePicker.tsx` (the library sheet's reel), `PromptBox.tsx` and `useTries.ts`
(Edit, Templates), `blueprints.css`; `lib/blueprints/model.ts` trimmed to the shared model-input helpers,
`lib/blueprints/index.ts` to the daily models; `/api/blueprints/frame`. An old Blueprints try in History no longer offers
"Open in Blueprints".

**Not in this slice (slice 5).** The lightbox as the check (OK · Again · Look into · Leave out, the step before beside
it); the magnifying glass (Reel N | All N, Run again, Save to the blueprint); older results; the Blueprints dialog and
the first blueprints (the depth-map swap, the room-only swap, the Aria reel). Several takes per cell, a "by reel" view and
building a blueprint stay open in the handoff.

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · blueprint-mode:golden 27/27 (new: the blueprint covers its
workflow's steps once, in order; what a press runs and where it stops; tiles, words, Run for N and its price from a
batch; the server's pure parts) · blueprints:golden 11/11 (trimmed to the shared helpers) · studio:play-golden 115/115
(repinned: an old Blueprints try opens nowhere) · shell:golden 147/147 (repinned: Blueprints → /studio/blueprint) ·
edit, history-ui, reels goldens green · build clean (studio:ui-golden needs the untracked `design/` folder, absent in
the cloud). Walk (a fake signed-in user, the batch routes mocked with sample batches cut from the 30 Nov exports,
nothing pressed that runs): 1440 light + dark and 390 — a new batch, at the swap check (a tick → "9 of 10 OK", "Run for
9"), at the video check (a failed reel with its reason, a reel left out, two running), the batch pick; 0 console errors
from the page.

## CS4c — her pictures, asked per press (2026-12-01, live fix)
Bartolic pressed Frame's Run for a batch for Katzu and got "Katzu has no expressions picture (Wan takes it with her face).
Add it in Characters first. Nothing was run." — "so wdym we need specific type of pictures to be available first … this
should be more clear to me". The batch start refused because her expressions picture was missing, although only the Video
step sends it.
- **Each press asks only for what it sends.** `CheckGroup.pictures` names the batch inputs a check's steps send (Swap: face +
  bodyRefs; Video: face + expressions; Frame and Cut-out none). A batch starts with whatever she has (null / [] for the
  rest); `ensurePictures` (server.ts) runs at each press: a missing input is looked up again in her current pictures (she
  may have added it since), patched into the parent's and every child's inputs, or the press refuses with
  `missingWords` (what, which step sends it, "Add it on her Characters page, then press Run again. Nothing was run.").
- **Expressions = her Expressions picture, else her Faces template** (`characters.templates.faces`, the 2×2 her reference
  set makes). Single expression slots (14–18, stored as extras) are not read.
- **The page shows her pictures** (`HerPictures`): under the character pick (draft) and at the top of a started batch —
  thumbs per input, which step sends it, "Faces template" when it came from there, "missing" in red, and "Add on her page".
  A row whose press would refuse says "Needs her expressions picture · Add on her page" and its Run is off.
- `src/lib/blueprintMode/pictures.ts` is pure (the page and the server read the same rules); blueprint-mode golden 30/30.
