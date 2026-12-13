# 2026-12-13 · EP1 + EP2 · Engines get the plain model's prompt (tags, Templates); the Inputs popup beside Generate

**The ask** (the owner, 07:05Z): "the prompt in Custom Engine is very different … from what we're doing with just pure raw
models … The prompt actually has the mechanic to track the references. We don't have that in Motion Control and C-Dance
Creative, which is wrong … look how the templates are … implement a consistent design across these things even tho its an
engine vs standalone model interface". Then (07:17Z): "before generate it should also show what is going in the actual
happywan model, the control the prompt the references everything on one popup screen just like we have the popup on the
depth map and this kinda design should be also on regular models too". Then (07:37Z): remove the tag legend under Motion
control's prompt ("@Image1, @Image2 … = the pictures above … {scene} = …").

**EP1 · one foot.** `composer/PromptFoot.tsx` is the pinned foot the plain model had inline in `StudioPlay`: the grip
(usePromptGrow), the Template row (`TemplatePicker`: the account's own templates, Save as new template, the character tags),
the tagged prompt (`TagPrompt` / `ChipText`: @img1 / @vid1 / @aud1 chips, the @ menu), the Settings fold (`panelOf` rows,
`ShapePicker`, Seed), the blocked line, the Tries / Generate row. The page passes what every foot shares (`FootShared`:
grip, templates, characters, kind, flush, press, Lightbox opener); each caller passes its template pick, its prompt, its
settings panel, the left of the Generate row and the price. The plain model, Motion control (`HwFoot`) and Seedance creative
(`ScFoot`) all render it; nothing else draws a prompt box (`StudioPlay` has no `<TagPrompt` left).
- **Tags.** The tiles and the box use the app's tags (img1 …, vid1 …) as a plain model does. Motion control: the reel vid1,
  her 360° videos vid2 …, her pictures img1 … in the order HappyWan gets them (`hwTagRefs`). Seedance creative: img1 … in the
  manifest's order (`scTagRefs`). `appTagOf` (lib/studio/tags.ts) reads any token form ("@Image3", "@vid1") as the tile's tag.
- **The engine's prompt is the box's default.** Motion control: the box shows the engine's prompt in app tags
  (`hwBoxPrompt` = `normalizeTags(hwBarPrompt)`) and follows the references until typed over; typing makes it the bar's own
  (sent as typed, written `@Image1 / @Video1` by `hwSentPrompt` → `wirePrompt` → 图1 / 视频1 on the wire only, HFD6). Reset
  (beside Templates, only while it is the bar's own) puts the engine's back and clears the template. The press with the
  engine's prompt still sends no prompt (the worker writes it); golden E1: box → run is every tested prompt byte for byte.
  Seedance creative: Write puts Neon's words in the box (`scBoxPrompt`, @Image → @img) and clears the template; his checker
  and Seedance read `scSentPrompt(box)` (@img → @Image); the checker's messages are shown in app tags.
- **Templates.** The Template button is the same picker. A pick fills the box (the bar's own then) and is kept in the
  engine's settings (`tpl` / `tplName`), stamped into the try like a plain try (`templateStampOf`: counted only while the box
  holds its text). An engine's template is its own: `openedDraft` keeps the page's template when an engine try is opened
  again. No built-in engine templates (TM1 stands: the account's own templates only).
- **The engine's inputs moved up.** Control (Motion control) and Appeal / Physics / Length / note (Seedance creative) are
  rows under the references in the scroll; the foot is the plain one. Seedance creative's Write button sits beside the
  Template button (its price on it); the box is read-only while Neon writes.
- **Removed (07:37Z):** every line under Motion control's prompt explaining the tags and {scene}.

**EP2 · Inputs.** A button "Inputs" (eye) beside Generate, in every foot, opens one popup on the popup glass
(`composer/SentPop.tsx`; `lib/studio/sentView.ts` builds it, pure): the model and the price; an engine's Control with its
preview clip (the Control list's); every reference with its tag in the order the model gets them (a click = the Lightbox over
them); the prompt word for word as the model reads its tags (@Image1 …, never 图); the settings (a seed of -1 = Random).
Nothing is sent from it; Generate stays one press. The prompt there is read-only text and looks it (07:51Z "rn it looks editable"): no box, no fill, a quote rule at its left; it scrolls in place and can be selected.
- Plain model: `sentOfInputs` over the very inputs the price is read from (`built.inputs`, her voice's when on, with a line
  for the lip-sync pass).
- Motion control: `hwSentView` — her pictures (reference_images), then vid1 = the reel, captioned "<Control>, made from the
  reel during the run" and dimmed (None: "The reel's first N s"), then her videos; Duration = the clip; {scene} marked in the
  prompt with "Gemini 3.8 Flash watches the reel and writes its place, colours and light here during the run".
- Seedance creative: its Generate inputs (`buildStudioInputs` with the box as sent), each picture with its label, and "The
  clip goes to Neon only (for Write), never to Seedance."

**Checks.** tsc 0 · lint 0 errors · wan:golden 7/7 · happywan:golden 34/34 (E1–E6 new) · seedance-creative 25 (E1–E3 new) ·
studio:play-golden 139/139 · build clean. Repins: character-swap "S the bar … its placeholder" and trending-ui "OP3 Generate"
read the button / box / flush in `PromptFoot` now. Red on main before and after (not this slice): draw 27/28,
library-handoff, outfit-extraction 62/63, saved 316/317, settings-line.
