# 2026-11-26 · ST1b · Carousel is reachable again

**Why.** Bartolic, after ST1: "we also need carousel as we had carousel was working". ST1 replaced the old Studio door,
which was the only way into the carousel mode, so `/studio/carousel` still worked but nothing linked to it.

**What.** Carousel is its own item in the Create menu (Studio · Carousel · Playground · Blueprints; `shell/dest.ts`,
dest `carousel` → `/studio/carousel`) and a "Carousel" button in the new Studio's top bar. The carousel mode itself is
unchanged (`components/studio/CarouselMode.tsx`, `useCarousel.ts`); it must be kept when the old Studio modes are removed.

**Goldens.** Repins only: `shell:golden` (the tab lists gain Carousel) and `models:page-golden` (the strip's labels;
this also clears its one failure left from BP1/TR1). No migration.
