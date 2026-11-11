# Realstagram over MCP — the cheat sheet (R1, 2026-10-15)

One line per tool, 92 tools (SV1, 2026-10-19: + the eight Saved tools; AR5, 2026-10-24: + list_feed · feed_trash · feed_restore). Connect: Settings › Claude connector (`/settings#connect` — ST1, 2026-11-05; the account menu's Connect — the URL `https://www.realstagram.ai/api/mcp/<token>`).
The details: docs/MCP.md (every tool), docs/REVIEWS.md (the review shapes), docs/WORKFLOWS.md (the engine).

**The three things that matter**
1. **Free vs paid.** Reading, listing, reviews, dry runs, copies, labels, notes, exports, saves are free. Paid ($) = the
   generate / run / upscale / carousel tools and `continue_run` — billed to the active Atlas key, checked first against this
   token's daily cap and the jobs-in-flight limit. `write_video_prompt` costs ≈ $0.01 (Gemini, on the owner's OpenRouter key).
   `dry_run: true` prices any run for free.
2. **Short ids work everywhere.** A run = its first 4 hex (`5e35`); an output = `5e35/c-005` (item 5 of run 5e35; `p-` for a
   picture). get_run · wait_for_run · cancel_run · continue_run · get_job · wait_for_job take a uuid, 4+ hex of it, or an
   output id. Two matches = refused in words ("give more of the id").
3. **A timeout is not a stop.** A call that times out on your side keeps running on the server; a created run starts its
   paid steps in `wait_for_run` (else within a minute). `timed_out: true` = still going — call again, or `list_runs` /
   `list_jobs` later. Answers are compact; `full: true` gives everything (every step's request / response).

## From a Trending selection to videos (three steps)
1. **Daniel:** Trending (or a profile's library) › Select › click the reels › **Copy ids** → paste them in the chat (one id
   a line: `-1004285810078:3492`, `profile:instagram:DeaTVSPP0SO`).
2. **Claude:** `get_trending_item {ids: [ … as pasted … ]}` → each item's `url` (our storage when `on_our_storage` is true —
   nothing to copy), `seconds`, `for` (the character it is for), `done_for`, `copies`; gone ids under `missing`. An item not on
   our storage: `copy_trending_media {items}` first.
3. **Claude:** `run_workflow {id: "builtin:video", items: [{clip: <url>, characters: [{characterId: <for.id>}], label: <id>}, …]}`
   (`dry_run: true` prices it first, free) → `wait_for_run` → the compact answer's `items[].outputs[].url`.

## See
- `list_trending` — the agency feed, newest first (`todo_for` = one model's queue; `media[].url` = the agency's links).
- `get_trending_item` — what the owner selected (Copy ids) → the items, ready to run: `id` or `ids` (1–50), compact, url on our storage, For, done_for, copies; gone ids under `missing`.
- `list_profiles` — the profiles the agency follows.
- `list_profile_library` — one profile's reels or posts.
- `list_agency_names` — the agency's model names ↔ our characters.
- `list_account_types` — the agency's account types (categories of accounts) by country: models, accounts + status, reels (`country`, `model`, `full`).
- `list_feed` — the Feed as the owner sees it: no failed / cancelled job, nothing in Trash (`include: "trash"` adds the Trash, each with `trashed_at`).
- `list_jobs` — every job, newest first, compact — History's record: failed ones and the ones in Trash too (`workflow_run` groups by run; `since` by day).
- `get_job` — one job: status, outputs, poster, cost, error (`full: true` = prompt, settings, references).
- `wait_for_job` — waits ≤ 50 s for a job, then answers like get_job.
- `list_runs` — History: the workflow runs, newest first.
- `get_run` — one run, compact: per item the output id, label, status, outputs, cost, error.
- `wait_for_run` — starts a waiting paid step, waits ≤ 50 s, answers like get_run.
- `reconcile` — asks the providers for news on running jobs.
- `list_carousels` · `get_carousel` · `get_carousel_batch` — carousels, one carousel, one carousels batch.
- `list_characters` — the characters with every picture version, defaults, notes; each picture's `slot` (1–18) and `nobg_url` (SL1).
- `list_wardrobe` — the Library: outfits, backgrounds, props, folders, tags, labels.
- `list_models` · `model_info` — the model catalog; one model's inputs and prices.
- `list_workflows` · `get_workflow` · `list_presets` — the workflows, one definition whole, saved presets.
- `get_copy_job` — a batch copy's progress.

## Pick (sources, characters, wardrobe — all free)
- `copy_trending_media` — copies a feed item's files to our storage (one now, or a batch of ≤ 50 in the background).
- `trim_clip` — cuts a clip to a new mp4 (Wan takes ≤ 14 s).
- `presign_upload` — Claude Code only: a URL to PUT a local file to our storage.
- `mark_done` · `unmark_done` · `mark_trending` — done marks per character / at the agency.
- `character_create` · `character_update` · `character_delete` — characters.
- `character_asset_add` · `character_asset_update` · `character_asset_delete` — a character's pictures by kind: face / body / expressions (versions, one ★ each) and **extra** (EX1, 2026-10-25: any other picture of hers — a full sheet, an angle, a tattoo; `label` REQUIRED, never the ★; AR1's solo / full sheets are extras "Solo sheet" / "Full sheet" since phase-bp). Refused in words: an extra without a label ("An extra needs a label."), `make_default` / `is_default` on an extra, an extra's label cleared; before phase-bp is applied the add answers "the extras migration is not applied yet". **Slots** (SL1, 2026-11-11): her 18 reference slots (01 Face front … 18 Looking up and away; 01 = the face ★, 08 = the body ★, the rest extras named by the slot) — `character_asset_add` `slot` (role then optional), `replace`, `nobg_url` (her folder only, a PNG — its file is read); a filled slot → extras as "{name} 2"; `character_asset_update` `slot` (a filled one swaps) / `slot: null` (Move to Extras), alone; a slot's ★ / use / label are fixed; deleting a slotted picture promotes nothing; before phase-cf: "the slots migration is not applied yet (…)".
- `save_to_wardrobe` — one of your pictures into the Library.
- `wardrobe_update` · `wardrobe_move` · `wardrobe_rename_folder` · `wardrobe_delete` — the Library's items and folders.
- `wardrobe_label` · `wardrobe_label_many` — labels and tags.

## Save (the owner's Saved folders — pointers to trending reels, PI1 to one picture of a post (`<id>#<n>`), and, SO1, to the owner's own jobs; nothing copied; all free — docs/SAVED.md)
- `list_saved_folders` — the folders in tree order: id, path ("Anna/walking reels"), level, reels, outputs, own.
- `list_saved` — a folder's reels (or every saved reel): id · type · picture (n, 1-based — a post's picture saved by itself; null = the whole post / a reel) · pictures (the post's count) · handle · seconds · folder · also_in · for · note · done_for, + `outputs` (the saved jobs, get_job's view + saves) (`recursive`, `type` incl. "output", `character`, `limit`).
- `save_items` — trending `ids` and / or `job_ids` into a folder (id or path; missing levels created); one already there = `already`. **One picture of a post: `"<post id>#<n>"`, n 1-based as the lightbox shows it** (`#2` = the second picture) — its own save; past the post's end → `missing`.
- `unsave_items` — take reels / jobs out of one folder (the pointers only); `"<id>#<n>"` = that picture's save only.
- `move_saved` — reels / jobs from one folder to another (`to` created when missing); `"<id>#<n>"` = that picture's save only.
- `create_saved_folder` · `rename_saved_folder` · `delete_saved_folder` — folders by path / id; delete holding saves needs `force`.
- `feed_trash` — jobs out of the Feed into Saved › Trash; nothing deleted (History and Costs keep them) → `{trashed, already, missing}`.
- `feed_restore` — jobs back from Trash into the Feed (Trash's one action; never emptied) → `{restored, already, missing}`.

## Make
- `write_video_prompt` — the Wan prompt the analysis would write, nothing sent (≈ $0.01).
- `generate_video` $ — one Wan 3.0 video of a character from one clip. EX2 (2026-10-25): `ref_assets` = the picture per slot (any of hers — her "Full sheet" extra may be the face; the face required); her extras go in `misc` with their labels (to Wan an extra IS a labelled reference). `run_workflow builtin:video` / `builtin:seedance` take them by id on the character entry: `characters: [{ characterId, refAssets, extras: [ids] }]` — Wan: the first props (≤ 6 with `props`); Seedance: references after the outfit, named by their labels.
- `generate_image` $ — a character into a photo (Qwen 2.1). `ref_assets {face?, body?, expressions?}` = the three SLOTS, each a position that takes ANY picture of hers by id (EX1: her "Full sheet" extra as the face) — `face` required (omit = her ★), `body` / `expressions` omit = her ★ · null = not sent; `character_extras` = her extras by id (labelled; ≤ 5 with `extra_urls`). What goes is numbered `<image2>…` in the fixed order (face, body, expressions, the outfit, her extras, the extras) with no gaps (≤ 10 pictures with the photo); the writer's sheet follows (a slot holding another kind: "— here her "Full sheet"; use the face on it."). `run_workflow builtin:image` takes the same `refAssets` (ids or URLs) + `extraAssets` (her extras' ids).
- `upscale_video` $ — 720p / 1080p at 60 fps.
- `run_model` $ — any model of the catalog.
- `plan_carousel` — a carousel's slides and price, free · `generate_carousel` $ · `carousel_again` $ · `retry_carousel_slide` $.
- `create_carousel_batch` — a batch of photos × one character, nothing sent · `run_carousel_batch` $ · `cancel_carousel_batch`.
- `run_workflow` $ — a workflow (builtin:video, builtin:seedance, …, yours or a definition); `items` = a batch; `dry_run` prices it; `stop_after` pauses.
- The Studio's Prepare for the agent (docs/STUDIO.md): `run_workflow` with `stop_after: "prompt"` (Video · Wan 3.0) or `"settings"` (Seedance 2.5) → `get_run` → edit the prompt → `run_workflow` again with `promptOverride` (+ `analyze: false` for Wan) → `cancel_run` the paused one.
- `run_preset` $ — a saved preset, with overrides.
- `continue_run` $ — the rest of a paused run.
- `cancel_run` — stops a run (`confirm: true`); jobs already sent finish and are billed.
- `validate_workflow` · `save_workflow` · `delete_workflow` · `restore_workflow` · `export_workflow` · `import_workflow` · `save_preset` — write and keep workflows.

## Review
- `present_review` — a page at `/reviews/<id>` (the board `/reviews`): sources to pick, a plan to approve (its Queue starts the run), results, before / after, or a custom list — e.g. **a media list with marks**: items `{url, poster, label, pair: {url, poster}, note}` → Good · Needs fix · Skip + a note each, the source beside the result, sound on hover.
- `get_review` — the owner's marks (waits ≤ 45 s); a mark list answers `{key, label, mark, note}` per item.
- `list_reviews` · `close_review` — the reviews; mark one done / cancelled.
- `mark_sent` · `set_job_note` — "sent" and "why" on finished jobs.
- `export_zip` — finished work as one zip, files named by a pattern.

## Money
- `get_budget` — this token's cap, spent today, jobs in flight.
- **Spend caps (H2, 2026-10-24) → RETIRED 2026-10-30 (PK1)** — every paid call runs on the owner's own keys (Atlas Cloud ·
  OpenRouter · RunPod, Settings › Keys), so there is no app budget any more; a run whose provider has no key is refused
  (`no_key` / `no_openrouter_key` / `no_runpod_key`, before the guard). LLM steps run any model of the catalog (Daniel,
  2026-10-25). `write_video_prompt`'s ≈ $0.01 (on the owner's OpenRouter key) is charged to the token's cap at its real cost.
- `wan_price` — what a Wan video costs at a resolution and length.
- Prices (QP1): `run_model` dry_run, `wan_price`, `plan_carousel` and `run_workflow` dry_run answer the figure quoted on the owner's key (`quoted: true`, `discount`); `quoted: false` = the price list's.
- `list_keys` · `key_balance` — the Atlas keys, the active key's balance.
- `add_key` · `rename_key` · `activate_key` · `remove_key` — manage the keys.
