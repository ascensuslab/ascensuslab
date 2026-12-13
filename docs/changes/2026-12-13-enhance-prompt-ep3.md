# EP3 · Enhance prompt under a plain model's prompt — 2026-12-13

**Asked (Bartolic, 12-13 11:09Z, project thread, dictated):** "what we need also is an enhanced prompt mechanic. It
should be available for all the standalone models, so not for custom engines … there should be an enhanced prompt
option, where you can also select the actual model, and it's gonna help you enhance the prompt with it. It's also gonna
take in the references. So obviously some models cannot take videos. So yeah, it should show what kind of references are
going to get inputted … it's basically what the Claude connector does … It should be probably under the prompt …
similar way, we can select for like describe and generate. We have like describe with …"

## What changed

- **A plain model's foot** (the Image and Video Studio, any model of the Engine menu's models — never Character swap,
  Carousel, Describe & generate, Krea 2, Motion control, Seedance creative, Dubbing + Lip-sync or the tools) gets one row
  under the prompt (`PromptFoot`'s `under`):
  - **Enhance with** [the LLM] — the Prompt tool's model menu (`tools/LlmMenu`, new `short` prop): DeepSeek V4.1 Flash,
    Gemini 3.8 Flash, Grok 4.7, Claude Sonnet 5.5, then "All models" (every OpenRouter model that sees pictures), each
    row with what it reads (picture / video icons). Kept per Studio and account in the browser
    (`studio-enhance:model:v1:<kind>`). Default: the Image Studio = the picture reader (DeepSeek V4.1 Flash, PR1's cost
    rule); the Video Studio = Gemini 3.8 Flash (it watches reels).
  - **Enhance** with its price (≈ one call on the picked model's OpenRouter prices; "< $0.001" for the cheapest).
  - Under them, **what it reads**: the bar's tagged references as the prompt's own chips (img1, vid1, aud1). One the
    picked model can't read (a video for a picture-only model, Neon's clips while `NEON_VIDEO_OFF`, past 10 pictures /
    1 video / 1 sound) is greyed and struck through, the reason on hover; it still goes to the generation model. A click
    on a chip opens the Lightbox.
- **One press = one call** on the owner's own OpenRouter key: a one-step run through run-definition (History shows the
  request and the answer word for word), stamped `params.studio { page: "enhance", tool: <studio>, model, for }` — never
  a try (the strip reads only page null / "helper"); the run tray lists it as a text step that goes back to the Studio it
  was pressed in. Nothing runs unless Enhance is pressed.
- **What the LLM gets** (`lib/studio/enhance.ts`, the same facts the Claude connector's get_studio shows): a system
  message (`enhanceInstructions`: keep the owner's intent, refer to references only by their tags, say what each is for,
  no face description when a picture shows her, concrete and visual, a real candid Instagram look unless asked, one
  paragraph, the prompt only), then the user message: the Studio, the model, its settings as Generate sends them, her
  name + description, each reference's tag line ("attached below" or "not attached (why); the model still gets it"),
  the prompt as typed (or "empty: write it from the references"), then each readable file after its tag.
- **The answer** goes in the box (`enhancedPrompt`: a fence, a "Prompt:" head and wrapping quotes taken off; tags
  normalised), the template pick goes (as Claude's write), the box is read-only while it writes. **⌘Z** (or the toast's
  Undo) brings the prompt from before back while the box still holds the enhanced one.

## Files
`lib/studio/enhance.ts` (pure) · `components/studio/play/composer/useEnhance.ts` · `composer/EnhanceRow.tsx` ·
`composer/composer.css` (.cp-enh) · `tools/LlmMenu.tsx` (`short`) · `StudioPlay.tsx` (the wiring, the flush before the
press, ⌘Z) · `lib/runTray/model.ts` (page "enhance") · `scripts/enhance-golden.mts` (`npm run enhance:golden`, 15) ·
`scripts/run-tray-golden.mts` (+1).

## Not done / to know
- The instructions are fixed (not a pickable / editable meta prompt like Describe & generate's) — say if wanted.
- No paid call was made: the definition passes the workflow validator with the llm node's shapes; the screens are a
  dev preview with the real components (a logged-in walk was not possible from the cloud thread).
