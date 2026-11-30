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
   ≈ $0.02** (the price is the same run's dry run, which is free). The press starts ONE run (`runDefinition`) of a two-step
   definition, `prepDefinition`: the depth model on the picture, and an `llm` step (Neon: the picture first, edge 1600,
   then the meta prompt, reasoning on). The page polls `getRun`: the depth map shows in the tray as soon as its step is
   done, then **Neon's answer** (word count, editable; Write again replaces it). The run's stamp is `page: "prep"`, so it
   never lists as a try; its note is "Studio · Character swap · Neon's prompt".
4. **Prompt.** Today's box and templates. Under it: `{{neon}} = Neon's answer, N words`, or "write the prompt first
   (step 3)"; with no slot, "Neon's answer is not sent" plus *Use the Character swap prompt*. What is sent is the
   prompt with the slot filled.
5. **Generate** (path unchanged): one Seedream run per try, images [depth map, hers in use, in order], the filled prompt;
   every try of the press reuses the same depth map and answer (no new Neon call). The stamp (`params.studio.combo`)
   keeps the combo id, the picture to reproduce, the depth map, the meta template and meta prompt, Neon's answer and the
   write's run, so *Open in Studio* (`?open=`) restores the whole page; opening the write's run does too. The note reads
   "Studio · Character swap …". The try's side panel shows "Character swap · Seedream 5.5", the picture to reproduce,
   and what Seedream got (the depth map first, the prompt filled).

**Meta prompt templates** are the prompt templates' store (`workflow_presets` "studio:prompt") with a third
`values.kind`, "meta". They are saved, renamed, deleted and tagged to characters the same way. Step 3's menu lists only
them; no prompt menu ever lists one (`fitsKind`: a kind-less template is never meta). /studio/templates lists them
under **Meta prompts**; their tries are the Character swap tries written with them, and they have no Studio or Engine
chips. No migration.

**Server changes (two, small).** (1) `src/lib/recipes/index.ts` + `one.ts`: an unsaved definition of 2–4 `model` /
`llm` steps that each read only the run's inputs (none reads another's outputs; no `when` / `map`) now takes the `one`
recipe, which runs its steps one after the other. Before, only a single step keyed "run" did, so the run-definition
handler refused the two-step definition (400 "This workflow has no recipe."). Chains and other kinds are still
refused. (2) `GET /api/reels/setup?character=<id>` reads her setup (`setupOf`), read only.

**Files.** New: `src/lib/studio/combos.ts`, this page. Changed: `src/lib/studio/{play,templateKind,templates}.ts`,
`src/components/studio/play/{StudioPlay,EnginePicker,TemplatePicker,TemplatesPage}.tsx`, `useTemplates.ts`,
`play.css`, `enginePicker.css`, `src/lib/recipes/{index,one}.ts`, `src/app/api/reels/setup/route.ts`, the templates
route's comment, `scripts/{studio-play,workflows-worker}-golden.mts`, `docs/{STUDIO,CODE_MAP,CHANGELOG}.md`. No wording in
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
