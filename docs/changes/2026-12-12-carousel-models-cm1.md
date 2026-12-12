# CM1 · Carousel engine: pick the models, a real Grid section, cut slides as outputs (2026-12-12)

Bartolic, 12-12: "we can't really change the prompter, and we can't really change the model … the prompt mechanism is
amazing"; "the grid doesn't have a good UI or good control … I don't know how [the four cut slides are] added to the outputs".

- **Prompt mechanism unchanged.** Positions, his texts, the scripts: byte for byte. A press with the default models sends
  today's run body exactly (goldens: carousel:templates G, carousel:grid F).
- **Models.** builtin:carousel (still version 4) takes optional `reader`, `maker`/`makerSpec`/`makerName`/`size`,
  `gridMaker`/`gridMakerSpec`/`gridMakerName`/`gridSize` (Describe & generate's scheme). `src/lib/carousel/makers.ts`
  builds each call: Nano Banana 2 keeps today's exact fields; any other model gets its own (makerFields). The reader must
  see pictures and answer a JSON schema (the readings are strict json_schema).
- **The bar** reuses Describe & generate's pickers (LlmMenu "Prompts written by", EnginePicker "Slides made by" +
  Quality); the Grid's rows sit under its position row ("Grid made by", Quality default 4K with a plain line when the
  model has no 4K, what it sends, Grid prompt + Edit). "Edit" opens the template manager (MetaEditor's pattern: Shown
  ticks, + New template, full texts editable). Blocked reasons are shown; steps and remakes name/use the picked models.
- **Outputs.** Before: the 4K grid was a generation, the four cut slides were bare files (not in All generations). Now
  the split step writes one $0 row per cut slide (model "grid-cut", mode "edit", ids per step+grid+panel, upsert); the
  recipe's finals are edit + split, so the 4K grid row is no longer final (it stays with the try). Old runs not backfilled.
- `useMakerPick` = the model-reading logic moved out of useDescribePress (behaviour unchanged, describe golden 76/76).
