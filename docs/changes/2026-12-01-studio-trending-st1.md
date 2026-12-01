# ST1 · The Trending Hub in the Studio (2026-12-01)

**Ask (Bartolic):** "I go to Trending and Carousels, and it says like 10 slides. I should be able to see all of the 10
slides here" · "the Trending section should have the Accounts page, like the full Accounts, Account Types, and Profiles
… so I can basically browse the Trending hub there in full capabilities."

**What.** The Studio's right side, source Trending, is the Trending Hub itself — not a second feed. Every view (Trending
with Reels | Carousels, Profiles, Account types → a character → a type → its accounts, a profile's library: Reels ·
Posts · Highlights), every filter, the character pick, the counts and the empty states are the Hub's own components.
- **A carousel is its slides** (TC1c's `slideRowsOf`): the Trending tab's Carousels and, in the Studio, a library's Posts
  show every slide as its own tile (`@handle` · `3/10`). Each tile drags into the bar or takes + (hover / focus; always
  on the phone) under CSW2's contract — `useDragItem`, `BarItem {from: "trending", t}` with `t = dropOfItem(post,
  slide)`: the post's id, the slide's 0-based index (the bar's tag reads "Slide 3 of 10"; `trending/copy` gets
  `media: [2]`). A click still opens the Hub's lightbox; its top row gets **Put in the bar** for the slide on show.
- **Select mode** stays (the hover box, the set bar). In the Studio it adds **Put N in the bar**: the picked tiles, in the
  grid's order, landed one after another (`useBar().landAll`). A place that holds many (a plain model's pictures —
  `BarPlace.many`) takes them all, up to its free places; a place that holds one (Character swap's picture, a tool's
  input) takes the first, and a toast says so. Desktop only (the phone's action bar is unchanged).
- **The query is not the URL here**: `TrendingHub({ q, embed })` reads its state from an adapter `{ qs, replace, push }`
  — on `/trending` the real URL (the page wrapper, unchanged behaviour), in the Studio a local string kept with the
  Studio's view (CSW7's keep: `KeptView.trq`, per Studio and account). The Image Studio opens on Carousels, the Video
  Studio on Reels (or CSW2's old per-Studio kind, read once), then each Studio's last choice. An older kept view's
  status ("Which") is dropped — the Hub's own status filter replaces it.
- **Not in the Studio**: the page-shell parts (View tools, the pushed strip, the tab bar, the ambient — `HubShell`),
  the lightbox's "Do manually in the Studio" (you are in it), paint-select (a drag means "into the bar"), the column
  slider (6 across in the ≈ 920 px pane at 1440; full width on the phone). Load more is an observer at the grid's end
  (the pane scrolls, not the Hub's own scroller).

**Where.** `components/trending/TrendingPage.tsx` (`TrendingHub`, `TrQuery`, `HubEmbed`, `HubShell`, `MoreWhenSeen`;
the library's Posts as slide tiles when embedded), `TrendingReels.tsx` (`wrapMedia` — the host wraps a tile's media,
no nested buttons), `lightbox/Lightbox.tsx` (`actions` in the top row), `studio/play/source/trending/`
(`TrendingSource.tsx` the host: the drag, +, Put in the bar; `model.ts` pure: `firstTrq`, `dropOfItem`, `stillOf`;
`hub.css` the Hub fitted to the pane), `source/useBar.tsx` (`land` returns a promise, `landAll`), `lib/studio/source.ts`
(`BarPlace.many`), `StudioPlay.tsx` (the model pictures' place is `many`), `lib/studio/keep.ts` (`trq`, `readTrq`).
`SourcePane.tsx` loses its own Trending feed.

**Checked.** tsc 0 · eslint 0 · `wan:golden` 7/7 · goldens: studio-source, studio-keep (repinned: `trq` replaces
`trending`), trending-ui (repinned: paint off when embedded), studio-play, character-swap, character-swap-video ·
`next build` clean · a walk on the dev server against a stand-in Supabase with a 10-slide carousel, profiles, account
types and a library (1440 light + dark, 390, and `/trending` itself), 0 console errors, no paid button pressed.

**Migration:** none.
