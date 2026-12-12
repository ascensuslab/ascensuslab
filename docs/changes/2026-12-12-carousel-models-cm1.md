# CM1 · Carousel engine: pick the models, a real Grid section, cut slides as outputs (2026-12-12)

Bartolic, 12-12: "we can't really change the prompter, and we can't really change the model … the prompt mechanism is
amazing"; "the grid doesn't have a good UI or good control … I don't know how [the four cut slides are] added to the outputs".

- **Prompt mechanism unchanged.** Positions, his texts, the scripts: byte for byte. A press with the default models sends
  today's run body exactly (goldens: carousel:templates G, carousel:grid F).
- **Models.** builtin:carousel (still version 4) takes optional `reader`, `maker`/`makerSpec`/`makerName`/`size`,
  `gridMaker`/`gridMakerSpec`/`gridMakerName`/`gridSize` (Describe & generate's scheme). `src/lib/carousel/makers.ts`
  builds each call: Nano Banana 2 keeps today's exact fields; any other model gets its own (makerFields). The reader must
  see pictures and answer a JSON schema (the readings are strict json_schema).
- **The bar** (second pass after his "try again better"): the Positions panel keeps its old look; every model control is
  in the foot in Describe & generate's order and classes (dg-foot): "Prompts with" (LlmMenu), "Slides with" and, while
  the Grid is on, "Grid with" (EnginePicker), one Settings row "Slides 1K · Grid 4K · 3:4" with each Quality (a model
  with no 4K: a plain line says the grid goes at its highest). "Edit" opens the template manager (MetaEditor's pattern: Shown
  ticks, + New template, full texts editable). Blocked reasons are shown; steps and remakes name/use the picked models.
- **Outputs.** Before: the 4K grid was a generation, the four cut slides were bare files (not in All generations). Now
  the split step writes one $0 row per cut slide (model "grid-cut", mode "edit", ids per step+grid+panel, upsert); the
  recipe's finals are edit + split, so the 4K grid row is no longer final (it stays with the try). Old runs not backfilled.
- `useMakerPick` = the model-reading logic moved out of useDescribePress (behaviour unchanged, describe golden 76/76).
