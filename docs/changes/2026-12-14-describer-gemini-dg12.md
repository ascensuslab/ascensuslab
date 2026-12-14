# DG12 · Gemini 3.8 Flash is the default describer (2026-12-14)

**Ask (Bartolic, 12-14 10:08Z, in Describe & generate).** "also make the gemini 3.8 the default describer" + "also in the
prompt enhance". He said "gemini 3.8": Flash, the model Motion control and the Carousel reader already call
(`google/gemini-3.8-flash` on OpenRouter).

**Changed.**
- `MODELS.describer` (lib/llm-models.ts) = `google/gemini-3.8-flash`: the default of Describe & generate's **Describe
  with** and of **Enhance prompt** in both Studios (the Image Studio's Enhance was DeepSeek V4.1 Flash, the Video
  Studio's already Gemini).
- Describe & generate: `DESCRIBE_NEON` = `MODELS.describer` (was Character swap's `SWAP_NEON`), so the bar, the press, the
  recipe's fallback, the Engine menu's price (≈ $0.063 a picture: $0.009 + $0.054) and the engine pane's step name follow
  it. A draft keeps "" for the default, so a draft left on the default moves to Gemini; one with another model picked
  keeps it (DeepSeek picked by hand before today was stored as the default and moves too: they could not be told apart).
- Enhance: `ENHANCE_DEFAULT` both = `MODELS.describer`. A model picked in its menu is kept per Studio (studio-enhance:
  model:v1), as before.

**Not changed (still DeepSeek V4.1 Flash unless he says):** Character swap's meta prompt step (`SWAP_NEON`), the Prompt
tool (`HELPER_DEFAULT_MODEL`), Clean outfit's tags (`outfitTagsServer`). Krea 2's reader stays Qwen3.8 Flash. The
Carousel reader was already Gemini 3.8 Flash. `PICTURE_READERS[0]` stays the picture reader (the name of a step that has
not called yet, Character swap's).

**Gates.** tsc 0 · lint 0 errors (changed files) · wan:golden 7/7 · describe:golden 82/82 · enhance:golden 15/15 ·
character-swap:golden 329/329 (Engine menu price repinned 0.057 → 0.063) · studio:play-golden 140/140 ·
studio:keep-golden 48/48 · build. No paid call, no walk.
