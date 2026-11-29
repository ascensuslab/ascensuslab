# AR1 · Aspect ratio tips + most-used first (2026-11-29, agency agent)

**Claim:** `src/components/studio/play/{ShapePicker.tsx,StudioPlay.tsx}`, `src/lib/studio/play.ts` (shape section only),
`src/components/playground/{InputsPanel.tsx,playground.css}` (the `Setting` shape branch + `.st-tip`), `src/components/edit/EditPage.tsx`
and `src/components/blueprints/StepPanel.tsx` (one prop each), `scripts/{studio-play-golden,models-page-golden}.mts`. No migration, no route.

**Ask (Adam):** a hover tip on each aspect-ratio tile (the ratio + a short use), the most-used shapes first, and 3:4 / 9:16 to start.

**What changed — once, in `ShapePicker` (it renders in Image Studio, Video Studio, the Edit page, the Playground's Settings and a
Blueprints step's Settings):**
- **Order** (`SHAPE_ORDER` in `lib/studio/play.ts`): pictures 3:4, 9:16, 4:5, 1:1, 2:3, auto; videos 9:16, 3:4, 1:1, 16:9, auto; then the
  rest in the model's own order. "auto" = an `auto` / `adaptive` option. "Picture 1" (the shape of picture 1) sits just before auto.
  Only the shapes the engine offers show, as before. The kind comes from the model (Studio, Playground, Blueprints step); Edit = pictures.
- **Tip** (`SHAPE_USES`): the ratio, its use ("Stories, Reels and TikTok"…), and the pixel sizes when they differ from the ratio. No tooltip
  component existed (the app used native `title`), so the tile's `title` became a small tip on the popup glass (`.hl-pop .st-tip`),
  portalled to `<body>` so no panel clips it, `pointer-events:none`. It opens for a mouse pointer or keyboard focus only: a touch never
  opens one, so a tap selects on the first touch. Hidden on scroll / resize / leave.
- **Start** (`startShapeOf`, `sentSettings(…, start)`): in **Image Studio and Video Studio only**, a shape not set by hand starts on 3:4
  (pictures) / 9:16 (videos) — the largest size of that shape (Seedream: 1776×2368) — when the engine has it; otherwise today's default
  (Like picture 1, or the model's own). A value set by the user, a template or an opened try is never replaced (only an unset value
  starts). The picker and what is sent / priced read the same function.
- **Not changed on purpose:** the Edit page keeps "Like picture 1" (an edit keeps its picture's shape); the Playground keeps the model's own
  default (its form starts from the model's values); a Blueprints step's unset size keeps today's meaning (saved workflows run as before).

**Gates:** tsc 0 · lint 0 errors · wan 7/7 · studio:play-golden 47/47 (+7 AR1 checks) · edit 25/25 · models:page-golden 308/308 (repin:
"panel: the Ratio as shapes" — the Wan video panel now reads 9:16, 3:4, 1:1, 16:9, adaptive, 4:3) · shell 147/147 · build clean.
`studio:ui-golden` has one failure (SR1 door) that is the same without this change. Walk: a throwaway public page with the real picker
(an image engine with all 15 ratios, a video engine with adaptive) at 1440 and 390 light; deleted after.
