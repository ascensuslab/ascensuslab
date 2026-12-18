# LD1 · Lightbox: Details on every open, Open in Studio first — 2026-12-17

**Asked (Adam, relayed by Bartolic 12-17 14:10Z as two screenshots):** "from saved folder, when we click on a content we
should have the informations that shows automatically so i can see all the infos as usual and also choose to open in
studio if i want because it is the not the case", then "we should have open in studio in first imo instead of download".

## Why it opened without Details

The Lightbox's `panel` state (Details) started open, but nothing set it back: a **Hide** or an **i** on one open lasted
for as long as the page stayed mounted, so every later open on Saved (any folder, the page never remounts) came up
without Details, and so without **Open in Studio**, which lives only in that panel. The same held on every page that uses
the Lightbox (All generations, History, a character's pages); Saved is where Adam met it. Side by side, Raw and a
reference's Original were already reset on close; Details was not. Reproduced first by the new walk (step 2 red on main:
"the next open shows Details again" got 0).

Open in Studio itself was not missing: the item in his screenshot had it once Details was open. It is absent only where
there is no Studio to open (an upload, an old GPU model with no Studio counterpart, Trending items, which have Do
manually instead).

## What changed

- `components/lightbox/Lightbox.tsx`: on close, `setPanel(!compare)` beside the other resets, so **every open shows
  Details** (Compare keeps its own closed start). Hide / i still close it while the Lightbox stays open, also across ← →.
- The panel's actions: **Open in Studio is the first action and the panel's one black button**; Download original moves
  under it, outlined. An item with no Studio to open (an upload, Trending) keeps Download original black and first. The
  rest of the order is as before (Save to…, In / Saved by, Move to…, Remove, Open workflow, Open in Carousel, Copy id).
- `components/lightbox/PhoneLightbox.tsx`: the phone's Details sheet in the same order (Open in Studio black 48 px, then
  Download original outlined). The sheet still opens from its button, as before.
- `lightbox.css`: `.lb-panel a.dl.mk-man.main` (the black link) and `.plb-root .plb-sheet a.dl.mk-man`.

## Gates

tsc 0 · lint 0 errors · build clean · wan 7/7 · new `scripts/saved-lightbox-walk.mts` 25/25 (the real SavedPage on fake
data, 1440 dark + light and 390, 0 console errors: first open shows Details with Open in Studio first and black; Hide and
i close it, a step keeps it closed, the next open shows it; an upload keeps Download black and first; the phone sheet's
order) · repins: feed:ui 356/356 ((o) rail + phone order, (t) Download now outlined), saved 420/420 ((l) the order),
media:ui 84/86 ((o) panel + phone order; the 2 inventory reds are red on main), slots:lightbox 51/51 (F: the close
resets Details too) · characters:ui 198/198 · trending:ui 354/354 · slots:templates 35/35 · trending:copy 62/65 (the 3 DM
reds are red on main).

Walk: `PLAYWRIGHT_CORE=/opt/node-tools/node_modules/playwright-core npx tsx scripts/saved-lightbox-walk.mts [shots dir]`.
