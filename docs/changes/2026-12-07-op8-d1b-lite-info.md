# OP8 · D1 follow-up — nothing cut shown as complete while a row is lite; Compare reads its rows whole (2026-12-07, overnight)

After D1 the Feed reads its list lite (`params:params_lite`: `run.inputs` / `run.sent` cut to ratio and duration) and
reads the shown row whole on open. Until that read lands, the Lightbox's Info listed "Model" plus only what the lite
row kept, and Made from was empty; if the whole read failed, both looked complete. Now (`components/feed/feedItems.ts`):
a lite row's Info shows Model, Cost, File, By as before but no setting rows, and Made from is left out; the whole row
brings both. The audit thread's suggestion on PR 238.

**Checked:** feed-lite-golden B3/B4 (lite → no setting rows, no Made from; whole → both); feed-ui, feed-finals,
media-ui, history-ui, saved, trending-store: the same failing lines as main. Local production build with the whole read
held back 5 s: Info "Model GPT Image 2.6 Sunburst Edit · Cost · File" and no Made from, then "Size 1024x1536 · Quality
medium · Moderation low · Output format png" and Made from once it lands; 0 console errors. tsc 0, lint 0 errors,
build clean.

## Compare (the audit thread's find, a gap of D1 / PR 238)

The Feed's whole read is keyed on the Lightbox's open item (`openKey`). `CompareLightbox` keeps its own current item
and hands the page only `onClose`, so a compared row never opened before stayed lite: its Details cut (after the part
above: Model only), Made from missing, and Side by side not offered (`compareSourceOf` needs the sources). Before D1
all three worked. Now `FeedNext.tsx` reads every compared lite row whole while Compare is open (`store.whole`, 40 ids a
call); the effect runs again as rows land, until none is lite, and a read that brings nothing changes no state. Pinned
in feed-ui ("OP8 D1b FeedNext: while comparing…").

**Walked** (the same 3 never-opened Feed rows, select → Compare → first tile → Info): local production build with the
fix: one whole read for the 3 ids when Compare opens; Details Model, Size, Quality, Moderation, Output format, Cost;
Made from shown; Side by side offered; 0 console errors. Live without it (main ee090d4): no whole read; Details Model
and Cost only; no Made from; no Side by side; 0 console errors.
