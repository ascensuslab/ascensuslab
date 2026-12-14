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

**Tested (Gemini only, then 3 videos on his word, ≈ $2.61 on TEAM3K).** Reads on the round-4 sets + Katzu's pajama set:
Isa large/full (was very large/thick), Katzu "top three buttons unfastened, revealing deep cleavage as the satin pulls
taut" before the frame; with the frame no clothes leaked from the reel woman. Waist / hips drift one step between reads.
Files: `/mnt/project-files/motion-picture-jobs-1214/`. Lesson (his 04:38Z word): any prompt change = show the new Gemini
outputs and exact prompts and wait for his go before any paid video.

**Files:** `lib/happywan/model.ts`, `lib/recipes/happywan.ts`, `lib/studio/happywanEngine.ts`, `lib/studio/play.ts`
(`lib`), `lib/studio/runSteps.ts`, `components/studio/play/happywan/{HappyWanBar,useHappyWan}.tsx`, `PickSheet.tsx` and
`source/SourcePane.tsx` (Library pictures carry their kind), fixtures `scripts/fixtures/happywan/of1-*.txt`.

**Gates:** tsc 0, lint 0 errors, `happywan:golden` 41/41 (P1-P7 repinned to the OF1 fixtures: every line but SOUND, BODY
and OUTFIT byte for byte the approved round 3 / depth / depth + face prompts; new R1-R3 for the reader, W7 the read run),
`live-steps:golden` 17/17, `wan:golden` 7/7, studio play / source / keep / sounds, unified-studio, system-runs, run-tray,
models, workflows builtins / worker, voice-engine green. Red on main already, not this change: `feed:finals-golden` 69/70
(voice-engine lipsync), `workflows:nodes-golden` (3), `workflows:parity-golden`.
**Migration?** No. The worker needs a deploy (new steps in the system workflow).
