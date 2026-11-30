# FM1 · Every Image Studio model offers a format and a size (2026-11-30)

Adam (owner): in Image Studio every model must offer BOTH a format (3:4, 9:16, 1:1…) and a size (1K / 2K / 4K). Agency
agent; committed locally, not pushed.

**The gap.** Some image models take their size as free text ("W*H"), with no list: the Studio showed a bare text field.
In the saved schemas: Flux 2 Pro (edit, text-to-image), MiniMax H3 developer (edit, text-to-image), Qwen Image 3.0
(edit, text-to-image), Qwen Image 3.0 Pro edit. The live schemas add Flux 2 Flex edit, MiniMax H3 / H3 highspeed edit and
H3 developer edit-lora, Qwen Image 2.0 / 2.0 Pro edit, Seedream 4 edit / edit-sequential, Flux Kontext dev LoRA — the
same code covers them. GPT Image 2.6 (Flare, Sunburst) is NOT free text: its live and saved schemas both list 14–15 sizes
(checked 2026-11-30); it already had tiles + classes.

**What changed (Image Studio only; `src/lib/studio/freeSize.ts`, wired in `StudioPlay`).** A free-text `size` becomes a
list of "W*H" values, one per (format, class) the model's own rules allow, so ShapePicker shows the usual tiles and the
1K / 2K / 4K segment and the value sent is exactly the one picked:
- formats 3:4, 9:16, 1:1, 2:3, (Picture 1), 4:3, 3:2, 16:9 — SHAPE_ORDER's order and tips; "Picture 1" = the nearest
  format to picture 1's shape, at the top class, as for every model.
- classes: 1K = 1024² px, 2K = 2048², 4K = 4096² at the format's ratio, capped by the model's largest size (sides,
  then area); each side rounded to the model's multiple (16 when none is stated; nearest, else the largest
  rounded-down size that obeys). A class is offered only if the result still reads as that class by SZ1's MP bounds
  and obeys every stated rule. A format whose only class is 1K gets its LARGEST valid size (labelled 1K), not 1024²
  (Qwen 3.0 edit; Kontext dev LoRA, capped at 1536 a side). Default: 3:4 at the highest class (max quality).
- rules, read from the schema text — MiniMax: ×32 (developer; none stated for H3 / highspeed → 16), area
  655,360–20,000,000, ratio 1:3–3:1, sides 480–7712 (468–7745); Qwen 3.0 / 3.0 Pro: "Valid range: 512*512–1440*1440"
  (t2i …2048*2048) is ambiguous, so every size obeys BOTH readings — each side 512–1440 AND the pixel count 512²–1440²
  (the only models whose range is read from an "A*B–C*D" phrase) — or, where only the raw schema's minimum / maximum state them (normalizeSchema
  keeps none for a text field), from `SIDE_BOUNDS`: Flux 2 Pro / Flex sides 256–2048, Qwen 2.0 / Pro 512–2048, Seedream
  4 1024–4096, Kontext dev LoRA ≤ 1536. Flux Kontext dev states no format at all ("The size of the generated image.")
  and is left as it is.
- 3:4 sends: Flux 2 Pro 2K 1536*2048 · 1K 880*1184 · MiniMax H3 developer 4K 3552*4736 · 2K 1760*2368 · 1K 896*1184
  (the schema's own "common sizes") · Qwen 3.0 / 3.0 Pro edit 1K 1088*1440 only (both readings cap a side at 1440;
  only 1:1 reaches 2K, 1440*1440) · Qwen 3.0 t2i 2K 1536*2048 · 1K 880*1184. No 4K for Flux 2 / Qwen (their max is 2K-class).
- Wan 2.7 / 2.7 Pro image-edit (size = 1K / 2K only, the output follows picture 1's format): a muted note under the
  segment, "Format follows picture 1". Nothing else changes for them. **Superseded by FM2** (the note is gone; they get
  the format tiles + 1K / 2K, sent as "W*H": `2026-11-30-fm2-wan27-format.md`).
- Price: the estimate is read from the very inputs Generate sends (unchanged path). Past tries: SZ1 reads "1248*1648" as
  2K, pixels in the tip.

**Test switch (commit FM1-test, on top).** `localStorage["rs.studio.wan27fmt"] === "1"` (read in try/catch; anything
else = exactly the above): Wan 2.7 / 2.7 Pro image-edit get the format tiles + 1K / 2K and send `size` as "W*H" under
Alibaba's upstream rule — total pixels 768*768–2048*2048, ratio 1:8–8:1, sides ×16 (3:4: 2K 1776*2352, 1K 880*1184).
To be confirmed by one real run (Adam); then promoted (flag removed) or reverted (one commit). Promoted: FM2.

**Scope.** `StudioPlay` (`/studio/images`) only. Playground, Edit, Blueprints, Carousel unchanged (they keep Atlas's
raw field). Stored rows never rewritten; an old try's "1024*1024" still sends as it was (no tile lit).

**Gates.** tsc 0 · lint 0 errors (45 warnings, none new) · wan:golden 7/7 · studio:play-golden 73/73 (8 new FM1
checks: each free size's rules vs its schema, every offered (format, class) valid + classic label + one per class, the
3:4 strings, the format order, the fold = Size only and the sent default 3:4 top class, picture 1 → 9:16, the
Playground's field untouched, Wan 2.7 still "1K"/"2K") · size:golden 37/37 · models:page-golden 308/308. Build not run.
**Walk.** Throwaway public page (deleted, never committed) rendering the Studio fold with the real `Setting` /
`ShapePicker` for Qwen 3.0 edit and Wan 2.7 Pro; headless Chrome 1440 light.
**Not verified:** a logged-in walk (dark, 390); a real Generate on any of these sizes (Qwen 3.0's sizes are valid under
both readings of its range, so either way they pass).
**Migration?** No.
