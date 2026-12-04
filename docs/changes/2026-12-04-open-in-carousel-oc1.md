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
