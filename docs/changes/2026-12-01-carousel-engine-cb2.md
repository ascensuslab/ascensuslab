# 2026-12-01 · The Carousel engine is the Nano Banana carousel (CB2)

**Ask.** The owner, on CB1's Carousel (one Character swap per slide): "It was supposed to be Nanobanana 2.0 dev with my
specific prompts"; "carousels usually just need a face; very rarely they also need a body or a whole bust-up"; "you just
put in the picture you want, and that should already be a generated image of the model … if you don't have it, you
first do a swap … after the swap, you put that picture in the carousel, and then in the carousel you select different
positions you want"; "For now, just put those that we had before"; "a bit more settings" later; "very similar" to
Character swap.

**What CB1 got wrong.** It made the Carousel a Character swap per slide of a Trending post. The owner's Carousel is the
old CR1 page's maker: ONE picture of her (already her) → her positions, each slide a Nano Banana 2 edit of that picture
with his prompts (`lib/carousel/prompts.ts`, untouched, golden byte-identical) and her face picture.

**What changed.**
- **The engine `custom:carousel`** is no Character swap any more (`isCharacterSwap` = Character swap only). Engine menu,
  right after Character swap: "Carousel" · "Her positions from one picture" · "≈ $0.028 a slide"; its pane: "Put in a
  picture of her: a Character swap result or one of her pictures.", One press runs (the reading · once · Gemini 3.8
  Flash ≈ $0.004; one edit per slide · Nano Banana 2 · 1K · 3:4 · $0.028 a slide), the seven positions.
- **The bar** (`play/carousel/CarouselBar.tsx`, Character swap's panel look): **Her picture** — ONE place (a drop or +
  replaces it, × empties it); **<Name>'s face** — her face pictures, ★ her default first, the ringed one goes (a tap picks
  another); **Positions** — CR1's seven in its order and words, two groups (Her pose: Now · Big · Moment · Pro; The
  scene: Angle · Spot · Prop), each on/off with − n + (1–6, Now ≤ 2), "n slides", "Default · 4 × 2" (DEFAULT_PLAN:
  now · big · moment · pro × 2 = 8). The foot: "8 slides · Nano Banana 2" (or why it cannot go: Pick her first · Put her
  picture in first · She has no face picture · Pick at least one position) and Generate "≈ $0.23". **No Tries** (CR1 had
  none: one press = one carousel). Its state lives under its own engine id (`draft.settings["custom:carousel"]`,
  primitives), so the other engines' pictures stay.
- **The price**: the run route's dry run (free, nothing run) gives the per-slide rate, cached per plan + her; until it
  answers, $0.028 × slides + $0.004.
- **One press = ONE `builtin:carousel` run** (`POST /api/workflows/builtin:carousel/run`, the route CR1 used) with CR1's
  four inputs (`photo`, `characterId`, `faceAssetId`, `plan`) and the Studio's stamp: `params.source "studio"`,
  `params.studio = { v:1, model:"custom:carousel", pictures:[her picture], settings:{ plan }, characterId, … }`, note
  "Studio · Carousel". The generic run route now keeps a `studio` object (≤ the blueprint cap) as `params.studio`.
- **The try** (`play/carousel/CarouselTry.tsx`): the slide on show big (3:4, "Pro 2 · 8/8"); the side's Carousel section —
  her picture, then the slides in plan order tagged "Now 1" … "Pro 2" (a tap shows one), "k of n made" while running,
  **Download carousel** (one zip of the originals: `00-original.<ext>`, then `slide-01.<ext>`… over the made slides),
  **Again** (her picture and the positions back in the bar); the reader's position sentence; Made with. Next: Use as a
  picture · Use in Carousel · Cut-out · Make a video. Its tile in Your tries: the first made slide, the slide count top
  left. A tap on the try puts her picture, the positions and her face back (UR2).
- **Use in Carousel** on a finished Character swap try (Image Studio) and on any finished image try / slide: the engine
  switches to the Carousel with that picture as her picture (her and the positions stay); a toast says so.
- **Trending's "make it with her"** for a carousel post (Do manually, the panel's Open) now opens **Character swap** with
  the post's slides in order (`?engine=character-swap&carousel=<id>&for=`), one swap each — then a result goes to the
  Carousel. `/studio/carousel` 307s to `/studio/images?engine=carousel`; `?photo=upload:<our storage url>` lands as her
  picture; `?photo=trending:<id>` goes to Character swap's hand-off.
- **History / the lightbox**: a `builtin:carousel` run (and its slides) has **Open in Studio** again → the Image Studio's
  Carousel engine by its run (`/studio/images?open=<run>`: her picture, the positions, her face).
- **CB1's swap-per-slide removed**: `swap/CarouselSet.tsx` deleted, `SwapPics` back to before CB1, `useSwapPress` without
  the carousel bodies; a CB1 run (`custom:carousel` WITH a swap stamp) still reads as the Character swap try it is.

**Not in v1 (asked).** Her bust-up / body as extra references ("very rarely"): needs the owner's prompt line for them.
"A bit more settings": which ones.

**Files.** `lib/studio/carouselEngine.ts` (rewritten, pure) · `play/carousel/{useCarousel.ts, CarouselBar.tsx,
CarouselTry.tsx, carousel.css}` (new) · `characterSwap.ts`, `useStudioRuns.ts`, `useSwapPress.ts`, `SwapPics.tsx`,
`SwapTry.tsx`, `EnginePicker.tsx`, `engineCustom.tsx`, `StudioPlay.tsx`, `studio/images/page.tsx`,
`studio/carousel/page.tsx`, `api/workflows/_lib/handlers.ts`, `lib/workflows/client.ts`, `fromRow.ts`,
`DoManually.tsx`, `panelModel.ts` · `swap/CarouselSet.tsx` (deleted). No migration; `lib/wan/**` and
`lib/carousel/**` untouched.

**Goldens.** `character-swap-golden`: the CB section rewritten (33 checks: the engine not a swap, its row and pane, the
positions, the plan body, the bar's state kept, the blocked words, the price, the press, a CB1 run still a swap try,
Again, the slides in plan order, the zip names, the hand-offs, the redirect, Open in Studio). Repins:
`trending-ui-golden` (§4.5 the Carousel Open → Character swap), `trending-copy-golden` (the DM href and hint),
`studio-ui-golden` (OS: a `builtin:carousel` slide / run opens the Carousel engine by its run; an old slide row none).

**Walk** (Playwright, fake Supabase; Generate never pressed; the only POST, the price's dry run, answered by the walk):
1440 light + dark and 390, 0 console errors. Screenshots: `/mnt/project-files/character-swap-build/carousel-v2/`.
