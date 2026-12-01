# 2026-12-01 — CSW6 · Character swap: Match Body · Pose (the owner's two templates) and her look

**Ask.** Character swap (picture, Image Studio) gets a choice of how it swaps, from the owner's two approved carousel
templates (`/mnt/project-files/carousel-recipe/templates/`, copied byte for byte to `docs/character-swap/`): **Body**
(template B, the default) and **Pose** (template A). Each character also gets a "look", so the prompts fit every
character, not only Aria.

**Decisions.**
- **A is not slice 1's wording, so A and B replace it.** Slice 1 sent Neon the reel's `neonDescribe` as a user message
  with no system prompt, and used the reel's `swapPrompt` header. A has its own system prompt, user message, header and
  footer. The texts are in `lib/characterSwap/templates.ts`, word for word. `npm run character-swap:golden` checks them
  against the .md sections byte for byte. It also checks each character's assembled HEADER and footer, and the real
  `aria-2-R` prompt (`scripts/fixtures/character-swap/`). The reel wording is unchanged: reels 91/91, wan 7/7.
- **The Match row** sits in the bar above Settings: Body · Pose, with a one-line hint. It is part of the draft's
  settings, so Use again and a click on a try both restore it. The run is stamped with it (`params.studio.settings.match`)
  and sent as the run's `match` input. The try's Neon row reads "Gemini 4 Neon · Body match · ≈ $0.05". The price comes
  from the price list. SAM 3 costs $0.0055 (from the catalog). Body: 1 try $0.11, 2 tries $0.17, 4 tries $0.27.
  Pose: 1 try $0.11, 2 tries $0.16, 4 tries $0.27.
- **Body (template B)** runs these steps:
  1. Depth Anything V2.
  2. SAM 3 (`meta/sam-3/image-segmentation` with sam.py's fields: "woman", one mask, the mask as a PNG).
  3. **The room-only depth map**, made on the worker by a new `room` op on the media node. sharp decodes the depth map
     (at most 3136 px on the long side) and the mask (stretched to the same size). The pure function
     `lib/characterSwap/roomDepth.ts` then does three things:
     - it widens her area by 2.5 % of the long side, using an exact Euclidean distance (Felzenszwalb–Huttenlocher);
     - it fills that area with a **push-pull pyramid fill** from the pixels outside it (each coarser pixel's weight =
       2 × its share of known pixels, at most 1; measured on a sample, this keeps the edge step under one grey level);
     - it blends a smoothstep band 1 % of the long side wide back into the depth map.
     The result is a one-channel PNG on R2. The mask and the room map are each a step's output, stored on R2.
  4. Neon gets [the picture, her bust, her body]. Its system prompt is A's + "\n\n" + BODY, and it gets the user message.
  5. Seedream 5.5 Edit gets [room-only depth map, face, bust, body] and the prompt HEADER_R + "The photo: " + Neon's
     text + FOOTER, as PNG.
- **Pose (template A)** follows its .md: the full depth map, A's system prompt alone with the picture, and A's header
  and footer.
- **Neon's call.** max_tokens is 12000, as in bt.py. The pictures go at their own size (the llm node's edge is 4096).
  Temperature is written out as 1. bt.py sets none, so the provider's default applies; the app's transport would
  otherwise send 0.7. Write again sends the try's Neon call exactly as it was sent.
- **The size** still comes from the bar's Quality and Shape. B's `1776*2368` is what the bar gives at 2K for a 3:4
  slide.
- **The try's steps:** To reproduce · Depth map · **Room only** (Body only; its line reads "SAM 3 · $0.0055"; the stage
  shows the room-only map, and "Made from" shows the depth map, the mask and a sentence on how) · Neon's paragraph (the
  pictures it saw, the match, "It was asked", "Its instructions") · Swap. "Sent with it" keeps the numbers 1–4.
- **Re-runs reuse what they can:**
  - Write again with a Template picked (CSW3's menu on Neon's paragraph) replaces only what Neon is asked. The match's
    system prompt, its pictures and its settings stay, so a Body match still writes her body. With no Template it
    sends the try's own call.
  - Swap again reuses the depth map, the mask and the room-only map.
  - "The depth map again" keeps the mask and makes the room-only map again.
  - Try it again after a SAM 3 failure keeps the depth map.
  - A version-1 run (no mask or room step in its snapshot) carries on with Pose's steps and the reel's prompt words; the
    video swap (CSW4) keeps the reel's wording too: a run without `match` is written as before the templates.
- **Her look** is stored in `characters.settings.look` (the existing jsonb). It holds the reel's `ReelLook` fields plus
  `body` (B's "Images 3 and 4 are …") and `clothes` ("…, and the white circle only hides a face.").
  - Any field she does not have falls back to Aria's.
  - A try that ran without a look and without a hand-written prompt says "(Aria's look: set hers on her page)" on
    Neon's row.
  - The character page's **Her look** section shows the five swap fields (with Aria's words as placeholders), the reel
    fields under "For reels", and a preview of the Body-match header. It saves through PATCH `/api/characters`. The
    server checks the fields: only known fields, text only, at most 600 characters. All fields empty clears the look,
    and leaving it out keeps the stored one.
- **The seed script.** `scripts/seed-character-looks.mts` sets Aria, Isa, Elena and Katzu from the .md headers, matched
  by the first word of the name. It does a dry run by default; `--apply` writes. Use `--user <uuid>` to limit it to one
  owner and `--force` to overwrite a look that is already set. Command: `npx tsx scripts/seed-character-looks.mts
  [--apply]`. It was not run.

**The Prompt tool (the owner, 11:44Z: "remove all those templates on the prompt engine and also add my template that
works for the swap, and show ofc what it's expected to take, call that tool prompt without neon in front and add tools
in front of models").**
- **One built-in: "Swap · Body match".** It is template B's Neon call. `lib/studio/helper.ts` builds it with the recipe's
  own `neonFields("body", picture, [bust, body])`, so there is no second copy of the words. The call has A's system
  prompt + "\n\n" + BODY, the parts [the picture, her bust, her body, the user message], max_tokens 12000 and
  temperature 1. Write sends that call as one llm step (`recipeCall` → `recipeDefinition`), not as one flattened text.
  Only two things can change it:
  - the model picked under "Writes with" (the system prompt, pictures and settings stay);
  - the text in the box, which replaces the user message (`{{look}}` / `{{note}}` slots fill as before; B's user
    message has none).
  Her look does not enter Neon's call for B; it applies in Seedream's header only, as in the recipe.
- **The slice-2 built-ins are gone.** These were Describe the frame, Remake the reel, Read the reel, Motion script and
  Prompt from the reel.
  - An account's saved copy of one of them (an edit, or examples saved on it) is read as hidden. The row stays, nothing
    is deleted, and `RETIRED_BUILTINS` lists the keys.
  - The account's own templates stay as they are.
  - An edited copy of Swap · Body match keeps the recipe's call and its inputs; only its text is the account's.
- **What a template takes.** A template declares its inputs in order. For this one: 1 · The picture to reproduce, 2 · Her
  bust, 3 · Her body. They show as a small list under the Template menu in the bar (`.tl-needs`). Each row has its
  thumbnail and where it comes from: the picture from the bar's grid; her bust and body from the character, by the
  same `herThree` rule Character swap uses.
  - A missing input shows as "Needed" and Write stays off, with the reason as its title: "Add the picture to
    reproduce", "Pick her: her pictures come from the character", or "<name> has no body picture yet (Characters)".
  - This holds for any template that declares inputs (an optional one never blocks).
- **The name.** The tool is "Prompt" everywhere it is shown: `TOOL_NAME`, the menu row, the bar and "Made with". The
  model line still says Gemini 4 Neon.
- **The Engine menu** lists Tools right after Custom, before Favourites / Featured / All models: in the short list, in a
  search and in the full menu.
- No migration: the templates stay `workflow_presets` rows ("studio:helper").

**Not built.** A fallback to Pose when SAM 3 finds no woman: the run fails on Room only with SAM's words, and Try it
again is offered.

**Files.**
- New: `docs/character-swap/{A-pose-match,B-body-match}.md`, `lib/characterSwap/{templates,look,roomDepth,roomDepthFile}.ts`,
  `components/characters/HerLook.tsx`, `scripts/seed-character-looks.mts`,
  `scripts/fixtures/character-swap/aria-2-R-prompt.txt`.
- Changed: `lib/characterSwap/definition.ts` (version 2: mask, room), `lib/recipes/characterSwap.ts`,
  `lib/workflows/nodes/media.ts` (the `room` op), `lib/studio/characterSwap.ts`, `swap/{SwapBar,SwapTry,useSwapPress}`,
  `swap.css`, `StudioPlay.tsx` (one line), `engineCustom.tsx` (one STEPS row), `lib/characters.ts`,
  `lib/charactersServer.ts`, `CharacterPage.tsx`, `characters.css`, `scripts/character-swap-golden.mts`.
- The Prompt tool: `lib/studio/{helper,helperTemplates,tools}.ts`, `tools/{useHelper,useTools,useToolViews,ToolBar}`,
  `tools.css`, `EnginePicker.tsx`, `engineCustom.tsx`, `composer/{ChipText,PicsPanel}` + `composer.css` (the name in
  comments), `api/studio/helper-templates/route.ts` (comment).

**Gates.**
- tsc 0 · lint 0 errors (35 old warnings) · `npm run build` clean.
- wan golden 7/7 · character-swap 157/157 (rewritten for the templates) · reels 91/91 · studio-play 91/91 ·
  studio-source 38/38.
- workflows nodes 287/287 · parity 536/536 · routes 237 · builtins 320/320 · worker 82.
- mcp:workflows 142 · mcp 132 · blueprints 34/34 · blueprint-mode 38/38 · shell 147/147 · edit 25/25.
- characters-ui 180/182: the same two failures as at base `3a4b3fc`.
- Walk: the dev server against a fake Supabase, with v2 sample runs built by the app's own request and Neon call. The
  mask and room map are stand-ins made by `roomDepthPng`. 1440 light and dark, and 390, 0 console errors; nothing paid
  was pressed. Screenshots: `/mnt/project-files/character-swap-build/slice6/`.
- After the rebase on main and the Prompt tool: tsc 0 · lint 0 errors (35 warnings) · `npm run build` clean.
  character-swap 173/173 (section H = the Prompt tool) · character-swap-video 121/121 · studio-play 91/91 ·
  studio-source 38/38 · studio-keep 35/35 · reels 91/91 · wan 7/7 · price 9/9.
  Walk: the Engine menu (Custom, Tools, Featured) and the Prompt tool, with the inputs list filled and with the picture
  "Needed" (Write off). 0 console errors, nothing paid pressed. Shots `9-…`, `10-…`, `10b-…`.

**Deploy note.** The `room` op is worker code, and the Action deploys the worker with it. A Body run started between
the app's deploy and the worker's would fail on Room only; Try it again keeps the depth map.

**Migration?** None: `settings.look` lives in the existing `characters.settings` jsonb.

**Follow-up (the owner, 12:12Z, on the four looks to seed): "remove the middle parting thing from all and its good leave anna
out anna needs special work".** `SEED_LOOKS` (lib/characterSwap/look.ts) drops " with a middle parting" from every field
it writes (Aria's hair, describe and hairVideo; Isa's, Elena's and Katzu's hair). The templates' .md files stay as tested,
and Aria's fallback words (`ARIA_LOOK`, used by a character with no look and by the reel recipe) are unchanged. Anna and
Valentine are not seeded (the script only matches Aria, Isa, Elena and Katzu). The golden checks the seeds against the
templates' HEADERs with the parting taken out. The seed runs from the owner's Mac (the cloud can't reach the database).

**Follow-up (the owner, 12:57Z): "put the models before the tools. My mistake. It was not a good idea to put tools first."**
The Engine menu lists Custom, then the models (the short list's Team favourites and In use; a search's models; the full
menu's Favourites, Featured and All models), then Tools. The golden (section H) checks that order in all three lists.
