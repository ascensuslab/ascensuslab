# CS1 · Character swap in Image Studio: the picture to reproduce, the meta prompt, Neon's prompt (2026-11-30, Daniel's agent)

**Ask (Bartolic, 13:11Z; "go" 13:14Z):** *"first you select engine and character … then instead of first images
pictures, first [the] picture you wanna reproduce. And then we also have like the meta prompt for the prompting … the
meta prompter is neon … the meta prompt also needs to be like templates … prompt templates, and then … also meta prompt
templates for the neon model. And this is like another step here in Image Studio where you kind of prepare the prompt
… another step between … pictures and prompt."* The recipe is the carousel picture swap he locked at 12:38Z
(`src/lib/tutorials/carouselSwap.ts`): Neon describes the picture with `neonDescribe(ARIA_LOOK)`, Depth Anything V2 makes
its depth map, Seedream 5.5 edit gets [depth map, face, bust grey, body circle grey] and `swapPrompt(ARIA_LOOK, <Neon's
answer>)`.

**The flow** (`/studio/images`, Image Studio only; Video Studio unchanged):
1. **Engine and character.** "Character swap" is the Engine menu's first row, under "Combos". A combo is plain data
   (`src/lib/studio/combos.ts`: id `combo:character-swap`, the main model `bytedance/seedream-v5.5/edit`, the depth
   model and Neon from `src/lib/reels/definition.ts`, the default meta prompt and prompt from `src/lib/reels/prompts.ts`,
   imported). With it on, the settings, price and Generate are Seedream's as before. Picking it fills an empty prompt
   with `swapPrompt(ARIA_LOOK, "{{neon}}")` and an empty meta prompt with `neonDescribe(ARIA_LOOK)`; text already there
   is never replaced.
2. **Pictures.** The tray starts with **To reproduce**, the picture to reproduce. It is picked like any picture (her
   pictures, Trending, Saved, Upload, a drop); while it is missing, the first picture picked becomes it. It goes to Neon
   and the depth model, never to Seedream. Next comes **Depth map**, Image 1, locked first ("Step 3" until it exists),
   then hers (2, 3, 4 …; reorder and untick as before). With her Reels setup (`workflow_presets` "reels:setup") and none
   of hers in yet, the tray fills with face, bust grey, body circle grey (new `GET /api/reels/setup?character=`).
3. **Meta prompt (new).** A meta template menu, the meta prompt box, a line naming Neon, and **Write the prompt ·
   ≈ $0.065**. The press starts TWO runs at the same moment (CS1b, below): the depth model's and Neon's (the picture
   first, edge 1600, then the meta prompt, reasoning on). Each is polled on its own: the depth map shows in the tray when
   its run is done, **Neon's answer** (word count, editable) when Neon's is. Write again replaces both. Each run's stamp
   is `page: "prep"`, so it never lists as a try; the notes are "Studio · Character swap · depth map" / "… · Neon's
   prompt".
4. **Prompt.** Today's box and templates. Under it: `{{neon}} = Neon's answer, N words`, or "write the prompt first
   (step 3)"; with no slot, "Neon's answer is not sent" plus *Use the Character swap prompt*. What is sent is the
   prompt with the slot filled.
5. **Generate** (path unchanged): one Seedream run per try, images [depth map, hers in use, in order], the filled prompt;
   every try of the press reuses the same depth map and answer (no new Neon call). The stamp (`params.studio.combo`)
   keeps the combo id, the picture to reproduce, the depth map, the meta template and meta prompt, Neon's answer and the
   write's two runs, so *Open in Studio* (`?open=`) restores the whole page; opening either run of the write does too. The note reads
   "Studio · Character swap …". The try's side panel shows "Character swap · Seedream 5.5", the picture to reproduce,
   and what Seedream got (the depth map first, the prompt filled).

**Meta prompt templates** are the prompt templates' store (`workflow_presets` "studio:prompt") with a third
`values.kind`, "meta". They are saved, renamed, deleted and tagged to characters the same way. Step 3's menu lists only
them; no prompt menu ever lists one (`fitsKind`: a kind-less template is never meta). /studio/templates lists them
under **Meta prompts**; their tries are the Character swap tries written with them, and they have no Studio or Engine
chips. No migration.

**Server change (one, read only).** `GET /api/reels/setup?character=<id>` reads her setup (`setupOf`). The runs of a
write are the Playground's own one-step runs; the recipes are untouched (CS1b took back the first version's bundle).

**Files.** New: `src/lib/studio/combos.ts`, this page. Changed: `src/lib/studio/{play,templateKind,templates}.ts`,
`src/components/studio/play/{StudioPlay,EnginePicker,TemplatePicker,TemplatesPage}.tsx`, `useTemplates.ts`,
`play.css`, `enginePicker.css`, `src/app/api/reels/setup/route.ts`, the templates route's comment,
`scripts/studio-play-golden.mts`, `docs/{STUDIO,CODE_MAP,CHANGELOG}.md`. No wording in
`src/lib/wan/**` or `src/lib/reels/prompts.ts` changed. Old drafts in browser storage load as before (`combo` is
optional).

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · reels:golden 103/103 · studio:play-golden 119/119 (+28 CS1:
the picture order, the `{{neon}}` fill and its missing case, readDraft with old drafts, the meta kind, the stamp round
trip, the defaults equal prompts.ts byte for byte, the prep definition and its recipe) · workflows:worker:golden 86/86
(+4: a bundle takes `one` and runs depth then describe; a chain and another kind are refused) · edit:golden 25/25 ·
workflows parity 536/536 · routes 237 · builtins 320/320 · presets 131/131 · models:run 133/133 · mcp:workflows 142 ·
slots:templates 35/35 · build clean. Red before this slice and still red: workflows:golden (stops at C6 on the trash
`rpc` fake), swap:graph 34/41, studio:ui-golden (needs the untracked `design/`). The walk: StudioPlay and the Templates
page mounted in an esbuild harness with every call mocked (no paid call, nothing pressed against a real service), at
1440 light + dark and 390: Write the prompt pressed against the mock, the depth map and Neon's answer in, the slot
filled, the two template menus apart, the Templates page's Meta prompts section. 0 console errors, no page wider than
the screen. The harness found that the client dropped the "meta" kind (`useTemplates` tidy), and that the Templates
page's row strip widened the page at 390 (now `minmax(0,1fr)`); both are fixed.

## CS1b · the write in parallel, and its honest price (same day, a follow-up commit)

**Ask (Bartolic, today):** *"run in parallel"*, *"this must be immediate"*. The first version ran the depth map and Neon
as one bundle on the `one` recipe, one step after the other, because Trigger's wait must never sit inside a
`Promise.all` on the worker. CS1b drops the bundle and its server change (`src/lib/recipes/{index,one}.ts` and the four
bundle checks in `workflows-worker-golden` are back as they were, 82/82).

**Two ordinary runs, started together from the page.** "Write the prompt" makes two one-step definitions, the
Playground's own path (`src/lib/workflows/oneStep.ts`), and starts both in one `Promise.all` in the browser:
- **the depth map** = `depthDefinition(model)` = `modelDefinition(model, { advanced: true })`, inputs from the model's
  picture field (`depthInputs`; the model's fields come from `/api/models/info`, read once), stamped for Atlas;
- **Neon** = `neonDefinition(combo)` = `llmDefinition` on `parts` (json) + `reasoning` (boolean), inputs
  `{ parts: [{ file: picture, kind: "image", image: { edge: 1600 } }, { text: meta }], reasoning: true }`, stamped for
  OpenRouter.

Each run carries `params.studio` = `{ v: 1, page: "prep", part, pair: <the other run's id>, combo, source, meta,
metaTemplate }`, so neither lists as a try. The draft's `written` keeps both: `jobs: { depth, neon }`, each `{ run, at,
state, error }`. The page polls each running job every 2 s; the depth map lands in the tray the moment its run is done,
and Neon's answer when its run is done. The row reads "Depth map ✓ · Neon …". A failed run says which ("Depth map failed"
/ "Neon failed: <why>") and offers *Make it again* or *Ask Neon again*, which starts that one run alone. Generate says what
is missing in the same terms. Open in Studio on a try (whose stamp keeps `runs: { depth, neon }`) or on either run
restores the page; opened from one run, the other (its `pair`) is read on. A 428 (no key) opens that provider's key
dialog.

**The honest price.** The dry run said ≈ $0.023; OpenRouter charged $0.062619 for the locked run's Neon call (carousel test
2, source 2, step "describe" in `src/lib/tutorials/carouselSwap.ts`). Why the quote misses it
(`src/lib/workflows/llmEstimate.ts`): it counts ⌈chars / 4⌉ + 1,000 tokens a picture in, and `maxTokens ?? 1,024` out,
with no term for reasoning, which Neon bills as completion tokens. For this call that is 1,247 in + 1,024 out at $3 / $15
per M = $0.019. The real charge, if the input was about as quoted, is ≈ 3,900 completion tokens: the ~180-word answer
(≈ 250) plus ≈ 3,650 tokens of reasoning (fewer if the picture cost more than 1,000 tokens in). The quote cannot know reasoning tokens before the call, so Neon's line is now the
measured cost (`NEON_WRITE_USD` in `src/lib/studio/combos.ts`, with a comment naming the run it comes from), shown with
"≈". The depth map keeps its own dry-run quote ($0.002). **The button reads "Write the prompt ≈ $0.065"**; the retry
links read "≈ $0.063" (Neon) and "≈ $0.002" (the depth map). The quote rule itself is unchanged (other LLM steps, the
Playground and workflows quote as before).

**Gates (CS1b).** tsc 0 · lint 0 errors · wan:golden 7/7 · reels:golden 103/103 · studio:play-golden 122/122 (the
write's checks rewritten: both definitions and their inputs, both take `one` unchanged, the notes, a run read back per
part, the price = the measured describe call + the depth quote and the rule ≈ 3× under it, the prep stamp's part and
pair, Open in Studio from either run, each run busy / failed on its own and what Generate says, readDraft with junk
jobs) · workflows:worker:golden 82/82 (the bundle checks gone with the bundle) · the others as in CS1 · build clean.
The walk (the esbuild harness, every call mocked): Write pressed at 1440 light + dark; both runs started in the same
millisecond (pages "prep", parts depth + neon, each naming the other); the depth map in the tray while Neon was still
writing ("Depth map ✓ · Neon … · Writing 0:01"), then Neon's answer; one dry run only (the depth model); Neon failed
→ "Ask Neon again · ≈ $0.063" starts Neon's run alone; at 390 the same. 0 console errors, no page wider than the
screen.
