# MT1 · Warn before Generate when the prompt names a missing reference (2026-12-03)

**Ask (Bartolic):** a tag in the prompt with no matching reference (e.g. @img2 with one picture) already shows red; on
Generate it should warn first: "Are you sure… the prompt is not in line with the references".

**Built:** the Studio's model Generate (Image + Video, the prompt box with tag chips) runs `missingTags(prompt, tagsOf(pics))`
(`src/lib/studio/tags.ts`, the same rule as the red chip) after the inputs are built and before the 480p question. Any
missing tag opens the shared confirm dialog: "Generate anyway?" · "The prompt names @img3, but there is no reference
picture for it. The prompt doesn't match the references." · Go back / Generate anyway. A warning, not a block. ⌘↵ goes
through the same path. The engines without the tag prompt (Character swap, Describe & generate, Carousel, video swap)
are unchanged.
