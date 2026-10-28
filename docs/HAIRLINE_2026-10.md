# Hairline — the whole-app redesign (handoff 2026-10-12) — REVIEW before the plan

_Status 2026-10-12: compiled by Fable for Daniel's review. Nothing decided here yet, nothing built. The decisions go into
§4 as Daniel answers; then this file becomes the plan (§6) and the briefs follow._

Sources: `design/design_handoff_realstagram_desktop-12oct/` (README = the spec, CLAUDE.md = the designer's notes, 15 screens,
`reference-data/` = real runs), the brief that produced it `design/designer-2026-10-08-redesign/` (REDESIGN_BRIEF.md,
UX_MAP.md = production as of `f6f390f`), REPORT.md, the accounts (Vercel, Supabase, Cloudflare — read-only).

---

## 1 · What arrived

**Seven tabs, one glass strip:** Feed · Workflows · Playground · Characters · Trending · History, Costs from the account menu.
Desktop at 1440 × 900, light first, dark tokens given. **Phone: on hold** (the designer explored Feed, lightbox, Trending,
History, Characters, Workflows on the phone; nothing is in the handoff).

**What the design removes:** manual mode. The Studio bar, Bulk, the Batch monitor, the old Models page, the Runs pages
(merged into History), the dock. "Bulk is one workflow run over many inputs."

**The designer's standing rules** (CLAUDE.md "The rules that stand"): one glass strip; flush panels split by 1 px hairlines;
at most one sidebar per page; corners 2 px media / 6 px controls / 8 px menus; no pills; system font (SF Pro); hairline
scrollbars; the ambient background never changes on hover; ONE field for agent + search in the strip, no page search boxes;
ids are the bridge to the agent ("Copy id" everywhere); actions stay Copy id · Download · Open workflow (no retry buttons).

**Not built in the prototype (behaviour we design and build):** the agent / search field and ⌘K; dragging and wiring
nodes; History filters; Top up; Change inputs; Add from a URL; real video playback.

**Mock, not product truth:** Trending profiles / views / tags; prices of Seedance, Kling, Veo, Flux, Eleven; Costs
breakdowns; the voice; lightbox file sizes; durations. Real: the four system workflows, run `fde5` (28 clips, 2 failed,
$19.84), the failed single run's error text, $98.83 this week, $16.34 on the key, the Wan / Nano Banana / Qwen / BytePlus /
Gemini prices.

**Per screen, what is new versus production** (UX_MAP = production):

| Screen | New in Hairline | Exists today (restyle) |
|---|---|---|
| Feed | justified rows at real ratios, squares toggle, 5 sizes, "Show: everything / by run / by day", filter popover, running = blurred tile | the gallery, joined runs, the lightbox, VideoStill posters, hover play |
| Lightbox | Panel layout: id + position + key hints strip, Details rail (Made from · Info · Download original · Open workflow · Copy id), neighbours strip at real shapes | MediaLightbox, download original, strip |
| Workflows | sidebar Workflows ∣ Nodes tabs, node library with "+", Run popover (Clips · Character · Estimate · Change inputs), no inspector rail, zoom, typed socket colours, Duplicate / Edit a copy | the canvas, raw nodes, ports follow the model, code box, system library, copy-on-edit |
| Playground | catalogue by capability with input/output filters and "Used in my workflows", one-model page (inputs left, output right, Runs strip, versions switch, breadcrumb) | the Models page + RunModelSheet (schema-generated inputs, estimate) |
| Characters | 5-column cards, the one-character page: References Face / Body / Expression sheet with a SECOND VERSION per model, Voice (waveform), "Made with" grid, ▾ switcher | roles face / body / expressions, thumbnail, default outfit, defaults, the wardrobe finder (NOT in the design — §4 Q15) |
| Trending | DISPLAY ONLY: Trending ∣ Profiles switch, one filter button (platform logos, region, tags, recreated, sort), Done badge, tags on tiles, profiles table with Follow | the grid, profiles, highlights, Done by, the agency feed; the Selbar (select → Bulk / zip / done / retire) GOES |
| History | Runs merged in; List / Board / Strips; sections Running + per day; row = thumbs · run id · workflow · character · result · spent · started · Copy id · Download all · Open workflow; expand = the outputs; the failed run's error inline | History (videos · runs), the Runs list, the run view (what went in / came out, request / response) — the design has NO run view (§4 Q21) |
| Costs | three stats, 7-day bars, by workflow / by character, Week ∣ Month, Download CSV, "Top up" | Costs (summary, content, keys) |
| Shell | top strip, the agent / search field ⌘K, "2 running", view tools, account menu (This week $ › Costs, Atlas key, Costs, Sign out) | the dock, the account popover, the key dialog, the spend chip, toasts |
| Agent | NOT designed (the field is "not functional") — §5 | /agent = the Connector URL page |
| Login / Signup | not designed | Stone |

> **Lightbox, LUT toggle (LT1, 2026-10-25):** on a Qwen 2.1 swap picture the feed variant's top bar gets "Raw" before Side by side (key `l`): the raw decode (the LUT off) on the stage and in Download, the Details row `LUT · off (raw) · graded 0.3`; kept while open, a fresh open starts graded — `docs/SWAP_QWEN21.md` "LUT toggle (LT1)".

---

## 2 · Where the app is

- **Live:** `f6f390f` (2026-10-07): WORKFLOWS + RAW, MODELS, INSTANT. Everything is a workflow; the four Studio flows are
  system workflows; 71 MCP tools; the runner = a settle-driven server-side loop with a pg_cron minute tick.
- **Uncommitted in the tree:** the DENSITY pass of 2026-10-08 (`docs/DENSITY.md`, `opus5-changes/2026-10-08-tight/`): 31 files,
  +940 / −1052, the Workflows slice logged, the others unfinished (the `retire` slice only took its goldens snapshot).
  Superseded by Hairline, which replaces every CSS file anyway.
- **Code that goes away** (lines in `src/components/`): studio 13.4k · bulk 14.7k · bar 1.8k · the old models page 2.5k · the
  Runs pages 3.6k (the run view inside may stay, Q21) · the dock. ≈ 35k of 105k lines in `src/`. Plus the `/api/bulk/*` routes
  (11), `/api/video`, `/api/swap`, `/api/upscale`, `/api/carousel` once nothing calls them (the MCP's `generate_*` tools still
  do — they stay until the agent runs only workflows).
- **Code that stays and gets restyled:** feed, the lightbox, workflows (library + editor), run (the Run sheet), runs (the run
  view), characters, trending, history, costs, rail (→ the strip), agent (→ the account menu), ui.
- **Dead ends UX_MAP lists once the Studio / Bulk / Models go:** History "Reuse exact inputs" and the lightbox "Reuse"
  (`/?reuse=`, `/models?run=`); the character page's tiles and its "Use <Name> in Studio"; Trending's Send to Bulk / Use as
  Studio canvas; old Bulk batches in History › Runs and Costs › Content (`/bulk/<id>`); the model Run sheet's "Open" toast;
  login / signup → `/`. Every one needs a new destination (the Run sheet, the run view, History).
- **The runner's ceilings** (docs/TO_IMPLEMENT.md "The runner on a worker"): a run advances inside short-lived functions
  (MCP ≈ 60 s, webhook 120 s, tick / run route 300 s) with floors per step; two runs died mid-upload ("Ran out of time sending
  the files") before the floor fix. The move at ~100 daily users: a worker with no clock calling `advanceRun(…, { budgetMs: ∞ })`
  per due run (Inngest / Trigger.dev, or a container polling `next_wake_at`); the tick stays as the net. The engine does not change.
- **The MCP today:** 71 tools (workflows, runs, models, characters, wardrobe, trending, carousels, keys, budget, notes). Known
  gaps (docs/MCP.md): the in-flight guard is best-effort; no Realtime headlessly (`wait_for_run` polls); the token in the URL path.

---

## 3 · Hosting and money (read from the accounts on 2026-10-12)

| Service | Today | For ~100 daily users | Cost |
|---|---|---|---|
| **Vercel** | team `danielbartolics-projects` = **Hobby**; fluid compute on; fra1; node 24 | **Pro**: Hobby forbids commercial use, caps functions at 300 s (Pro 800 s), crons daily-only (we dodged that with pg_cron), 100 GB bandwidth, 1 concurrent build | $20 / month per seat + usage |
| **Supabase** | org `realstagram.ai` = **Free**; project eu-central-1 healthy (a second, inactive project in eu-central-2) | **Pro**: Free pauses after a week idle, 500 MB DB, no backups (Pro = daily, 7 days), PITR is a Pro add-on; pg_cron + pg_net work on both | $25 / month + compute; PITR +$100 / month if wanted |
| **Cloudflare R2** | buckets `realstagram`, `realstagram-internal`; ≈ 6 GB after the September cleanup | nothing now; past 10 GB it is $0.015 / GB-month, egress free | ≈ $0 → a few $ |
| **Domain** | `realstagram.ai` on **Cloudflare Registrar**, DNS at Cloudflare, `www` → Vercel | nothing | the renewal only |
| **The runner** | serverless, floors, a minute tick | a worker (Trigger.dev / Inngest free tier → Hobby, or a small container on Fly / Railway) | $0 → $20 / month |
| **The in-app agent** | none (Claude over MCP on the user's own subscription) | an Anthropic API key; Haiku 5.5 is $0.10 / $0.50 per MTok (≤ 100 K prompts), Sonnet 5.5 $2 / $10; with the 71 tool schemas cached, a 20-message session ≈ a few cents on Haiku | per use, capped per user |
| **App spend already** | Gemini 3.8 Flash via OpenRouter ≈ $0.007 / call; Qwen on RunPod ≈ $0.064 / picture | unchanged | per use |

Nothing has to be bought before the build. Vercel Pro and Supabase Pro before real users; the worker when the ceilings
are near; the Anthropic key when the agent phase starts.

---

## 4 · The questions — context · options · my pick

Answer with the number and a letter, or "pick" = my pick.

**Q1 · The density pass in the tree.** 31 uncommitted files from 2026-10-08, unfinished, same Stone look tightened.
Hairline replaces every stylesheet. (a) discard, a patch kept in `archive/local/` · (b) commit it as a checkpoint first ·
(c) finish it. **Pick: a.** (b) costs a gate run on throwaway work.

**Q2 · Phone.** The handoff is desktop-only; today's app has a phone tab bar (Studio · Characters · History · Costs · Account)
with real gaps (Trending, Agent, Feed have no phone entry). The strip is shared, so once it exists it exists on the phone too.
(a) build Hairline with a minimal collapse (the strip → the designer's explored tab bar: Feed · Workflows · Agent · History ·
Characters), accept it is rough, the designer's phone round fixes it · (b) keep two shells (Stone on the phone, Hairline on
the desktop) until the phone round · (c) desktop only, the phone shows "open this on a desktop". **Pick: a.** (b) doubles
the shell work for a month.

**Q3 · Theme.** The handoff is light-first with dark tokens; today's app is dark-first with a provisional light. (a) light
default + a toggle in the account menu · (b) dark default + toggle · (c) light only for now. **Pick: a** (the designer's
screens are light; the ambient background is designed for it).

**Q4 · Font.** The designer's notes: "System font (SF Pro). Earlier custom display fonts were rejected." Today: Figtree +
JetBrains Mono (your rule in the brief §5). (a) system stack for UI, system mono for ids / numbers · (b) keep Figtree +
JetBrains Mono on the Hairline layout. **Pick: a** — the handoff's sizes are tuned to it; mono stays mono.

**Q5 · The agent surfaces.** Not designed. See §5 for the concept (the palette + the Agent tab with templates). (a) a
designer round from my brief before any build · (b) I draft it in code and you iterate on the screens. **Pick: a**, built
after the seven screens (the field ships first as search + "send to the agent").

**Q6 · Who pays for the in-app agent, which model.** (a) the app's Anthropic key, shown in Costs as app spend, a daily cap
per user (like the token caps today), Haiku 5.5 default, switchable per account · (b) a per-user Anthropic key (BYOK, like
the Atlas key) · (c) both: BYOK if set, else the app's key. **Pick: a now, c later.** Haiku is cheap enough that BYOK adds
friction for cents; long multi-step tool chains are more reliable on Sonnet 5.5, so the model is a setting, not a constant.

**Q7 · Connect Claude (the Connector URL page).** Not in the tabs. (a) a row in the account menu → the same page restyled ·
(b) inside the Agent tab as its "Connect" section. **Pick: b** once the Agent tab exists, **a** until then.

**Q8 · The Script node.** The prototype shows Python (`def run(…)`). Ours is JavaScript in `node:vm`. (a) JavaScript stays,
the node says "JavaScript" · (b) a Python sandbox (Pyodide in a worker, or a container). **Pick: a.** (b) is a project of
its own and the agent writes JS as well as Python.

**Q9 · Voice on Characters.** New (the player, the waveform, "used by the video workflows and the agent"). No audio model
is wired today. (a) later: the empty "Add a voice" tile ships, upload + play when an audio workflow exists · (b) now: upload
+ store + play (a `voice` asset role), no consumer yet. **Pick: a.**

**Q10 · Reference versions per model + the expression sheet.** The design: Face / Body / Expression sheet, each with a
"second version for the models it suits better" (Main · every model / For Nano Banana 2 …). Today: roles face / body /
expressions with a default per role, no per-model tagging. (a) later: v1 shows the main reference per role + the add tiles ·
(b) now: a `for_model` tag on an asset + the picker logic in the character node (a migration). **Pick: a**, the data model
noted in TO_IMPLEMENT.

**Q11 · How a bulk run starts.** Trending becomes display-only, so the Selbar (select → Send to Bulk / zip / Done / Retire)
goes. The Run popover shows "Clips: 28 from Trending" and a "Change inputs" button the designer did not build. Today the only
manual runner is the Run sheet with its clip grid (≤ 50, per-clip outfit / notes). (a) "Change inputs" opens today's Run sheet
restyled (the clip grid inside it) and Trending picks happen through the agent by ids · (b) keep a light multi-select on
Trending that hands ids to the Run popover (against the designer's "display only") · (c) only the agent starts bulk runs.
**Pick: a.** Zip download and Done / Retire from Trending: keep them in the lightbox's Trending variant (per item) and on the
MCP (`mark_trending`, `copy_trending_media`), drop the multi-select.

**Q12 · Retirements.** Studio (`/`), Bulk, the Batch monitor, the old Models page, the Runs pages, the dock. (a) deleted in
this release, one redirect each, a git tag `stone-final` first · (b) kept reachable by URL for a while. **Pick: a.** Old rows
(bar runs, Bulk batches, image rows from before 2026-09-26) keep rendering in History and Costs; their "Reuse" goes to the
Run sheet prefilled.

**Q13 · Release shape.** The strip is shared, so the first screen that ships Hairline ships the shell for all. (a) one
release from a `hairline` branch when the seven screens pass the gates; Vercel preview URLs per phase for you · (b) ship the
shell + Feed first, the rest screen by screen on main. **Pick: a.** (b) means weeks of a half-Stone, half-Hairline app.

**Q14 · Purchases.** Vercel Pro, Supabase Pro, the worker, an Anthropic key. (a) all four, Pro plans before users arrive,
the worker as a phase, the key at the agent phase · (b) only what blocks the build (nothing). **Pick: a**, timed as said.

**Found while compiling — new questions**

**Q15 · The wardrobe.** The Hairline character page has References + Voice + "Made with", no Outfits / Backgrounds / Misc.
Today: the wardrobe finder (folders, 377 items), a default outfit per character, per-clip outfit in the Run sheet, and the
Character node's "outfit · Red dress" picker in the handoff's editor. (a) the finder stays as the picker window (opened by
the outfit field and from the character page), the character page gets an "Outfits" row under References in the same tile
grammar · (b) ask the designer for a wardrobe screen · (c) drop the wardrobe (outfits become plain image inputs).
**Pick: a**, with (b) as a small designer item.

**Q16 · "Top up" on Costs.** The Atlas key is topped up on the provider's site; the app cannot. The provider is never named
in the product. (a) the button opens the provider's billing page in a new tab (the name shows only in the URL) · (b) drop
the button; the balance line stays. **Pick: b.**

**Q17 · Login / signup.** Designed in round 7 (CHANGES §3) + the phone package. DECIDED 2026-10-12 (Daniel): the splash stays
the production still (`public/brand/auth-wall.webp`, black and white), not the designer's mosaic.

**Q18 · The run view.** History's row expands to the outputs only; the design has no page for "what went in / what came out",
the step rows, the request / response of an LLM call, or a failed step's error beyond one line. That view exists today at
`/runs/<id>` and the agent relies on the same data. (a) keep the run view as a page, opened by clicking the run id in History
(the designer did not draw it; restyle on the tokens) · (b) a drawer inside History · (c) ask the designer. **Pick: a**, and
(c) as a small item in the next designer round.

**Q19 · The ⌘K field.** DECIDED 2026-10-12 (Daniel): search and fast navigation only — ids, characters, models,
workflows, runs, tags — plus one last row "Ask the agent about this" that jumps to the Agent tab. The chat lives in the
Agent tab (a thread with a chat box; reviews as cards in the thread).

**Q20 · "2 running" in the strip.** (a) click → History filtered to Running · (b) a popover with the running runs.
**Pick: a.**

**Q22 · Trending: profiles assigned to characters (agency change, 2026-10-12).** The agency's API now carries `models[]`
per followed profile (their word for our characters), `profile_models[]` on a profile's reels, filters `?model=` /
`?model=__none__` / `?since=`, and a `profile.updated` webhook (no retry; poll `?since=` as the net). Note saved verbatim as
`docs/TRENDING_PROFILE_MODELS_2026-10-12.md`. Design asked for (paste sent 2026-10-12): a Characters column in the Profiles
table, a Character group in the filter, the character avatar on inherited reels, Done per character, a Characters row in
the lightbox. DECIDED 2026-10-12 (Daniel): the agency's names come first — a character carries `agency_models[]`, one or more names picked from the agency's list (several agency names can point at one character), and the tracker's `models` values resolve through it (no settings table); store
`models` + `models_updated_at` on the profile row, handle `profile.updated` in the webhook route, poll `?since=` in the
daily reconcile. Nothing open. DECIDED 2026-10-12 (Daniel): no follow / unfollow in the app (the Profiles table's Follow column was a mockup; the agency manages profiles). One ask for Adam remains: the full list of model names (the meta endpoint's `model` values, to confirm).

**Q21 · The History "Download all" on a run.** A zip of the originals (the zip route exists, 50 at a time). (a) keep the
50 cap with the toast · (b) stream bigger zips later on the worker. **Pick: a now.**

---

## 5 · The agent surfaces (not designed) — how Daniel and the agent actually work

_Compiled 2026-10-12 from the automation session (`~/Projects/REALSTAGRAM-AUTOMATION`, its docs 12–14, its pages under
`realstagram-export/`, Daniel's words). Those pages are static HTML the agent writes by hand each time: "raw and ugly"
(Daniel). Shots: `design/designer-2026-10-12-agent/current/`. This section is the input to the designer brief._

### 5.1 The loop today
1. **Sources.** The agent lists trending reels / a profile's posts (`list_trending`, `list_profiles`, the profile library),
   copies the media in (`copy_trending_media`, minutes per profile), or Daniel's own clips go up by `presign_upload`. The
   agent extracts frames with ffmpeg and builds a **gallery page**; Daniel picks sources.
2. **The plan.** The agent reads the characters and the wardrobe and builds a **plan page**: per item the source clip or
   frame, the picture that goes with it, the proposed outfit (pre-selected, 1–4 alternatives to click) or "no outfit (keeps
   own clothes)", a one-line reason ("street · red jacket · (was X)"), the duration; the settings ONCE at the top (character,
   resolution, steps / batch / concurrency, notes). The estimate is said in chat from `dry_run`. Daniel clicks one outfit per
   item, removes items, flips to keep-own-clothes, changes settings; the picks come back as pasted text ("Copy my picks").
   What he changes most: the outfit per clip, which Qwen output to use, the settings.
3. **Queue.** `run_workflow dry_run` → `run_workflow` with `items[]` and `concurrency` (one call) → `wait_for_run` →
   `get_run` children. For Wan he often wants the prompt read before paying: `stop_after: "prompt"` → read → `continue_run`.
4. **Results.** A **results page**: per source, the source next to every output (batch 2 = both must show), labels
   ("before" / "corrected — 28 Sep sheet"), click to enlarge. Variants he asked for: a one-at-a-time full-screen viewer
   (source + up to 4 outputs, click = pick + advance, back / skip), a "selected only" page with remove / undo, grouped by
   source. "Those I picked yes show me, everything else is a no."
5. **After the picks.** Download in order into a numbered folder on the SSD; re-run only the failures or the "before" ones
   with new seeds; send picks into carousels; upscale videos (720p); fixes (tattoo removal via an image editor). The agent
   does not use `mark_sent`. Done sources are a hand-kept `done.json` because `mark_trending` only covers feed items.

### 5.2 Daniel's words (verbatim, from the agent's memory)
"show me", "show me visually", "show me exactly what u will send for each video", "make me able to pick please", "i need to
see full carousel in the picker", "show me 4 at the time … source + the 4 … then i move on", "ok those who i picked yes show
me, everything else is considered a no", "yeah good u can queue", "perfect, you can queue!", "dont reset the bad ones",
"keep same outfit", "leave as is", "no clothing change", "just pick some stuff and show me some options you decide", "put
them in one folder", "WHO SAID 1080" (never a paid resolution he did not choose), "did u even read the guide", "I TOLD U
GIVE ME MORE CLOTHING OPTIONS AND AN ABILITY TO PICK". Standing decisions: 720p 60 fps upscale; Qwen 2.1 at 70 steps,
batch 2, concurrency 8; carousels 2 pro + 2 now; text / watermark removal on every job; Elena's images use the 28 Sep
expression sheet, her videos Frame 46; a budget cap per batch ("max 25$"); trim the Instagram outro (last 4.2 s), clips
≤ 15 s; failed / declined slides are never pushed twice; an unanswered paid question is not a yes.

### 5.3 What the app must hold instead of the agent's files
Per-character reference sets **by use** (image vs video); which sources are **done per model** (feed items AND scraped /
local sources); approved / rejected **picks per run**; the **plan ↔ run ↔ output map** (today results come back by child
index, batch outputs hide in `graded[]`); per-character default notes / extra (a tattoo rule lives there); the cost and
budget view. The agent's state today: `plan.json`, `done.json`, `decisions.json`, `verdict.json`, `wan_plan.json`,
`batch.json`, `compare.json`, its memory dir.

### 5.4 The concept to brief
**Two surfaces, one mechanism.**
- **The field in the strip** = a Spotlight-style palette (⌘K or click, a centred box). Type to the agent, or search ids,
  models, runs, characters, workflows, tags. Short answers inline; anything bigger lands on the Agent tab. From a tile or
  a row, "Ask about this" opens the palette with the id prefilled.
- **The Agent tab** = the thread + an inbox of **reviews** the agent sends. A review is a template the agent fills with
  JSON and the app renders — the end of hand-made pages:
  1. **Sources** — a gallery of candidate sources (reels, frames, uploads) to pick from; multi-pick; "these N".
  2. **Plan** (before spending) — the settings once at the top (character, model, resolution, steps / batch /
     concurrency, notes, the estimate from `dry_run`, the budget cap); one row per item: the source (clip or frame, plays),
     the companion picture, the outfit with its alternatives as thumbnails to click, "keep own clothes", the reason line,
     the length, the references it will send (face / body / expression sheet, the exact ones), the prompt when asked
     (`stop_after: "prompt"`); per row: approve · reject · a note ("other face", "more outfits") · remove. Foot:
     "Queue the approved N · ≈ $x". Changing a setting re-prices.
  3. **Results** (after the run) — per source: the source next to every output of that item (batch 2 shows both),
     labels, the shapes real; yes / no per output + a note; a one-at-a-time mode (source + up to 4 outputs, click = pick +
     advance, back / skip, keyboard); "selected only" with remove / undo; "everything not picked is a no". Foot: the count,
     "Send the picks to the agent", and the direct actions: Download the picks (a zip, named in order), Upscale, Carousel,
     Redo the rejected.
  4. **Compare** — before / after pairs (an old run vs a new one, a fix vs the original) with the same yes / no.
- **The mechanism** = MCP tools, identical for Claude over MCP today and the in-app agent later: `present_review(kind,
  title, settings, items[])` → a review row + its URL on the Agent tab (the agent says "review 3 is ready"); the user marks;
  `get_review(id)` returns the decisions (per item: approved / rejected / the outfit picked / the note, plus the setting
  changes); the agent acts (`run_workflow` with the approved items, `mark_sent`, `upscale_video`, …). Reviews live in a
  table (user, kind, items JSON, decisions JSON, status, the run ids they produced), rendered from the same JSON. A review
  can reference a run, so Results reviews can be generated by the app itself when a run settles ("Review 28 outputs").
- **The in-app agent** = the Messages API with the same tool handlers in-process (the MCP connector as the fallback), a
  per-user instruction file + a memory the agent writes to (the "training" = rules like 5.2, kept per user), streaming,
  prompt caching on the tool schemas, a daily cap per user, the model a setting (Haiku 5.5 default).
  **Context (Daniel, 2026-10-12: "we need auto compaction"):** server-side compaction (beta `compact-2026-01-12`,
  threshold set below Haiku's 100 K cheap tier), clearing of old tool results (`clear_tool_uses`), prompt caching on
  the schemas + system; our side: lean tool results (ids + short fields), the heavy state in the DB (reviews, picks,
  memory), threads per job in the Agent tab.

### 5.5 What the engine owes the agent (from docs/14 and the friction list — into the plan, not the design)
In order of pain: (1) `run_workflow` items default to concurrency 2 → 8, stated in the schema; (2) auto-retry once the
prompt-writer timeouts ("Only 9 s were left", "aborted due to timeout" — half of a 54-item Qwen batch) and the Wan
"Ran out of time sending the files" (~1 in 7) — the worker (phase 9) removes the cause; (3) every job stores the references
it used (`sent: null` today); (4) `get_run` returns an item ↔ source ↔ outputs map with a per-item label; (5) reference
assets get a label and a per-use default (image / video); (6) picks as server state = the reviews above; (7) `list_jobs`
by id prefix and a cursor past 100; (8) a done mark for scraped / local sources (handle + post id), not only feed items;
(9) batch `copy_trending_media`, an add / remove followed profile tool; (10) pre-flight checks before paid steps (picture
≥ 240 px, formats) in `validate_workflow` and `save_to_wardrobe`; (11) export with naming (a zip from job / slide ids with
a pattern); (12) the image editors missing from the catalog (`wan-2.7/image-edit`, pro); whether a refused edit is billed;
(13) upscale requires an explicit resolution; (14) carousel listings with slide URLs, a plain "this photo will keep
failing"; (15) body-size override per character / job instead of `extra`; held objects and the verbatim notes line in the
template; (16) a transcribe step with timestamps (Seedance later). Redundant doors to keep or merge: `write_video_prompt`
vs `stop_after: "prompt"`; `generate_*` vs `run_workflow builtin:*`; `wait_for_job` vs `reconcile` + `get_job`.

## 6 · Plan skeleton (to confirm after the answers)

| Phase | Scope | Gate |
|---|---|---|
| 0 | `hairline` branch; tokens (`mac.css` → `hairline.css`), the strip + account menu + ⌘K field as search only; the ambient background; light / dark; fonts | build · tsc · lint · a walk with 0 console errors · no page scroll |
| 1 | Feed (rows / squares / sizes / Show / filter) + the Panel lightbox + the Trending lightbox variant | the feed walk, 1440 and phone |
| 2 | History (Runs merged, List / Board / Strips, expand, the error inline) + the run view restyled + Costs | the runs walk; old rows still render |
| 3 | Workflows: sidebar tabs, the node library, the Run popover + Change inputs (the Run sheet restyled), zoom, socket colours, Duplicate / Edit a copy; the `board` field | nodes golden, workflows golden, the editor walk |
| 4 | Playground: the catalogue + the one-model page + the Runs strip | the models walk, the estimate route |
| 5 | Characters (cards, the one-character page, References, "Made with", the Outfits row) + Trending display-only (filter, Done, Profiles table) | the characters + trending walks |
| 6 | Retirements: Studio, Bulk, Batch monitor, old Models, Runs pages, the dock, the dead ends re-pointed; tag `stone-final` | grep of every old route = 0 · build · all goldens |
| 7 | **Release**: push, deploy verify (etag, the sharp + ffmpeg routes, the cron tick), the prod walks | — |
| 8 | The Agent surfaces from the designer's round: reviews (table + 2 MCP tools + the Agent tab), the palette as the agent's door, the in-app agent on the API | the MCP walk, a paid gate on Daniel's word |
| 9 | The worker for the runner (Trigger.dev / Inngest / a container), Vercel Pro + Supabase Pro | a 28-clip batch end to end on the worker |

Working model unchanged: Fable writes the contract + briefs and reviews every diff; Opus 5.5 agents code; Sonnet for the
mechanical sweeps (the old-route grep, the token rename, the shots). Every slice logs to `opus5-changes/2026-10-xx-hairline/`.

## 7 · What the designer still owes (one small round, after Daniel's answers)

The Agent surfaces (§5) · the run view · the wardrobe (Q15) · login / signup · the phone round.

## 8 · The Feed — Select → "Move to Trash"; failed rows out (AR5, 2026-10-24)

Daniel, 2026-10-24 (Adam's review): "nobody can really delete — you can just move it from the feed to the saved … failed
generations: fine [hidden]". No designer round — built on Hairline's own parts (Trending's Select mode, Saved's tree).
Spec: `opus5-changes/2026-10-24-adam-review/BRIEFS.md` "AR5"; the whole record: docs/SAVED.md "Trash (AR5)".
- **Failed rows never show in the Feed** (failed / error / cancelled): the Feed's reads ask `status not in
  (failed,error,cancelled)`, a Realtime payload of such a row takes its card out, a running tile stays until it settles.
  History keeps them (its Failed pill as before). The filter's Status is Finished · Running.
- **Select mode** — the strip's `Select` after Filter (the phone: Select / Done). Desktop: a 44 px band under the strip
  (the hairline under it, on the veil — Trending's header-row look), the set bar at its right: `{n} selected` ·
  `Select all {n}` · `Clear` · the black `Move {n} to Trash` (the trash glyph). The grid starts under the band while
  selecting. A finished output wears Trending's 20 × 20 checkbox; a click picks its ROW (every output of the row — a swap ×4
  lights four; `n` counts what leaves); a running output is .45 and cannot be picked; the lightbox stays shut. The phone:
  the summary line atop the grid (`Tap outputs to select them` · `Select all {n}`), the bottom action bar (Clear · Move
  {n} to Trash), the tab bar hidden.
- **Move to Trash** = out of the Feed into Saved › Trash (`generations.trashed_at` + a pointer in the owner's Trash
  folder — `supabase/phase-bk-trash.sql`, FOR DANIEL): the rows leave the Feed and the lightbox rail at once, the toast
  `Moved 2 to Trash · Open`. Nothing is deleted: Saved › Trash has Restore (only); History lists the row with an
  "in Trash" chip; Costs are unchanged. Before phase-bk the verb answers itself: "The Trash migration is not applied yet
  — nothing was moved." (the page asks the server whether the column is there, so the browser never sends a read the
  database would refuse).
- Code: `FeedNext.tsx` (the mode, the band, the verb), `FeedGrid.tsx` (the tiles' checkbox / ring / .45), `FeedFilter.tsx`
  (the Select tool, Finished · Running), `feedItems.ts` (`feedJobsOf`, `feedSelOf`, `toggleRow`, `selectAllRows`),
  `useJobsFeed.ts` (`feedFilter`, `feedRead`), `(app)/feed/page.tsx` (`trashReadyServer`). Golden: `feed:ui-golden` (p).

## 9 · The Feed — a run shows from the moment it is queued (FQ1, 2026-10-25)

Daniel, 2026-10-25: "make it so it shows in feed even what's queued but has an indicator that it's not yet being
generated, and if it fails on any of those steps it will then not display there anymore or show something". No designer
round — built on the Feed's own tile. Spec: `opus5-changes/2026-10-25-feed-queued/BRIEF.md`; log: its `NOTES.md`.
- **Why it was missing**: a workflow run writes its `generations` row only when its model step starts (`startModelRun`;
  a gpu step likewise); the steps before it (the clip read, the writer) make none, so a run lived only in History for its
  first 20–90 s.
- **A queued card** per open run (queued · running · paused) about a character (`params.characterId`, else its inputs'
  first) with no row of it in the Feed yet (a row carries `params.workflow.runId`; a batch: one card per child item, in
  its batch's group). At its time, newest first, as a running card; By run groups it with its run. A run about nobody (an
  agent's test, a Models try) has none — RB1's rule.
- **Its look**: the run's own input picture (the clip's still · the photo · the post's slide 1 — our storage only), blurred
  as a running tile's and dimmed .45; none → the character's ★ face; none → the output's glyph (the Playground tile's) on
  the ground. The foot line: `Queued` before a paid step ran, then the paid step that runs by its own words and its model —
  "Who is who · Gemini 3.8 Flash", "Write the prompt · Gemini 3.8 Flash", "Wan 3.0", "Image edit · Nano Banana 2" (the
  model-disclosure rule; hosts never named) — a free step is never named (FR: the line keeps the last paid step's words);
  the sweep bar. **No price** (the run's quote lives in History). Not clickable; Select mode: .45, not pickable; the
  lightbox never walks it; the session snapshot never stores it (it is no row); the filter's Running includes it.
- **The hand-over**: the moment the model step's row lands (Realtime INSERT; the poll) the card is gone and the real running
  card stands in its place under the same React key (`run:{runId}` / `run:{runId}:{itemIndex}` — the run's first row's
  first output carries it): no jump, no double. A run that ends without a row (a dry run never writes one) → the card
  leaves. A Studio **Prepare** pauses after its prompt by design → its card leaves when it pauses.
- **Failed** at any step → the card leaves and ONE toast `Run failed · {step}` · Open → `/history/<run>` (a batch child: its
  batch's page, one toast per batch) — only for a run whose card showed. **Cancelled** → it leaves, no toast. **Paused** (a
  `stop_after` review waiting) → the card stays: `Waiting for your review · Open` (→ History's run, where Continue is), no
  sweep.
- **The data**: `GET /api/workflows/runs?open=1[&ids=…]` (`src/lib/workflows/openRuns.ts`) — the user's open runs a card
  stands for (≤ 200 newest) + the asked ids whatever their status; each run's definition compacted on the server ONCE per
  root (the batch, else the run) into its steps' words and kept per instance (the browser never reads a definition — a
  built-in's is ≈ 100 KB); the steps' states (paid or failed only, not pending). The page (`useQueuedRuns`): that read once
  the `workflow_runs` channel joined; Realtime on `workflow_runs` + `workflow_steps` (the user's rows, the Feed's
  `useUserRowsChannel` pattern) patches statuses between reads; a run it does not know is read by id; the poll every 12 s
  while one is open (and on focus) — a missed end comes back. A run that made its row (or ended) with no row here → the
  rows are read again (≤ once per 12 s). MCP `list_feed`, History, the set bar and Trash: unchanged.
- Code: `feed/queuedRuns.ts` (the pure model), `feed/useQueuedRuns.ts`, `lib/workflows/openRuns.ts`, `_lib/handlers.ts`
  (`listRunsRoute` ?open / ?ids), `feedItems.ts` (`queuedJobOf`, `rk`, `queued`), `FeedGrid.tsx` (the tile), `FeedNext.tsx`
  (the toast), `useFeedJobs.ts`, `useJobsFeed.ts` (`refresh`), `feed.css`. Golden: `feed:ui-golden` (s). Walk:
  `design/showcase/fq1-walk.mjs`.

## 10 · The view tools leave the header; Select by the box; one volume (VT2, 2026-10-25)

Daniel, 2026-10-25: "put the + − and the different views of the content on the bottom right instead but like it's
floating … so then the search bar is always on the same spot on the top" — the designer's round 11
(`design/handoff-view-tools-2026-10-25/` README + CHANGES) built as drawn, with Daniel's two changes on top ("okok gogog"):
no Select button anywhere, and one app-wide volume in the floating control. Brief + log + patch:
`opus5-changes/2026-10-25-view-tools/`; where the build left the handoff: `design/handoff-view-tools-2026-10-25/DEVIATIONS.md`.
Walk `design/showcase/vt2-walk.mjs` (shots and the prototypes side by side in `design/showcase/vt2/`).

- **The header** is the same on every page: logo · tabs · spacer · search · account. The search box's left edge is the
  viewport − 352 (x 1088 at 1440) on Feed, Trending, Saved, History, Characters, a character's page and the Studio; nothing
  sits between it and the account button. The running link (`2 running`) sits left of the box, inside the spacer, so the
  box never moves. A narrow desktop shrinks the box to 200 (open point 1). The phone's header is one header on every tab
  root (Search at x 298, Account at x 342): the page buttons that used to sit there (Filter, Feed's Select, History's view
  glyph, Characters' `+`) left it. The strip's tools slot (`useStripTools`) is gone. Code: `shell/Strip.tsx`,
  `shell/PhoneStrip.tsx`, `app/hairline.css` (§1).
- **The view control** floats bottom-right (`shell/ViewTools.tsx` — the page mounts its own through `useViewTools(node)`,
  the shell draws the layer): fixed right 16 / bottom 16, z 25 (the phone right 12 / bottom 76), one glass object (radius
  6, padding 2; 36 high with 32 px buttons, the phone 48 / 44), the new tokens `--m-press` and `--m-float-sh`. Feed, Saved,
  Trending and a character's page: shape · | · − · + (− / + dim at the ends); History: its one cycling List / Board /
  Strips glyph (open point 3: kept); the Studio: the sound alone (desktop only — the phone's Prepare / Run bar keeps the
  corner); the Characters list, Workflows, Playground, Costs: none. The phone: Feed and Saved Filter · | · Rows/Squares,
  Trending Filter, History the glyph — then the sound; no − / + on the phone (open point 2) — the Feed's size is a
  two-finger pinch on the grid (the Filter sheet's line). It is not rendered (display:none) under the lightbox, a sheet,
  the Copy / Recreate sheet, the Library window, Search, the palette or a dialog; it stays under the popovers that drop
  from the top and in Select mode on the desktop; the phone hides it in Select mode and steps it up to bottom 132 while
  a toast is up; the desktop's toasts sit above it (bottom 68). Every scroll region it floats over keeps 68 px (72 on the
  phone) at its foot.
- **Select** has no button any more (Daniel's change A: "when hovering on content … on the top left a box appears only on
  hover exactly as it does when u wanna select, and then when clicking that box … other containers also show that box").
  On the desktop a tile the page could pick (a finished output on the Feed, a reel / a picture-first post on Trending, a
  reel on Saved) shows Select mode's own checkbox at its top-left on hover (120 ms; Trending's region code moves over as in
  the mode); a click on the box enters Select mode with that tile picked and every pickable tile shows its box; a click on
  the picture still opens the lightbox; Space on a focused tile picks it, Enter opens. The phone enters by the hold (HS1).
  The way out: **Done** (the Feed row's right end, the set bar's right end on Trending / Saved, the phone's page bar /
  summary line), Esc, or Clear. The Feed's desktop row (top 48, 44 high, the hairline) is always there —
  `{n} outputs` + Filter (the popover under its button), the set bar on its left in the mode — so entering it moves
  nothing; the phone's Feed has a page bar (top 52, 44 high) with `{n} outputs` / `{n} selected` + Select all … Done.
  **SP1 (2026-10-25 — Daniel: "there is still no hold down mouse button to keep selecting, and also when I deselect the
  last selected item it should automatically go back to hover-to-select first"; `opus5-changes/2026-10-25-select-paint/`):**
  a mouse press on a pickable tile (its picture or its box) that moves past 8 px PAINTS — the first tile takes the
  opposite of its state (out of the mode: the mode on with it), every pickable tile the pointer enters takes the same
  (set, never toggled back, each once; not pickable → skipped), the release ends it and its click is swallowed (no
  lightbox, no toggle back). One machine for the four grids (`src/lib/ui/useHold.ts` — `paintAction`, `paintMachine`,
  `usePaint`: the pressed tile holds the pointer, the tile under it comes from `document.elementFromPoint`). Touch:
  unchanged (a drag scrolls, the hold enters). Saved's drag onto a folder stays: a press that moves before the hold's
  450 ms paints, held first it drags. **The empty set leaves the mode** (`selectModeOn`): on the Feed, Trending and
  Saved the mode lasts only while something is picked — unpicking the last tile (a click on its box, a paint, Clear on
  either screen, a verb that emptied the set) brings back `{n} outputs` + Filter / the plain header row and the
  hover-only boxes; Select all keeps it on; Saved › Trash (always selecting) keeps an empty set. No marquee, no
  shift-ranges, no look change. Walk `design/showcase/sp1-walk.mjs` (shots `design/showcase/sp1/`).
- **Sound** is ONE volume for the whole app (Daniel's change B: "so you can set it to low and it won't just blast you …
  then we won't need to adjust audio anymore"): `src/lib/ui/volume.ts` — `{ level 0–1, muted }` per browser in
  `localStorage["rs.volume"]`, default 0.3, seeded once from the old `rs.trending.sound` pref ("on" heard, "off" muted).
  Every video that plays follows it at once: the hover play everywhere (VideoStill — unmuted at the app volume now, muted
  when muted or at 0, a refused unmuted play falls back to muted), the lightbox and Side by side (the output's speaker is
  the app's mute; the original keeps its own, starting muted), the Studio's stage (its speaker is the app's mute;
  SOUND_VOLUME and the draft's sound went), the Playground's stage player. The control: the sound button at the right end
  of the floating control (`Sound · 30 %` / `Muted`; a click mutes / unmutes); hover (the phone: a long press) opens a
  36 × 120 popover above it — the level, a vertical slider 0–100 that sets the level live, the mute glyph at its foot; the
  wheel and the arrow keys step 5 %. Trending's and Saved's Sound toggles are gone.
- Goldens: `shell:golden` (G — the control, the store, the CSS rules), `feed:ui-golden` ((k) the row's Filter, (p) the
  hover box, Done), `trending:ui-golden` ((f), (k), (o)), `studio:ui-golden` (X the speaker), `media:ui-golden` (the volume
  inventory), `history:ui-golden`, `characters:ui-golden`, `saved:golden` (VT2 checks).
- **VT3 (2026-10-26 — Daniel: "put the filter also in the bottom right like the + − sound and view"; `opus5-changes/2026-10-26-corner-filter/`):** the desktop Feed's Filter left the row for the corner control — Filter (its count badge, 14 × 14 in the button's corner; held at `--m-sel` while open) · | · shape · | · − · + · | · sound; its popover (same content, 296 wide) opens ABOVE the control, right-aligned to it, 8 px over its top, and closes as before (a click outside, Esc). The row keeps `{n} outputs` (Select mode: the set bar + Done) — this supersedes "`{n} outputs` + Filter" above. The phone: unchanged.
- **VT3, the Playground** ("and also in playground put the + − and view to the bottom right same way that it works in other tabs"): the catalogue's grid / list toggle and − / + left its title row for the corner control (`Catalog.tsx` `CatalogTools`: the view glyph · | · − · +, the ends of the 9 · 7 · 6 · 5 columns dim, the list = the glyph alone, no sound; the phone: none — it has no toggle or − / +), the same handlers and the same saved view / size; the catalogue keeps 68 px at its foot. Walk `design/showcase/vt3-walk.mjs` (shots `design/showcase/vt3/`); goldens `feed:ui-golden` (k) + (v), `models:page-golden` H, `shell:golden` VT3.


## 11 · Older rows load on scroll (MP1, 2026-10-27)
Daniel: "there is an issue where in character history more content doesnt load" → "fix it please". Slice log
`opus5-changes/2026-10-27-made-with-paging/`.
- **Characters › "Made with {name}":** pages of 200 on scroll: the first read as before, then a sentinel after the grid
  (`.ch-more`, desktop and phone) reads the next 200 older than the oldest row read (its raw `created_at`, then its id,
  because a carousel's slides share one `created_at`), merged by id,
  newest first (`madeWithPages.mergePage`), until a page comes back short. It reads "Reading…" while loading, otherwise
  it is empty and 0 px high. The live poll re-reads the first page only; the heading's count is unchanged.
- **Feed:** older pages of 100 per kind and character on scroll: a sentinel after the last section (`.fd-more`) reads the
  next 100 older rows of what the filter asks for (`useJobsFeed` `loadOlder` / `olderOf`; the cursors are a raw
  `created_at` plus the row's id per `olderKey`, falling back kind → everything; `olderRows.ts`). Only the one picked character
  narrows the query, since the Filter has no kind toggle. The older rows extend the day sections. Status = Running alone
  reads no older page. `/feed?character=<id>` now really filters: the id resolves to her name, where before it matched
  nothing. The snapshot and the Trash view are unchanged.

## 12 · Download a selection (DL1, 2026-10-27)

Daniel, 2026-10-27: "when images are selected or whatever is selected have an option to download too please". Brief,
notes, patch: `opus5-changes/2026-10-27-download-set/`. Walk: `design/showcase/dl1-walk.mjs` (shots `design/showcase/dl1/`).
- **The verb.** Every set bar of the user's own content gets one more verb:
  - The Feed: `Download {n}` before `Move {n} to Trash` (the black `.tr-copyset` look, an arrow-into-tray glyph).
  - Saved › Trash: `Download {n}` before `Restore {n}`. A trashed row still has its files.
  - Saved: a third underlined `Download` after Move to… · Remove. The count is already in `{n} selected`.
  - The phone: a 48 × 48 icon in the bottom bar beside the primary (`aria-label` "Download {n}" / "Download").
  - While a download runs the verb reads "Zipping…" and is off; with nothing picked it is off. Select mode stays on.
    Trending's bar is unchanged.
- **The route.** `POST /api/export/zip` (session; `src/app/api/export/zip/route.ts`) takes `{ ids }` (generation rows: the
  Feed, the Trash) or `{ saved }` (reels in the user's Saved), each optionally `"<id>#n"` for one output.
  - `plan: true` is free and writes nothing. It answers every file with its name and its size (a HEAD on our storage).
  - Without it: ONE zip of ≤ 50 files via `zipToStorage` (`src/lib/zipServer.ts`, the MCP's: originals byte for byte,
    `exports/<user>/<stamp>-<n>files.zip`, `application/zip`). `first` / `of` / `pattern` keep a later zip's numbering on
    from the plan's (`zip.ts exportNames` `at`).
  - Refusals: 400 the body · 403 an id not the user's (nothing written) · 413 more than 50 files · 422 nothing done ·
    502 the zip failed.
- **The names** (`src/lib/exportEntries.ts downloadEntries`):
  - With a character: History's `{n}_{character}_{tag}`. A job's tag is its short id (`01_elena_fde5.png`); a carousel
    slide keeps `<style>_<n>` (`01_anna-lush_pro-1.jpg`).
  - Without one: the MCP's `{n}_{source}_{tag}`. A saved reel = `{n}_{author}_{kind}`.
- **The client** (`src/components/feed/useDownloadSet.ts`; the pure rules in `src/lib/downloadSet.ts`):
  - It asks for the plan. One file → `downloadUrl` (as the lightbox's Download).
  - Otherwise `zipBatches` cuts the files into zips of 50 files / 500 MB (a bigger file goes alone) and asks for them one
    after another. Each zip's URL opens by an anchor click, never as a blob in memory.
  - Toasts: several zips → "Downloading 120 files in 3 zips"; rows not done → "{n} not finished, left out"; a refusal →
    "Not downloaded" with the route's words.
- **Saved's reels** are the trending store's copies on our storage. A file still only at the agency is left out ("not
  copied to our storage yet"); nothing foreign is read.

## 13 · Save your own outputs into any Saved folder (SO1, 2026-10-28)

Daniel, 2026-10-27: "also there should be a way to manually save stuff to any saved folder from lightbox" → "go". Brief,
notes, patch: `opus5-changes/2026-10-28-save-outputs/`. Walk: `design/showcase/so1-walk.mjs` (shots `design/showcase/so1/`).
No migration (phase-bk's `saved_items.generation_id`), no design round (the rows, the picker, the tiles exist).
- **The rule.** A save of an output is a POINTER to the user's own `generations` row — nothing copied, no file moved; once
  per folder, in as many folders as wanted. An output in Trash is hidden from every folder and every count (its pointers
  kept); Restore removes the Trash's pointer only. docs/SAVED.md "The rule".
- **The lightbox** (the Feed and a character's Made with; desktop + phone): `Save to…` right after Download original on a
  finished output — the row's pointer, the picker as on Trending (a new folder made inside it), the line `Saved to … ·
  Open` + a toast. History's lightbox: not in this slice.
- **The Feed's set bar:** `Save to…` between `Download {n}` and `Move {n} to Trash` (the phone: the bookmark between the
  download icon and the primary) → the picker → `Saved {n} to Anna / best` · Open; Select mode stays on. The Trash's bar:
  none (a trashed row is hidden from folders).
- **The Saved tab:** a folder's reels, then its outputs (`Outputs · {n}`, the Feed's tiles); one Select mode over both
  (Move to… · Remove · Download per kind); the outputs' own lightbox (In: · Move to… · Remove); Type gains Outputs; the
  counts take both kinds (`{n} saved in {m} folders`, `{r} reels · {o} outputs`).
- **MCP:** `job_ids` on save_items / unsave_items / move_saved; `outputs` + `output_count` on list_saved (type
  "output"); reels / outputs on list_saved_folders.
- Goldens: `saved:golden` (l) 151, `mcp:saved-golden` E 61, `feed:ui-golden` (x) repinned (Save to… between the verbs).

## 14 · The live Feed's cost (LG1, 2026-10-28)

Daniel, 2026-10-28: "when videos are generating the site is very slow" → "what about the lags?". Brief, notes, patch:
`opus5-changes/2026-10-28-feed-lag/`. Walk: `design/showcase/lg1-walk.mjs` (shots `design/showcase/lg1/`). No look change,
no migration, no route touched.
- **What it cost** (Fable on production, three runs in flight): every 12 s, while any card ran, each open Feed tab sent
  `POST /api/reconcile` and re-read the newest 100 rows with their params (1,145,431 bytes, 1.0–1.3 s); `mergeRows` always
  answered a new array, so the whole grid (400–500 tiles) rendered again and the snapshot stringified ≈ 1 MB — on every
  read and every Realtime event. A character's page re-read its first 200 rows (≈ 2.3 MB) every 15 s while a row was not
  `completed` / `failed` (an `error` / `cancelled` row kept it alive for ever).
- **The Feed's cadence** (`useJobsFeed.ts` header, `jobs.ts`): while a card is active the 12 s tick reads ONLY the active
  rows by id (`activeRowIds`: ≤ 40, newest first; a row the Feed no longer shows — failed / error / cancelled — takes its
  card out, as Realtime does); one tick at a time. `POST /api/reconcile` rides the tick every `RECONCILE_MS` — 60 s in
  production, every tick in development (no webhook reaches there). The newest-100 select runs on the mount (as before),
  for FQ1's refresh and on the window's focus (≤ once per 12 s) — never on the tick.
- **No re-render on a no-op:** `mergeRows` answers the very same array when a read brought nothing new to its cards
  (status, completed_at, error, the files, and everything else the merge would set — a job note, a new progress still
  land) — a finished card and a running one alike (Fable's review: a running row that did not move is a no-op too; so
  the tick of an unchanged run writes no snapshot). `FeedTile` and `FeedGrid` are `React.memo` (`sameTileProps`: every prop by identity, the
  item by what it holds — feedItemsOf rebuilds every item); FeedNext's tile handlers are stable. A changed row renders its
  own tiles only.
- **A character's page** (`useCharacterData.ts` header, `madeWithPages.ts`): live = a row `pending` / `processing`; the 15 s
  tick reads only those rows by id (`inflightIds`, ≤ 40) and lays them over the rows (`mergeById`: in place, `hasMore` and
  the cursor untouched, nothing committed when nothing changed). The first page: on the mount and on the window's focus
  (≤ once per 15 s). The counts: once per list of characters, as before.
- **Measured** (the walk on the dev server, the admin account, one in-flight row injected into the page's reads; the old
  code measured by the same walk): the Feed over 50 s — 4 × 100-row reads, 4.95 MB, 3,248 renders of unchanged tiles,
  4 snapshot writes of 1.23 MB → 5 by-id reads (1 id, 14 KB each), 70 KB, 0 tile renders (the unchanged in-flight one
  included), 0 snapshot writes; Anna's page over 35 s — 2 first-page re-reads, 2.05 MB → 2 by-id reads, 16 KB each.
- Not in it (docs/TO_IMPLEMENT.md "Feed lag"): a lean `ROW_COLUMNS` for the hydrate; the database compute.
- Goldens: `cache:golden` (5) (mergeRows' identity rule, activeRowIds, RECONCILE_MS 60 s, reconcileDue, the wiring),
  `feed:ui-golden` (y) (the memos, sameItem / sameTileProps, FeedNext's stable handlers), `characters:ui-golden` (j)
  (isInflightRow, inflightIds, mergeById, the wiring).

## 15 · A picture of a post is its own thing (PI1, 2026-10-28)

Daniel, 2026-10-28: "images need to be able to do anything by themselves. So they must be saved by themselves, they must be
done manually in studio by themselves, like they are a separate entity … It's good that we know which posts still come
together, that's useful, but images must be unique." → "go." Brief, notes, patch: `opus5-changes/2026-10-28-saved-pictures/`.
Walk: `design/showcase/pi1-walk.mjs` (shots `design/showcase/pi1/`). Migration: `supabase/phase-bq-saved-pictures.sql`
(`saved_items.media_index`, Fable's; applied 2026-10-28 on Daniel's word). No designer round. Walk 45/45.
- **The address.** A picture is `<post id>#<n>`, n **1-based** — the lightbox's `2/7`, the tile's corner, the export's
  `<id>#n`, the Studio's `photo=trending:<id>#n`, the MCP's ids. The column is 0-based (-1 = the whole post). One mapping:
  `src/lib/saved/model.ts` `pictureRef` ↔ `readPictureRef`. (The lightbox's own keys stay internal: a whole post walks
  `<id>`, `<id>#1`… by 0-based index; a picture saved alone is keyed `pic:<id>#<n>` so both open apart.)
- **Save to… on a slide** (Trending, a profile's Posts, Saved; desktop + phone): the picker opens with **This picture**
  (default) · **Whole post** at its head (the Type filter's seg look; the phone: a row at the sheet's top); the ids and
  "Already here" follow the switch; the line `Saved to … · Open` as before (per slide now). On a reel: no switch.
- **The Saved tab:** a picture saved alone is one tile — its own file, the corner `{n}/{N}`, a video slide plays on hover;
  its lightbox is that one picture (id `<id>#<n>`, the Info rows lead with "Picture 2 of 7 in the post"); In: · Move to… ·
  Remove act on that pointer; Select takes reels, whole posts and pictures (Copy… still only reels); Download sends
  `<id>#<n>` (one file) or the post's id (all); drag a picture onto a folder moves / saves that picture; `{n} reels` counts
  entries (a picture = 1). Type: a picture is Carousels.
- **Do manually** opens the Studio on the picture you look at (`/studio?mode=carousel&photo=trending:<id>#<n>`; the
  Studio reads `media[n − 1]`); a post's first slide and a single photo get the row too (they had none before).
- **MCP:** `save_items` / `unsave_items` / `move_saved` `ids` take `<id>#<n>`; `list_saved` items carry `picture` /
  `pictures`. No new tool (92).
- **Before phase-bq:** the reads answer every pointer as a whole post; a write naming a picture → 503 `{ error: "Saved
  pictures are being set up — the migration is not applied yet", setup: true }` (one probe per server instance, re-asked
  after a minute); a whole post saves as before.
- Not in it (docs/TO_IMPLEMENT.md "PI1 follow-ups"): Recreate's slide-1 rule; picking single pictures in Trending's grid;
  a saved picture as a Studio source from Saved; the Feed / History.
- Goldens: `saved:golden` (m), `mcp:saved-golden` F, `trending:ui-golden` (q), `trending:copy-golden` DM PI1.
