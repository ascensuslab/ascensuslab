# AO4 · the connector spends only on the person's yes; Qwen 2.1 runs; a stalled run is said at once (2026-12-18)

**Why.** Bartolic's blank-chat test, 06:48–06:52Z. He asked "can u do this reel?". In a step it called "Price both
versions with dry runs", Claude started a paid HappyWan run ($1.24, 14 s, 480p) without showing him anything. He said:
"it just started the video on its own that should never happen … i need to always see the inputs and confirm before".
He also said "also has no access to qwen 2.1 … qwen 2.1 is in custom engines", and found the chat slow: Claude waited on
`get_run` for 4½ minutes.

**What made it slow.** Trigger.dev started no run at all from 12-17 19:44Z to 12-18 07:00Z. Every Studio, connector
and Trending run sat QUEUED. The queues weren't paused, the deploy was fine and Trigger.dev reported no incident, so
the likely cause is the organisation's billing limit. Execution came back at 07:00Z. That run (c7d46f7b) started at
07:00:53Z: Bartolic chose "Keep it" on the card at 06:57Z. `get_run` caps each wait at 50 s, so Claude was calling it
again and again.

**What changed (`src/lib/mcp/confirm.ts`, `appRun.ts`; server 2.4.0).**
- `run` with `dry_run: true` now also gives:
  - `show_the_person`: the model, the price, the files, the prompt and the settings;
  - a `confirm` code, valid 60 minutes;
  - `next`: show the person, wait for their yes, and only then run.
- A real `run` needs `confirm`. It is refused, before anything is written or claimed, in three cases:
  - it has no code;
  - the request differs from the dry run's (the engine, the inputs the model gets, her, the tries);
  - the code is another token's or account's, or older than an hour.
- The code is an HMAC: the token, the account, the time and the request as sent, under a key derived from the
  service-role key, or from `MCP_CONFIRM_SECRET` when set. claude.ai shows no elicitation form, so the server can't ask
  the person itself. The code makes skipping the dry run impossible and ties the yes to what was shown. The tool's
  words, the instructions and the guide all say: never run without the person's yes, not even to test or compare.
- Qwen 2.1 (`custom:qwen21`) runs, built the way the Studio's Generate builds it (`useQwen21Press` → `qwen21Body`):
  - pictures = [the photo]; character = her;
  - her pictures are her picks for Qwen 2.1 (`qwen21PicsOf`: face, knee-up body, expressions);
  - `inputs.outfit` = clothes she wears instead of the photo's; `inputs.steps` = 20, 40, 60 or 80 (80 by default);
  - `prompt` = a finished swap prompt, which skips Gemini;
  - one take per run (TR1).
  
  It goes through `runSystemFor(qwen21 definition)`, with the token's gate on its GPU step as for any run. The other
  custom engines stay recipes, as AO3 set out.
- `get_run`: a run still queued and never started 2 minutes after it was made gets `stalled` ("the app's worker is not
  taking runs right now … tell the person now and stop waiting"). The wait ends at once, and `next` says not to poll.

**Checked on the live account (writes refused by a proxy, `opus5-changes/2026-12-18-ao3/smoke-confirm.mts`).**
- The HappyWan request rebuilt from c7d46f7b: the dry run quoted $1.24 and listed the 3 Elena pictures, the reel, the
  prompt and the settings.
- Real runs were refused with no code, with a changed prompt and with a made-up code.
- With the right code the run passed the gate, then stopped at the run route's own worker check (no worker key in
  the container). No writes were made.
- The Qwen 2.1 dry run for Elena quoted $0.098 (Gemini $0.034 + the swap $0.064) and sent her face, knee-up and
  expressions by id.
- Bad steps and a missing character were refused.

**Gates.** tsc 0, lint 0. wan:golden 7/7 prompts; the bulk per-clip checks are 20/24, already red on main.
guard-golden 50/50, with 8 new G checks: the code, the changed request, another token, the expiry, the refusal words,
the check before any start, and the stall line. feed-ui 360/360. brand-golden 38/39: A and B repinned to 2.4.0 (AO4
REPIN); D is already red on main. Build in the PR.

**AO4b · the Library in the connector (later the same day).** The Elena pictures thread had to read
`wardrobe_character_items` by hand to find an outfit for Qwen 2.1. Bartolic, 08:24Z: "make sure the connector can
browse the library … simple stuff like this needs to be implemented". `find_media` now has a `library` source
(`appRead.ts libraryView`). It is the Library page's own read: `listWardrobeForUser`, then `wardrobeLinks.linkedList`.
- `library_kind` picks outfits (the default), backgrounds or props.
- With `character`: her pictures. This means the pictures linked to her plus her ★ default outfit. `her_folder` is
  "clean" by default and includes its subfolders. It can also be "raw", "clean/<name>" or "all". `her_folders` gives
  the count in each folder.
- `query`: words in the name, the description, the folder or the tags.
- `folder_name`: part of a Library folder's path.
- Paging works by offset.
- Each item carries its id, url, name, description, folder, her path, tags and size.

An outfit's url goes straight to Qwen 2.1 as `inputs.outfit`. Smoke run with writes blocked:
- Elena showed 51 clean, 5 raw and 56 in all, and 4 for "dress".
- The Library has 864 outfits and 2 backgrounds.
- A bad `her_folder` was refused.
- A Qwen 2.1 dry run with her first clean outfit sent it as `outfit`.

Server 2.5.0 (brand-golden AO4b REPIN).

**AO4c · every run names its original.** In the Elena video thread a connector run made from a Saved reel went out
without `source`, so Side by side had nothing to show and the row had to be patched by hand. Bartolic, 08:56Z: "in the
app i still cant see side by side with the original why do i need to repeat myself this was already an error last
time". The original is now part of the person's yes (`appRun.ts originalOfPrepared`, `NO_ORIGINAL`):
- It is `source` when one is named. Otherwise it is what the engine takes as its own original: Qwen 2.1's photo
  (`runFromOf`), or the cut-out's picture.
- `source: "none"` marks something made from scratch on purpose. It never goes on `params.via`.
- With no original named, the dry run says so (`missing_original`, `show_the_person.original: "NOT SET"`) and gives no
  confirm code. A real run with no original is refused before anything else.
- The original is part of the confirm code (`ConfirmRequest.source`), so a code for one original doesn't work for
  another.
- The tool text, the instructions and the guide all say to pass the original you worked from.

Smoke run with writes blocked:
- HappyWan with no source: no code, refused.
- With the reel as source: a code, and `records` shows the reel.
- With "none": a code, and nothing is recorded.
- A "none" code used with a source: refused.
- The reel's code passed the gate.
- Qwen 2.1: the original is its photo, with no source needed.

guard-golden 53/53 (3 new G checks). Server 2.6.0 (brand-golden AO4c REPIN, after LT2's 2.5.1).

**AO4d · the Video Studio's Side by side shows the run's original.** After AO4c the connector's HappyWan run f6794e5c
recorded its reel (`params.studio.source`, `params.via.source`, `params.originals`), and the Feed and Saved Lightbox
already showed it (`feedItems.ts fromOfOutside`). The Video Studio's Lightbox did not. Bartolic, 12:43Z: "i still cant
see the compare video in ascensuslab". The Studio built a try's Made from rows only from the pictures it sent
(`originalIndexOf`), and a HappyWan try sends her references, never the reel. So no video was there and Side by side
had nothing to play.

Now `outputLightbox.ts recordedOriginalOf` reads the stamp's `source` (an https URL on our storage), and
`withRecordedOriginal` puts it first as "Original · The reel it was made from" (or "The picture it was made from").
It is the only one marked, and it has no number, so the pictures sent keep 1, 2, … for their @img tags. When the
original was among the pictures sent, that one is marked where it is. With no recorded original, nothing changes.
`StudioPlay.tsx` passes each plain try's stamp (`studioOf`) when it builds the items.

Checked on f6794e5c's real stamp: before, `originalIndexOf` was -1 and Side by side had nothing; after, it plays
`trends/profiles/instagram_ameliolivera/Da820HxyPj5.mp4`. studio-play golden 150/150 (1 new AO4d check, 1 extended
SB2 source check), feed-light 40/40.
