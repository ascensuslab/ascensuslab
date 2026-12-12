# 2026-12-12 · CH1 · a character's Clothing tab draws the Library page's picture detail again

**Why.** CH1's contract is that her character page's Library section draws THE Library page's detail. It is the same
component, and the golden checks it byte for byte. RD1j 9be725c8 (12-06: « Use in Studio », « See raw photo ») and RD5b
95a013ea (12-07: the « Raw photo » / « Clean outfit » pair block, View larger) put their wiring inline in LibraryPage.tsx.
So on /library a Clean outfit's detail had them, and on her Clothing tab the same picture did not. The characters-ui
golden could not run from 12-03 (CP1's lightbox.css; fixed in PR 351), so nobody saw the check go red. The audit's read:
restore the contract, with his look at the before/after shots before the merge (audit-1207/wave4-1212/ch1/).

**What.** `src/components/library/useDetailExtras.tsx` holds the Library page's detail extras, moved unchanged, as two hooks
in the order the detail needs them:
- `useDetailActions(lib, shownRef)` comes before useLibraryDetail. It covers RD1d See extracted outfit (its reads kept per
  picture), RD1j's hand-offs (the extraction template read once, one hand-off at a time) and a Clean outfit's raw. Its
  `options` go to the detail, and `box` is the side by side Lightbox.
- `useDetailPairs({...})` comes after the body. It covers the open picture's reads (a Done photo's outfits, a Clean
  outfit's raws), the template read on a Raw / Done photo, the pair block and View larger (THE site Lightbox over the
  grid shown, `viewer`). All outfits' pair index stays LibraryPage's (`pairOf`).

LibraryPage.tsx and CharacterFolder.tsx both call them. Nothing new is added beyond what /library already does for the same
picture.

RD5a's "pictures moved to the Trash: their detail closes" moved into the shared hook too: `actions.onGone` (LibraryPage's
usePictureOps calls it) closes the panel only while it still shows one of those pictures, through the detail's close that
useDetailPairs keeps with the open id. The detail is made after the operations that call it, and capturing `detail` before
its declaration made the React compiler skip the page. The behaviour is the same.

**Pins.**
- NEW `npm run detail-extras:golden` (5): the shared hooks by BEHAVIOUR, the audit's three lost pins. A real React 19 client
  render (no DOM library: a container node and a document to listen on), the real useLibraryDetail between the two hooks
  as both pages call them, and a stubbed fetch whose answers the checks release one by one. (1) shownRef follows the
  open picture (closed, a, b, closed). (2) A See extracted outfit read that answers after the panel moved on, or closed,
  opens nothing; one that answers while the photo is still shown opens the side by side Lightbox. (3) onGone closes the
  panel on a trashed picture it shows, and nothing after it moved on. (4) Each page's wiring (its own ref in, the detail's
  openId / open / close out; the Library page's deletes through `actions.onGone`).
- characters-ui 187/187: CH1 is green again. A new check pins what a static render cannot show (both Lightboxes mounted,
  the raws handed to the panel and the sheet, the same hooks on both pages). The golden now renders under a stub app
  router, as the app runs (the hand-off uses useRouter); a provider adds no markup.
- REPIN of source pins that read the moved code (library-handoff C, pair-view E3, raw-done I/J). Each now reads
  useDetailExtras.tsx, or the page plus it, so raw-done's "reads only, no dialogs, no runs" rules cover the moved code.
- library-ui 162, pair-view 28, raw-done 162, context-menu 56, delete-ask 15 and library-grid 19 are unchanged.
  library-handoff is 28/29 with the same red as main (the selection check).
- 9 plants turned red: the options, the pairs, the viewer or the raws dropped on her page; the stale-photo guard; the
  double hand-off; the panel not following on close; the preload; the raw read. The audit's 10 (review-358/faults.py)
  and 5 more on the delete close (never kept, closes whatever is shown, the Library's onGone dropped, a dead close handed
  over, either page feeding the hooks a null open id) are all red; the three behaviour plants go red in detail-extras.

**Walk** (production build, Aria › Clothing): View larger opens the Lightbox (« Compare with raw photo »), and Esc
closes only it. The « Raw photo » pair, « Use in Studio » and « See raw photo » are drawn. 0 console errors at 1440
light / dark and 390, and no write was attempted.
