# EV1 · The Studio engine menu: one row per model, its variants beside it, ★ the recommended one (2026-11-29)

**Ask (Bartolic, after Adam's proposal to hide the Dev twins):** keep every variant in Image Studio and Video Studio, but
stop repeating one model ("Nano Banana 2.1" was four rows: Edit, References and the Dev build of each). Show the model
once, open its variants in a panel to the right, and mark the preferred one with a star so the easy path lands on it.
The Playground is unchanged. "Always max quality / no quality setting" was NOT decided: quality settings are untouched.

**What changed.**
- `src/lib/models/engineVariants.ts` (new, pure): `modelKeyOf` (the id without `-developer` and its mode segment),
  `modelsOf` (a family's versions → models, release order kept), `variantLabels` ("Edit", "References · Dev"),
  `preferredIds` (the ★ ones, for Search).
- **The ★ rule:** a daily model (`DAILY_MODELS`, the team's picks) when the model has one; else the Dev build where the
  Atlas check of 2026-11-29 (project file `atlas-proof/atlas-dev-vs-normal-report.html`) found the same settings and
  output for less — Nano Banana (all), GPT Image 2, Grok Image 2.0 (`DEV_SAME_QUALITY`); else the plain build. Within
  that, Edit before References. GPT Image 2.5 Sunburst / Flare keep the plain build ★ (their Dev builds lack the quality
  setting). Models the check did not cover (Grok Video 1.5, MiniMax H3, Gemini Omni Flash) keep the plain build ★ until
  someone checks them: add the key to `DEV_SAME_QUALITY` to flip one.
- `EnginePicker.tsx`: the family column lists models. A one-variant model is the old version row. A model with variants
  is one row (its ★ variant's mode and chips, or the variant in use) plus an "n ›" button. A click on the row picks
  the ★ variant (or keeps the one in use). Desktop: hovering the row (or the button) opens a third column with the
  variants, the panel widens 720 → 1000 px; a one-variant row closes it. Phone: the button opens the variants in place
  of the list, with a Back row. Search still lists every variant flat, ★ marked.
- `familyLine` counts models ("Google · 6 models"), not versions.
- `AnchoredPop` re-places a popup whose size changes while open (ResizeObserver), so the wider panel stays on screen.

**Gates.** tsc 0 · lint 0 errors (45 warnings, none new) · wan:golden 7/7 · studio:play-golden 51/51 (+2 EV1) ·
models-page golden 308/308 · `next build` clean.
**Walk:** cloud container, no login: a throwaway public stand-in page (never committed) rendering the real
`EnginePicker` with `/api/models` + `/api/models/specs` answered from the catalog snapshot; 1440 light + dark, iPhone 13
light + dark: hover → variants column, pick a variant, click a model row → its ★ variant, Search, Video Studio's Grok;
0 console errors, no horizontal scroll. Chips are partial in the walk (only schemas with saved fixtures); live reads all.

**Migration?** No.
