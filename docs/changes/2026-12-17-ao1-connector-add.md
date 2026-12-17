# AO1 · the connector adds work made outside the app (2026-12-17)

**The ask.** Bartolic, 10:57Z, about an Elena biker Motion control video made straight on Atlas: "is it available in
ascensuslab? like is it visible that its been generated on ascensuslab?"; 10:59Z: "when we use the mcp we need to be able
to have it be registered as the user generated it and it should display in all generartions not necessarily in sessions
or anything but it should show up in history and in all generations … even when we use some custom stuff on our own if
we are connected it should show up in the ascensuslab … ig we can just show the last prompt that was given to the
generational model in this case happywan".

**What was already true.** A connector `run` is a Studio run: it shows under the person in History and All generations
(his 10:20Z Seedream 5.5 Edit test did). What was missing: work made outside the app had no way in.

**The decision.** Two tools in a new `src/lib/mcp/appAdd.ts`, nothing in any run path changed:
- `upload_file { type, bytes }`: a signed PUT for a file on the agent's own machine (the app's upload rules and key).
- `add_generation { files, model, prompt?, request?, provider?, character?, note?, cost_usd? }`: ONE completed
  `generations` row, `started_by` = the token's person, in a model run's shape (`mode "model"`, `params.run.inputs` =
  `sent` = the request), so every reader already shows it: the History row, the Feed tile, the Lightbox's model,
  settings, prompt and Made-from pictures, the Cost row, Reuse. `params.outside` keeps the request exactly as given, what
  was copied, the token; the Info panel gets one row, **Made · Outside the app** (`feedItems.ts infoOf`). How it was
  "replicated" is answered the way he suggested: the last request sent to the model, shown as a run's is.
- Files on other hosts (the output, Atlas's `atlas-img` copies of the inputs) are copied to our storage byte for byte
  (the row's folder, `output_<i>` / `input_<i>`), through the Trending copier's guarded GET (`safeGet`); our own files
  stay where they are (an MP4 with its index at the end gets a lossless moved-index copy). An output must be a type every
  tile shows (Saved's upload list: no HEIC, no MOV) or a sound. No `params.via`: no token's cap counts money spent outside.

**Files.** `src/lib/mcp/appAdd.ts` (new); `server.ts` (registers it, version 2.2.0); `types.ts` (one sentence of the
instructions); `components/feed/feedItems.ts` (the Made row); docs `MCP.md`, `CODE_MAP.md`.

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · brand-golden A + B **AO1 REPIN** (version 2.2.0); its D was red on
main before · feed-ui 349/349 · feed-lite all · feed-light 40/40 · characters-ui 198/198 · saved 420/420 ·
trending-store 264/264 · voice-engine 62/62 · feed-finals 70/71 (its voice-engine item is red on main too) · build clean.

**Test.** In-memory MCP client on the team account (untracked `opus5-changes/2026-12-17-ao1/smoke-add.mts`), the insert
captured, storage a fake S3: the Elena request's 4 Atlas files copied and replaced (all 8 request files ours), the row
reads as a run (`readRunParams`), 13 refusals (a PDF and a too-big picture for `upload_file`; for `add_generation` the
metadata IP, localhost, a non-media page, no scheme, another account's file, an upload never sent, another account's
character, a 70 KB request, a private address inside the request, a HEIC output the browser can't show …) each wrote
nothing. Then the real thing (his ask): the Elena video went in through the same code, generation `43c2009c` — the
output and the 4 copied inputs are byte for byte the files made that morning. Walk on a local server against the live
data, 1440 light + dark and 390: the tile in All generations, the Lightbox (Made from: the depth clip and her 7
pictures; Model HappyWan Reference-to-video; Duration 9, 720p, 9:16; Made · Outside the app; ≈ $1.62 · your key; By
daniel), History's row (43c2 · HappyWan Reference-to-video · Elena · Finished · $1.62); 0 console errors.

**Not yet.** A claude.ai chat cannot send a local file (no file transfer in custom connectors): there `add_generation`
takes files already online. Claude Code and scripts use `upload_file`.
