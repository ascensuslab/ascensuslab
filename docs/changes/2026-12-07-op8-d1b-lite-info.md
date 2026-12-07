# OP8 · D1 follow-up — nothing cut shown as complete while a row is lite (2026-12-07, overnight)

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
