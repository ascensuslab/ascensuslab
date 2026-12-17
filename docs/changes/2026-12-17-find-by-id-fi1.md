# FI1 · Search finds a copied id, and opens its file in the Lightbox (2026-12-17)

**Ask (Bartolic, 12-17 15:31Z):** "when I copy the ID of an image and try to search for it, it doesn't find it … The
point is, I want to know how that image was generated … When I search for it and open it, it opens Lightbox, probably,
and I should be able to see how it was generated, or open it in Studio".

**Cause.** Copy ID (MI1, `lib/mediaIds.ts`) gives the id of the row that STORES the file: a `generations` row
(`<uuid>`, or `<uuid>#<n>` for the n-th file of a row with several — a GPT Image try with N = 6, a swap), a step's own
file (`workflow_steps`), her reference (`character_assets`), a Library picture (`wardrobe_items`), a Trending post or
picture (`profile:instagram:…#2`, `manual:…`, `-100…:…`, `highlight:…`). ⌘K only looked ids up in `workflow_runs`, old
bar rows (generations with NO workflow stamp — every Studio try has one), `bulk_batches` and `characters`. So no copied
picture id ever matched, and `…#3` was not even read as an id.

**What changed.**
- `lib/findById.ts` (pure): `readMediaRef` reads every id Copy ID writes; `MediaHit`; `lbItemOfHit` = the Lightbox item
  of a step's file (Made from = the files it was sent, Info, Open workflow = its run), her reference, a Library picture,
  a Trending picture (Open original). `lib/findByIdServer.ts` `findMediaById`: one pk read per table, all at once,
  scoped to the acting account (Trending's tables are everyone's); a generation comes with its run (a batch child named
  by its batch) and her name.
- Search: a new first group **Pictures and videos** (`GroupKey "media"`, `SearchRow.media`). `<uuid>#n` and a Trending
  id ask nothing else; a bare uuid still searches runs / characters too. Its row: the id (mono), "Picture · GPT Image 2.6
  Sunburst Edit · Katzu", the picture as its lead; `href` = its home (the run view, her page, the Library, the profile)
  for ⌘-click / Recent.
- Opening the row (palette Enter / click, the phone screen) calls `openMedia(id)` (`components/mediaOpen/openMedia.ts`,
  no CSS) → `MediaOpener` (mounted once in AppShell, `next/dynamic`, an ask made before it mounts waits) →
  `GET /api/media/open?id=` → the Lightbox over the page you are on. A generations row goes through the Feed's own
  pipeline (`feedItems openedItemsOf` = Saved's set named by its run → `lightboxItemsOf`), so Details read as in All
  generations: Made from, the model and every setting sent, Cost, Open in Studio (or Open in Playground), plus **Open
  workflow** = the run step by step (`/history/<run>`). Every file of the row walks (← →), the one the id names opens
  (a swap's raw → its output with the Raw toggle). Unknown id → "Nothing matches"; `openMedia` on one → a toast.
- No migration, no write, nothing spent.

**Checks.** `npm run search:golden` 78/78 (15 new FI1 checks; 1 repin "FI1 REPIN": the fixed group order now leads with
`media`). `scripts/find-by-id-walk.mts` 32/32 on REAL production rows read once by SQL (a 6-picture GPT Image try,
a Motion control depth step, a Trending carousel): 1440 dark + light and 390, 0 console errors. tsc 0, lint 0 errors,
build clean, wan:golden 7/7; the goldens that import the touched files unchanged (feed-finals 70/71 and team's I were
red on main before).

**Not done (flagged):** a storage key (a file no row stores, "1790….png") names no row, so it is still not found; the
Lightbox opened this way has no team "By" row; pasting a file's link (Copy link) is not searched.
