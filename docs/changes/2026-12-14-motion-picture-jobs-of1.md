# OF1 · Motion control: an Outfits drop, and Gemini reads her pictures on every press (2026-12-14)

**Ask (Bartolic, 12-14 03:55-04:29Z).** The prompt must know which picture is her face, her body, something else, or an
outfit. "it should never take outfits from her references, outfits only come from the outfit reference". Gemini 3.8 Flash
reads her pictures on EVERY press ("it should always read them … ignore that tick") and writes her body in stronger, not
sexual, words: "the important part is just to match the body that's in the reference"; the bust push only where it is
needed. After the first reads: also say how the outfit fits her and how much cleavage shows (Katzu's satin pajama shirt
shows her bust only unbuttoned a bit), less over-tuned; give Gemini ONE frame of the reel, context only, never her.

**Changed.**
- **Outfits group** in the bar (only with a character), up to `HW_OUTFITS_MAX` = 3 pictures, worn together as one outfit.
  A Library pick whose kind is `outfit` (StudioPic `lib`, or a `/wardrobe/<id>/outfit/` URL) lands there; every other drop
  lands in her list, which now takes `HW_EXTRAS_MAX` = 5 (was 6). Full group = a toast, never a silent drop. Order of
  @Image: her five places, her added pictures, the outfits. The old one-outfit place (`refs.outfit` + `outfitWords`) is
  read as one outfit (drafts and the API).
- **The read** (`frame` + `sort` steps, before the prompt; skipped when the API sends its own prompt): one PNG frame from
  the middle of the clip, then Gemini 3.8 Flash (`HW_SORT_SYSTEM`, JSON schema, temperature 0, ≈ $0.005) sees her bust and
  body pictures, the added pictures, every outfit and the frame (10 at most). It answers grades 1-5 for bust, waist, hips,
  thighs, butt (fixed words per grade, `HW_BODY_WORDS`, hourglass from bust, waist and hips, never Gemini's own words),
  each added picture's job (face, bust, body, back, other), an outfit's words when the Library has none, and one "wear"
  sentence: how the outfit sits on her body, its neckline, how much cleavage shows. The frame is context only: the woman
  in it is not her and the sentence never names the frame or the camera. `onError: "skip"`: no read = the prompt as before.
- **The prompt** (`hwPrompt`): a SOUND line after the opening (12-13 body test, "this is a W": use only @Video1's sound,
  invent none, no speech where none is spoken); BODY = the grade words; the push sentences (never smaller, stays visible
  in the outfit) only when her bust is graded 4-5 (or nothing was graded); OUTFIT = the outfits' words + the wear sentence,
  and "Her clothes come only from {outfits}: the clothes in {her} are never worn"; an OTHER line for pictures read as
  other. Her grey words name only the pictures that are her grey swap pictures (`grey`), not every bust / body picture.
- **Live steps**: "Reel frame" and "Her pictures read" (what it read in words, the frame marked context only); her pictures
  named grey only as the prompt named them (runs from before OF1: grey, as their prompt said).

**The final wording (his pick, 05:22Z: "go with picture + skeleton it works").** After the 3 videos he found Isa's round 4
(hand-written body, said twice) "way better" and asked (05:03Z) that "the prompt should not focus on the depth map pose but
on the body from the reference more". Four Isa tries (prompts shown first, his card tap, ≈ $5.40): depth + face or skeleton,
her pictures or her 360° videos (`/mnt/project-files/motion-picture-jobs-1214/final-isa/`). He picked D, pictures +
skeleton, and the engine now writes D's lines with Gemini's grades in place of the hand-written words:
- the opening: the dark area / the depth map's outline "say nothing about her body: her body always comes from {her body
  pictures}" (the depth maps: "… and where the two differ, {they} win"); MOVEMENT follows "the movement of" the driver, "the
  same positions …, always with HER body from {her body pictures}";
- HER LOOK: her description + the figure sentence ("She has a very curvy hourglass figure: …" when the grades say hourglass);
- BODY: from every angle; "Her breasts are {bust}, with cleavage (bust 4-5), exactly the size and shape in {bust}. Her waist
  is {waist}, her hips are {hips} and her thighs are {thighs}, a strong hourglass shape, exactly as in {body}." and "@Video1
  gives only where her body is and how it moves, never its shape or size" (the "smaller chest" push only for bust 4-5);
- OUTFIT short: the reader's first fit sentence only (else round 4's "The outfit fits tight to her large bust, so …"); the
  "fitted to HER body from …" clause is gone.
- Controls (05:25Z "I think both are useful"): Skeleton loses "Testing"; Skeleton says it is best when her body is very
  different from the reel girl's, Depth map + face when it is close (the movement follows more exactly). The default stays
  Depth map + face.

**The skeleton from DWPose (his word, 05:39Z: "dw pose is better we will use dw pose from now on").** MediaPipe (pose,
face, hands per frame, unsmoothed) lost her arms on close framings and jumped. `driver.py driver` now runs DWPose
(IDEA-Research `dw-ll_ucoco_384.onnx`, Apache-2.0, 133 points) on onnxruntime, top-down on her box from SAM 3's mask (no
person detector: the mask already finds her), then a One Euro filter per point (body hardest, hands less, face least so
the mouth keeps up), drawn in round 3's colours over the darkened mask. The image gets `onnxruntime==1.32.0` and the model
(pinned Hugging Face commit, sha256-checked) in the pose layer (`trigger.config.ts`). MediaPipe stays for SAM 3's click
points and the depth + face marks. Isa clip (10 s, 300 frames): her body found on 300/300 frames; 3 min 20 s on one CPU
(the worker's medium-1x), inside the step's 12 min. Compare: `final-isa/skeleton-compare.mp4`.

**Tested (Gemini only, then 3 videos on his word, ≈ $2.61 on TEAM3K).** Reads on the round-4 sets + Katzu's pajama set:
Isa large/full (was very large/thick), Katzu "top three buttons unfastened, revealing deep cleavage as the satin pulls
taut" before the frame; with the frame no clothes leaked from the reel woman. Waist / hips drift one step between reads.
Files: `/mnt/project-files/motion-picture-jobs-1214/`. Lesson (his 04:38Z word): any prompt change = show the new Gemini
outputs and exact prompts and wait for his go before any paid video.

**Files:** `lib/happywan/model.ts`, `lib/recipes/happywan.ts`, `lib/studio/happywanEngine.ts`, `lib/studio/play.ts`
(`lib`), `lib/studio/runSteps.ts`, `components/studio/play/happywan/{HappyWanBar,useHappyWan}.tsx`, `PickSheet.tsx` and
`source/SourcePane.tsx` (Library pictures carry their kind), fixtures `scripts/fixtures/happywan/of1-*.txt`.

**Gates:** tsc 0, lint 0 errors, `happywan:golden` 41/41 (P1-P7 repinned to the OF1 fixtures: every line but the opening, SOUND, BODY,
OUTFIT and MOVEMENT byte for byte the approved round 3 / depth / depth + face prompts; new R1-R3 for the reader, W7 the read run),
`live-steps:golden` 17/17, `wan:golden` 7/7, studio play / source / keep / sounds, unified-studio, system-runs, run-tray,
models, workflows builtins / worker, voice-engine green. Red on main already, not this change: `feed:finals-golden` 69/70
(voice-engine lipsync), `workflows:nodes-golden` (3), `workflows:parity-golden`.
**Migration?** No. The worker needs a deploy (new steps in the system workflow; the pose layer adds onnxruntime and the
DWPose model, ≈ +200 MB to the image).

## OF2 · ★ on the two Controls that work, the rest "Testing" (12-14 ~06:00Z)

**The owner, 12-14 05:55Z:** "add a star to depth map plus face and skeleton … The other three, add testing, and put them
on the top." `HW_CONTROLS` gains `star` and a new order: **Depth map + face ★** (the default, on top), **Skeleton ★**, then
Depth map, 3D previs and None, each tagged "Testing". The Control dropdown shows the ★ after the name (as her ★ pictures
do); the right pane's step list shows it in the tag's place. Skeleton's words now name DWPose (body, hands, face), and its
pane row reads "SAM 3 video · Atlas + DWPose". `HW_CONTROLS[0]` (the Inputs popup's fallback for an unknown control) is now
the default. No prompt or run change. Gates: tsc 0 · lint 0 errors · happywan 41/41 · studio-play 140/140 · live-steps
17/17 · wan 7/7 · build.

## OF3 · Props drop, Notes box, the cuts follow the reel (12-14 ~06:40Z)

**The owner, 12-14 06:17–06:36Z:** "add props like sometimes we will want to change the bike or some elements"; "something
like in seedance creative where we can add extras to the prompt as user notes"; "One continuous shot, no cuts this line
can be wrong sometimes in the video there are cuts".

- **Props** (max `HW_PROPS_MAX` = 3, a group after Outfits; a Library *Props* picture dropped anywhere lands there): each
  gets an @Image after the outfits. Gemini's read (the same call, the same reel frame) adds `props[]`: `what` (the object)
  and `replaces` (the object in the frame it takes the place of, `""` = added to the scene). The code writes the
  **PROPS** line with the tag: "@Image7 (what) replaces X in @Video1: the same place, size and movement, with its shape,
  colours and details exactly as in @Image7 … Nothing of the look of the object it replaces, in @Video1 or in SETTING,
  remains." Library words win over the read's `what`. Not read → "takes the place of the object like it in @Video1".
- **Notes** (a textarea under the bar, ≤ 600 chars): `HW_NOTES_HEAD` + the text as written, after SETTING — "NOTES (where
  they differ from anything above, the notes win): …"; typed @img3 / @vid1 become @Image3 / @Video1.
- **Cuts** (`HW_CUTS`, every Control's MOVEMENT): "One continuous shot, no cuts." → "The same shots and cuts as @Video1:
  a cut only where @Video1 cuts, at the same moment, and never anywhere else."
- The live step list names prop pictures "Prop" and shows the read's "what · replaces X".

**Shown before any paid try** (his 04:38Z rule): Gemini's read + the full prompts on two Elena biker reels with another bike
as the prop, `/mnt/project-files/motion-picture-jobs-1214/props-test/` (the read named the bike to replace on both;
≈ $0.01 + 30 s per read as before). **Gates:** tsc 0 · lint 0 errors · happywan 42/42 (new O3; P1 fixtures repinned for
the cuts line) · live-steps 18/18 · studio-play 140/140 · wan 7/7 · build. **Migration?** No. Worker deploy: yes (the
system workflow's inputs and the read).

## OF5 · The scene description follows cuts and place changes (12-14 ~07:20Z)

**The owner, 12-14 07:07–07:08Z:** "The scene description must be aware of the scene change if there are transitions, if the
background is moving … if there are cuts and different environments, then yeah, the scene description must catch that";
"don't force different scene descriptions. If there's one scene description, that's it".

`HW_SCENE_SYSTEM` gains a **Places** rule: one place (even with cuts between closer and wider shots) = one description, no
mention of shots or cuts; only a real move to a different place (after a cut, a transition, or as she travels) = each place in
order, each with its own look and light, placed by the cut or the move and never in seconds (Gemini put the test's 4 s cut at
"about 3 seconds"; the depth map carries the moment). Background now names scenery passing by; length 80–140 words for one
place, up to 200 for several. Tested (Gemini only, ≈ $0.05, `/mnt/project-files/motion-picture-jobs-1214/scene-cuts/`): reel 14
(courtyard → road) and a kitchen → gym join get both places in order; Aria's beach (a wide → close cut) and Isa's one-shot
bedroom stay one place. Fixture `describer-prompt.txt` repinned. Gates: tsc 0 · happywan 42/42 · build.

## OF6 · By default only her face, grey bust and grey body (12-14 ~07:35Z)

**The owner, 12-14 07:27Z:** "by default we also add img2 and img3 in the prompt, lets just by default append img1, img4 (the
front bust up) and img 5 (the circled out knee up)". `hwHerDefaults` now leaves the second angle and the expressions places
empty: a fresh bar sends her face ★ (@Image1), her grey bust (@Image2) and her grey body (@Image3), then the extras, outfits
and props. More of her still goes in through the bar's + (listed with her face pictures); a draft that picked an angle or an
expressions picture keeps it. Gates: tsc 0 · lint 0 errors · happywan 42/42 (S1/S2/S4/S5 repinned to three places) ·
studio-play 140/140 · live-steps 18/18 · build.

## OF7 · The Skeleton gets the scene description too (12-14 ~07:45Z)

**The owner, 12-14 07:34Z:** "i think setting text should also be in the skeleton so add that too". `hwHasScene` now includes
the Skeleton: the same Scene description tick (on by default), the same Gemini 3.8 Flash call on the clip, one more call per
Skeleton press on the account's OpenRouter key. Its SETTING line reads "SETTING (the place around her, as @Video1 shows it):
… The sound of @Video1." (the skeleton's driver shows the room itself; the grey drivers keep "@Video1 carries none of them").
None stays without it (not asked). The tick's tip no longer says only grey drivers. Gates: tsc 0 · lint 0 errors · happywan
42/42 (P6/P7/R/S4/S5/E7 for the Skeleton's scene) · live-steps 18/18 (the Skeleton's plan has the scene step) · studio-play
140/140 · build.

## OF8 · The read finishes the prompt: a few reel-specific sentences, no word changed (12-14 ~08:05Z)

**The owner, 12-14 07:29Z:** "the reference gemini should have more context, it reads also the scene description and has
control over the full prompt where it think its natural to add stuff so its not generalized … but it must usually not change
the parts that work"; 07:41Z, after the Gemini-only test (4 reels, $0.042, page
https://claude.ai/artifact/Waprw1KyDFgFZPmrxbnMyP): "yes looks good lets do this". Still ONE read call (no new paid step): the
recipe builds the prompt first without the read's answer (the draft), and `hwReadAsk` tells the reader its usual ask, then
"The scene of the reel: …" (when there is one), then the draft, with the pictures it sees named by their @Image tags. The read
answers `additions` beside its grades (HW_SORT_FORMAT: line ∈ OUTFIT · PROPS · MOVEMENT · SETTING, text), at most two short
sentences a line. `hwSortedOf` keeps them only when the line is one of those four, the text is ≤ 300 characters and has no sound
or body-shrinking word (says, words, voice, music, sound(s), smaller, slim, thin, petite, flat …), two a line at most.
`hwAddTo` then appends each to its line's own words (OUTFIT before "Her clothes come only from", MOVEMENT before the cuts
sentence, SETTING before "The sound of @Video1.", PROPS at its end) and drops one naming a tag the prompt lacks or a line the
prompt doesn't have: every locked line (SOUND, FACE, BODY, the opening) is never touched, and taking the additions out gives
the prompt back word for word (golden R4). The live steps show them as "Added to MOVEMENT: …". The read's max_tokens 3000 →
4000 (it now writes a few more sentences). Gates: tsc 0 · lint 0 errors · happywan 43/43 (W7: the read's text has the draft; R4
the finisher) · live-steps 19/19 · studio-play 140/140 · models 188/188 · system-runs 25/25 · wan 7/7 · build.

## OF9 · Her default body pictures come from her References page (12-14 ~09:05Z)

**The owner, 12-14 08:46–08:48Z:** "also why are we using the grey clothing as defaults?" … "yes i rather have the references
from the references page be used, arent the gray clothes always in extras?". `hwHerDefaults` now starts a bar with her slot
01 (face ★, @Image1), slot 06 Bust-up (@Image2) and slot 08 Body front (@Image3). An empty 06 falls back to her "Bust, clothes
grey" extra, an empty 08 to her "Body, no face, clothes grey" extra, then her body ★. With her References pictures there,
`hwGreyOf` finds no grey picture, so BODY drops the grey-clothes / white-circle words and says instead "The clothes in @Image2
and @Image3 only show her shape: they are never worn and never appear." (only for non-grey pictures in the bust / body places;
a grey pair keeps its words byte for byte). OUTFIT already says her clothes come only from the outfit pictures. Every live
character (Anna Lush, Aria, Elena, Isa, Katzu, Valentine) has 01, 06 and 08. Data (08:50Z, his card pick): Aria's slot 06 =
her "Bust, pro 1" picture; the old Bust-up went to Extras as "Bust-up 2" (the app's own slot-swap behaviour). Gates: tsc 0 ·
happywan 44/44 (S1 the References defaults + fallbacks + BODY words; S4 picks the grey pair by hand) · studio-play 140/140 ·
live-steps 19/19 · build.

## OF11 · A note can rewrite what she wears in OUTFIT (12-14 ~10:00Z)

**The owner, 12-14 09:23–09:24Z:** "so notes work? like if the video shows 2 outfits, i put 2 outfits and add a note to gemini
it will understand what i want?" … "make sure gemini has the power to rewrite that line if my note approves it … dont add
uneccessary stuff like mentioning transtiion just make sure if i add the note it has the power to do so". The read answers
`outfit_line` ("" unless the prompt's NOTES line changes what OUTFIT says; when only as the notes say it, never a moment of
its own). `hwSortedOf` keeps it as words (≤ 700, no sound / body-shrinking word, "OUTFIT:" and a dangling comma off);
`hwPrompt` uses it only beside a note, and only when it names every outfit picture and no other (@Video1 allowed): then
OUTFIT = the rewrite + the bust push + "Her clothes come only from …" + "Nothing of the clothes of the woman in @Video1 remains.
She has no tattoos.", the opening says "for her outfits" (2+), and the read's OUTFIT additions are dropped (written for the
old line). No note, a wrong tag or an outfit left out = the line as built, byte for byte. The live steps show "OUTFIT
rewritten for your notes: …". Tested Gemini-only (results `/mnt/project-files/motion-picture-jobs-1214/outfit-note-rewrite/`):
Katzu 2 outfits + note = "she first wears @Image5 … and then … @Image6 …"; no note = ""; Aria 1 outfit + a note naming
@Image5/@Image6 (never sent) = rewrite refused by the tag check. Atlas's chat gateway answered a random 400 "bad request" for
some exact request bodies (a trivial change passed; deterministic per body) — test-harness noise, production reads go through
OpenRouter. Gates: tsc 0 · lint 0 errors · happywan 45/45 (R5) · live-steps 20/20 · studio-play 140/140 · build.
