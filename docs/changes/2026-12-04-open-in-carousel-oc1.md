# OC1 · Open in Carousel from the Lightbox (2026-12-04)

**Asked (Bartolic, 12-04 11:02Z):** "when we open a picture in lightbox -> a picture that was generated not a carousel
from trending ofc and we have the option to open in carousel".

**Built:** the shared Lightbox (desktop rail + phone details sheet) shows **Open in Carousel** under Open in the Studio
for a picture of ours. It opens the Image Studio's Carousel engine with that picture as her picture
(`carouselEngineHref(url)` → `?engine=carousel&photo=`, already read by StudioPlay since CB2). Nothing is spent.

- Which pictures: `lightboxModel.carouselPhotoOf` (pure) — a picture on our storage; never a video, a Trending item
  (the "trending" variant, a post's picture, or any Trending file copied over: `isTrendingFile`), or a character's
  reference.
- Inside the Image Studio the link would land on the same page (its query is read once on mount), so StudioPlay passes
  `onCarousel`: the lightbox closes and `useCarousel.take` switches the engine in place, as "Use in Carousel" does.
- Files: `components/lightbox/OpenCarousel.tsx` (the row), `Lightbox.tsx` / `PhoneLightbox.tsx` (the `carousel` /
  `onCarousel` props), `lightboxModel.ts` (`carouselPhotoOf`, `LB_COPY.openCarousel` / `carouselHint`), `StudioPlay.tsx`.

## GP1 · the model and its settings in the Lightbox's Info (same PR)

**Asked (Bartolic, 12-04 11:12Z):** "also in lightbox if image has been generated show the parameters and model used so
we know quality".

- `lib/models/settingRows.ts` (pure): a run's inputs → one Info row per plain setting, in the order sent (Quality, Size,
  Resolution, Aspect ratio, Seed, …); the prompt, pictures / URLs / lists / objects and request plumbing left out; a
  long text cut with the whole in the tip.
- All generations (and every page on `feed/feedItems.ts infoOf`): a **Model** row (the run's model name, its id in the
  tip) + the settings from `params.run.sent` (what the provider got), else `params.run.inputs`.
- The Studio's output Lightbox (a plain model's tries, `outputLightbox.plainTryItems`): the settings under Model, from
  the run's inputs the page already reads for the side panel (`usedBy`).
- Not covered: Character swap / Carousel / tool steps (their steps already name the model per step), History's own rows.
