# The MCP connector — Claude works in the whole app (MC1 2026-12-02, AG1 2026-12-16, AO1 2026-12-17, AO3 2026-12-18, AO5 2026-12-19, AO6 2026-12-27)

**What it is.** `POST https://www.ascensuslab.com/api/mcp/<token>` is a remote MCP server (Streamable HTTP, stateless,
JSON answers). The owner adds it to the Claude they already use — claude.ai (Settings › Connectors › Add custom
connector, the URL as is), Claude Code (`claude mcp add --transport http ascensuslab <url>`) — and talks to Claude there.
The token is made, shown once and revoked in the app's **Settings › Connections** (the Claude connector card, `components/costs/ConnectPanel.tsx` — SR1,
`/api/account/api-tokens`, `lib/mcp/auth.ts`, table `api_tokens`); the token in the path is the credential.

**MC1 (the owner, 2026-12-02: "strip it and start making the MCP from scratch").** The 84 tools of 2026-10 → 11-19 are
gone (their doc: `archive/docs/MCP_84_TOOLS.md`). MC1 built the Studio pair below (`get_studio`, `write_prompt`).

**AG1 (Bartolic, 2026-12-16: "we need to be able to see all references … use all tools … instead of using atlas also i
could be using the app").** Seven more tools: Claude reads the app (models, engines, characters with every reference,
Trending, Saved, the Feed) and runs models through the app's own run path, so a run is the Studio's — the owner's key, the
same estimate, the same worker and webhooks, the result in the Feed and in the open Studio session. Generation time is
Atlas's either way; the app adds the run's creation and the worker's pick-up.

## The tools (`src/lib/mcp/studio.ts`)
| tool | what it does |
|---|---|
| `get_studio { studio? }` (read-only, free) | The Studio last in front (or the one named, `image` / `video`): `engine` (`model` name + id, or `custom` = Character swap / Carousel / a tool, which write their own prompts), `settings` (as Generate sends them), `character` (name + her look, `characters.settings.look`), `inputs` (`@img1`… with label and source; unticked ones only counted), `template`, `prompt`, `updated` (how long ago the page sent it). Then each input: a line `@img1 — picture: <label> (from <source>)` and the picture as a JPEG preview (≤ 1280 px), a video as 4 frames spread over its length (≤ 1024 px). Only our own storage is read (`isOwnStorageFile`); previews are made in memory, the stored files are never touched. |
| `write_prompt { prompt, studio? }` | Leaves the prompt for that Studio; the open page puts it in the box within ~3 s (replacing what is there, a toast says so) and takes it away. Refused while a custom engine is open. A prompt not taken within 30 min is dropped. |

The server's instructions (`MCP_INSTRUCTIONS`, `lib/mcp/types.ts`) say how the tools go together (AG1 rewrote them). Every tool that is not
read-only logs one account event (`server.ts logToolCalls`).

## How the Studio reaches the server (`src/lib/studio/live.ts` pure, `liveStore.ts` server, `/api/studio/live`)
- The page (`components/studio/play/live/useLive.ts`, used by `StudioPlay`) PUTs a `LiveState` 0.8 s after anything
  changes and whenever the tab comes to the front — so the Studio last in front is the one `get_studio` reads.
- Kept in `workflow_presets` (no migration, as the Studio's sessions): slug `studio:live` = the page's state, slug
  `studio:live-write` = a prompt Claude wrote and the page has not taken yet; one row each per person (`values.actor`)
  and Studio, `user_id` = the account.
- The page polls `GET /api/studio/live?studio=` every 3 s while the tab is in front (the waiting prompt; 1 row read),
  and every 30 s with `&claude=1` for the badge; `DELETE ?studio=&id=` once it took a prompt.

## The badge (`components/studio/play/live/ClaudeBadge.tsx`)
Beside "Image Studio" / "Video Studio": **Claude connected** (green dot) while one of the person's live tokens was used in
the last 15 minutes (`api_tokens.last_used_at`, stamped at most once a minute by the MCP route), else **Claude
disconnected**. Its tooltip says when Claude last looked, or that there is no connector yet; a tap opens Settings ›
Connectors. claude.ai does not tell a server whether a connector is added, so "connected" means Claude has been using it.

## AG1 · reading the app (`src/lib/mcp/appRead.ts`, all read-only and free)
| tool | what it does |
|---|---|
| `find_engines { query?, kind?, limit? }` | The models (the Studio's main list, or a search over the whole catalog), the custom engines (Pose control, Describe, Krea 2, Qwen 2.1, Carousel, Motion control, Seedance creative, Voice — `connector: "recipe"`, never run by the connector since AO3) and the tools (Cut-out · SAM 3 runs; Bria RMBG and Depth Anything V2 are plain models). `lib/mcp/appEngines.ts` is the list. |
| `engine_info { engine }` | A model: its price rows, the prompt's tag words, its file fields and settings as the Studio shows them. A custom engine: its **recipe** (AO3, below). |
| `characters { id?, show? }` | The list (retired ones left out); one character: her description, the three pictures the Studio uses (face, bust, body) and every reference picture with slot, role, star and url; `show` adds previews. |
| `find_media { source, … }` | `trending` (the agency feed: query, type, tag, sort, cursor; each post's files come as refs `trending:<post id>#<n>`), `saved` (folders, a folder's posts and outputs), `generations` (the Feed: prompt search, model, character, kind, `before` cursor). |
| `view_media { files ≤ 6 }` | Previews of any of those (a picture ≤ 1280 px, a video as 4 frames). |

## AG1 · running (`src/lib/mcp/appRun.ts`)
| tool | what it does |
|---|---|
| `run { engine, prompt?, pictures?, settings?, inputs?, character?, source?, recipe?, tries?, dry_run?, confirm?, wait_seconds? }` | A plain model, Qwen 2.1 (`custom:qwen21`, AO4) or `tool:cutout`; a real run needs `confirm` (AO4, below). `pictures` are our own storage urls or Trending refs (a Trending file is copied to our storage first, as the Studio's drop does). `dry_run` answers the estimate on the owner's key, the missing keys, what would be sent and the token's budget left today. A real run makes 1–4 tries (`tries`: separate runs, as calling run again — the Studio itself has no Tries since TR1, 2026-12-17), each a run with the Studio's stamp (`params.studio`, session = the Studio session open in the app) and `params.via` = the token; answers the run ids and their `open_in_app` links, or waits up to `wait_seconds` (≤ 50) and shows the results. |
| `get_run { run_id, wait_seconds?, show?, detail? }` | A run's status, its original, its final model call (`made`), steps, cost and files (previews of up to 4); waits like `run`. `detail` (AO3) = every step's inputs and outputs. |

**The person's yes (AO4, 2026-12-18 — Bartolic: "it just started the video on its own that should never happen … i need
to always see the inputs and confirm before").** A real `run` needs `confirm`: the code its dry run of the SAME request
gave (`src/lib/mcp/confirm.ts`: an HMAC of the token, the account, the time and the request as sent — the engine, the
inputs the model gets, her id, the tries; valid 60 min). No code, a changed request, another token's code or an old one is
refused before anything is written or claimed. The dry run's `show_the_person` (the model, the price, the files, the
prompt, the settings) is what Claude shows before asking. claude.ai shows no elicitation form, so the yes is asked in the
chat; the code makes skipping the dry run impossible and binds the yes to what was shown. **Qwen 2.1** (`custom:qwen21`,
AO4) runs as the Studio's Generate builds it (`qwen21Body`: the photo = `pictures[0]`, her picks for Qwen 2.1,
`inputs.outfit`, `inputs.steps` 20 / 40 / 60 / 80, `prompt` = a finished swap prompt that skips Gemini). `get_run` marks a
run still queued and never started 2 min after it was made `stalled` and stops waiting (12-18: Trigger.dev took no run
19:44Z–07:00Z and Claude polled for 4½ min). **The Library** (AO4b): `find_media { source: "library", character?, her_folder?, library_kind?, query?, folder_name? }`: the Library page's read (`listWardrobeForUser` + `wardrobeLinks.linkedList`). With a character it shows her pictures at `her_folder` ("clean" by default, "raw", "clean/<name>", "all") and `her_folders` with their counts. An outfit's url is Qwen 2.1's `inputs.outfit`. **The original** (AO4c): a run names what it remakes: `source`, else the engine's own original (Qwen 2.1's photo, the cut-out's picture), or `source: "none"`. Without one the dry run gives no confirm code and the run is refused. The original is part of the code.

**Settings, as the Studio sends them** (`prepare` in appRun.ts follows StudioPlay's order): the Studio's starting values
(`studioStarts`: quality ladders at the top step, 1 picture per request, PNG, no watermark, random seed), what Claude set
over them kept to the model's options (`fittingSettings`), the Duration's Auto (= a reference video's length,
`autoDurationOf`), then the sizes that follow the first picture (`sentSettings`). A video's duration starts on **Smart**
(Bartolic 11-26): the estimate is the most it can be, so the answer carries a note and Claude should set `duration` in
seconds (a Smart Wan 3.0 1080p text-to-video quotes $4.80, past the default $2 cap). A model whose prompt is optional
(Bria RMBG) runs with none.

**The token's "jobs at a time" counts the token's own jobs** (AO3, 2026-12-18; before, `guard_in_flight` counted the
whole account's pending / processing generations, anyone's, so at 1 Claude waited for the team): the generations whose
`params.via.token` is the token, plus its own open claims (`guard_in_flight_token`, `supabase/phase-ao3-token-in-flight.sql`;
the TS early read `countInFlight(…, tokenId)` the same). Not workflow_runs: a run's paid step claims under the token while
its run is open, so counting runs would count the run against itself.

**The order a connector run takes** — the Studio's own: `runDefinitionFor` / `runSystemFor` (handlers.ts) → values
checked → estimate on the owner's key → (dry run answers here) → missing key 428 → member cap → worker ready → **the gate**
(`RunStartMeta.gate`, new in AG1: `assertSlot` + `assertCanSpend(estimate)` on the token, `lib/mcp/guard.ts`; a refusal
answers 429 / 402 and nothing is made; its stamp `params.via` goes on the run) → `createRun` → `wakeRun`. Each paid
step later claims under `params.via.token`, as before. The token's daily cap and jobs-at-a-time are set in Settings ›
Connections; the claim of a try is released once its run row holds it.

**Where the run shows.** In the Feed and History at once; in the Studio's strip of the session that was open (the strip
does not poll: a reload or a session switch shows it). `get_studio`'s state now carries `session` (`lib/studio/live.ts`).

**Not planned: AG2.** The custom engines are not run through the connector (Bartolic 2026-12-18, AO3 below). Later:
the move to the MCP SDK v2 with background tasks (his "yes focus on this", 12-18), the strip picking up a connector's run
live, MCP Apps cards, OAuth (ChatGPT / Gemini).

## AO3 · the custom engines are recipes (`src/lib/mcp/appRecipe.ts`)
Bartolic, 2026-12-18: "i think we should not have custom engines in the mcp we should have the custom engine RECEPE
visible so we can reproduce it but in the end we should know mostly the final generational model prompt and inputs, the
model that is being used and ofc the original video". So:
- **`engine_info { engine: "custom:…" }`** = the recipe: `recipe` (the steps in order: `by` `run` = a catalog model the
  connector's run makes, with its id or the input that picks it (`model_from`, e.g. Motion control's HappyWan / Prime);
  `you` = an LLM step Claude does itself; `app` = the app's own step (media, script, the depth V3 map, a RunPod worker,
  the dub) — not a connector tool, its output file is reused from a run; `characters` = her pictures), and `last_run` =
  the account's latest finished run of it: `original` (`runFromOf` of its inputs: the reel or picture) and `made`.
- **`made`** (also on `get_run`) = each final model call: `model`, `name`, `prompt` and `settings` as sent
  (`params.run.sent`), `files` by field from `params.run.inputs` (our storage's copies, same order — `sent` holds
  Atlas's own atlas-img… copies, which `run` does not take), the `outputs`. An SP1 split try is one entry with every
  picture. Krea 2 and Qwen 2.1 have none (their final step is a RunPod worker, not a model call).
- **`get_run { detail: true | [step keys] }`** = every step as the run kept it (`workflow_steps` through the run view:
  the LLM steps' system / user prompts and answers, the media steps' files), strings over 12 000 characters cut,
  `data:` files left out, ≤ 90 000 characters in all (the rest named in `left_out`). Its `open_in_app` now opens the
  engine's own Studio (a `custom:*` stamp is no catalog model: a Motion control run opened the Image Studio).
- **`run { …, source?, recipe? }`**: `source` = the original (ours, HEAD-checked, or a Trending ref, copied), `recipe` =
  the engine's name (≤ 60). Both go on `params.via` (the run's and each row's — `rows.ts` copies via) and `source` on the
  Studio stamp (the originals stamp reads it: "Made from this" counts the try). The Feed reads them as an outside row's
  (`mcpOf`): Side by side shows that exact original, the tile and Lightbox are named by the engine, Details "Motion
  control · MCP". History keeps the run's model name (its slim read drops `via`). A `custom:*` engine in `run` is refused
  with the way to its recipe.
- **`find_media saved`** lists every folder at any depth by its path ("Elena / outdoor, lifestyle content"): before,
  only the top-level folders came (the tree's children were left out), so his blank-chat test found no subfolders.
  `folder_name` opens a folder by its name or path (any case; several matches → the list to pick from); an open folder
  shows its `subfolders`.
- **A character by name.** Every `character` argument (and `characters { id }`) takes her name ("Elena") or her id.
  A wrong one is refused with the account's characters listed (`appMedia.ts characterRef`).
- **`guide`** (`src/lib/mcp/guide.ts`, free, read-only; Bartolic 12-18: "a file that gives sufficient context on
  everything without giving away ascensuslab source files"): the app, the tools in order, what each of her pictures is
  for, every engine as a recipe, the money, the agency's rules. No code, paths or keys. The instructions tell a new
  Claude to read it first. The same text is the file a manager gives their Claude (`guideText()`, written out to the
  project files).
- Checked on the live account (writes refused): Motion control run `5b7c9064` → its recipe, original (the Trending reel)
  and HappyWan call; a `run` dry run with that model, its prompt (the `@Image1` tags read back as `@img1`), its files and
  settings quoted the same $1.26 the run cost.

## AO1 · work made outside the app (`src/lib/mcp/appAdd.ts`)
Bartolic, 2026-12-17: "when we use the mcp we need to be able to have it be registered as the user generated it and it
should display in all generartions … even when we use some custom stuff on our own if we are connected it should show up
in the ascensuslab … ig we can just show the last prompt that was given to the generational model".

| tool | what it does |
|---|---|
| `upload_file { type, bytes }` | A signed PUT (600 s) for one file from the agent's own machine, the app's upload rules (`/api/upload/presign`: the types, 32 / 500 / 50 MB, `uploads/<account>/<ms>-<8hex>.<ext>`). Only for an agent that sends HTTP itself (Claude Code, a script): a picture dropped in a claude.ai chat cannot reach the app. |
| `add_generation { files, model, prompt?, request?, provider?, character?, engine?, source?, note?, cost_usd? }` | ONE completed `generations` row of the account, `started_by` = the token's person: a row of its own in History, a tile in All generations, under her on her page when `character` is given. |

**The row** is a model run's (`mode "model"`, `params.run` with `inputs` = `sent` = the request), so the Lightbox shows
the model, every setting, the prompt and the request's pictures (Made from), and History's Reuse works as for a run. Its
extras: `params.outside` { model, provider, request exactly as given, copied [{ from, to }], costUsd, added { token,
tokenName, at } } (the Info panel's **Made · Outside the app**), `params.atlasUsd` = `cost_usd` (the Cost row, "your
key"), `endpoint` = the provider when it is atlas / wavespeed, else `outside`. No `params.via`: it was spent outside, so
no token's daily cap counts it.

**Files.** The account's own files on our storage stay where they are (a HEAD checks the upload landed; an MP4 with its
index at the end gets a copy with it moved to the front, in the row's folder — lossless). Any other http(s) file — an
output, or a file the request names (Atlas's `atlas-img` copies of the inputs) — is copied to our storage first,
`<the row's folder>/output_<i>.<ext>` / `input_<i>.<ext>` (runPrefix: under her folder when it is hers), byte for byte,
through the Trending copier's guarded GET (`trending/copy.ts safeGet`: public addresses only, every resolved address
checked, redirects by hand); the request in `params.run` then names only our files. A video gets its poster. An output
must be a type every tile shows (Saved's upload list: no HEIC / HEIF, no MOV / M4V) or a sound.

**First use:** the Elena biker Motion control video made on Atlas that morning (HappyWan, the team key, $1.62) —
generation `43c2009c`, all 8 request files and the output byte for byte on our storage.

**AO2 (2026-12-17) · what it was made from, and the MCP mark.** Bartolic, on that row's Side by side (its Original was the
request's first video, the depth map): "we need to know what was used and ideally it would have the fact that this was
used in motion control or we could a special mcp tag". Two more arguments: `engine` (≤ 60 characters: the app's engine
it was made the way of, "Motion control" — the tile's and the Lightbox's name, History's bar, the default note) and
`source` (the reel or picture it reproduces: a Trending ref, copied as the Studio's drop does; one of the account's or the
store's files, HEAD-checked; any other https file, copied in as `source.<ext>`). Both kept in `params.outside`.
`feedItems.ts`: `mcpOf` (an outside row, or a connector run's `params.via`), `fromOfOutside` → the item's `from` with
`exact` (Side by side takes THAT file, never the Clip), the Made row "Motion control · MCP · outside the app" (a
connector run: "MCP"), and Saved's tile tag a black **MCP** mark (`TileTag` mark `"mcp"`, team mode) with "· made outside
the app, added through MCP" / "· through MCP" in its tooltip. History's bar: "Motion control · MCP"
(`historyModel.ts barWorkflowOf`). `43c2009c` now has engine Motion control and source the reel it reproduces,
`trends/profiles/instagram_senyamarin/DeaHQ-gSCSV.mp4` (found by frame match among Elena's "Biker girl" folder).

## AO5 · sending to the Content Tracker (`src/lib/mcp/appTracker.ts`, 2026-12-19)
Bartolic (12-19, on his 93 Elena carousel picks in Saved): "ok can we also send them to content tracker via mcp? … with
native export on … yes i want the connector to be able to do that". Two tools over the app's own send (`lib/ctExport`:
`exportOutputs`, `statusOfOutputs`, the same CRM calls and the same Native Export worker `ct-native-export`):

| tool | what it does |
|---|---|
| `send_to_content_tracker { folder? \| folder_name? \| files?, character?, native_export?, replace?, ct_model?, dry_run?, confirm? }` | The files: a Saved folder with its subfolders (by id, or its name / path as `find_media` takes it) or up to 200 files (our storage URLs, a generation id = every file it shows, `<id>#<n>` = its n-th file, the app's Copy ID). A whole saved output stands for the files the app shows of it (`jobs.ts rowToJob`: a Qwen 2.1 / Krea 2 swap row's graded pictures, not their raw decodes; a row added from outside with two files shows both). `dry_run: true` = the app's dry check (`exportOutputs` with `dry`: only files saved in a character's folder go, which character, her Content Tracker model: her stored `ct_model`, else her agency names matched on the CRM's list — the native send's own rule), the Content Tracker's state of each file (`statusOfOutputs`: already in, on its way, will be sent, replaced) and `show_the_person` (the files, the character, her model, Native Export in words) + a confirm code. The send needs that code (`confirm.ts ConfirmSend`: the files' labIds in order, the character asked, the Native Export settings, replace, the model the send sets), then `exportOutputs` in batches of 50 with `by` = the person's name, failures reported to the CRM after the answer (`ctExport/route.ts reportCtFailuresAfter`). |
| `content_tracker_status { folder? \| folder_name? \| files? }` (read-only) | Each file: in the tracker (its model, whether its file is the Native Export one, when, by whom, its link), on its way (the worker's run queued / running), failed, or not sent; and the counts. |

**Native Export is on by default** (the dialog's own start): her saved settings (`characters.settings.native_export`,
else iPhone 17 Pro Max · United States, a random city · original size); `native_export` changes a field (a new country
without a city = a random city of it), `enabled: false` sends the files as they are. The settings sent are saved on her,
as the dialog does. **Her model unknown** (her names match no CT model, or several) is a question, not a refusal: the dry
run lists the CRM's models under `missing_model` and gives no code; `ct_model` answers it and the send saves it on her
(`setCtModel`). **The gate** is the app's (`ctPersonGate`): the token's PERSON connected to the CRM in Settings › Trend
Hub. Nothing is generated and no provider is called; Native Export runs on the worker on a copy, the originals untouched.

## AO6 · saving into a Saved folder (`src/lib/mcp/appSave.ts`, 2026-12-27)
| tool | what it does |
|---|---|
| `save_to_folder { folder? \| folder_name?, files, note?, anyway? }` | The app's Save: up to 200 of the account's own generations (our storage URLs, generation ids, `<id>#<n>`) into a Saved folder that is there already (its id, or its name / path as `find_media` takes it), through `lib/saved/store.ts saveOutputs`, stamped `saved_by` = the token's person. Answers the folder, `saved`, `already_there` and `not_saved` with why (not the account's, not finished, in the Trash). |

A save holds the whole generation, as in the app: `<id>#2` saves the generation that file belongs to. Free, copies nothing, so
no confirm code; undone with the app's Unsave. The app's save guard (SG1) holds here too: one character's work into another's
folder is refused with the question to ask the person, and `anyway: true` is their yes. A folder that sits in no character's
folder is saved into, with a note that the Content Tracker does not take files from it.

## Kept from before
The route (`app/api/mcp/[token]/route.ts`), the token check (`auth.ts`), the stateless transport (`http.ts`), the guard
(`guard.ts`: the token's pause and caps — `run` spends through it since AG1), the account event log, `/api/mcp/*`'s ffmpeg + sharp
in `next.config.ts`. The Settings box shows Safety (daily cap, jobs in flight): AG1's `run` is held to it.
