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

One React-compiler detail: LibraryPage's delete callback (`onGone`) closes the detail through a ref set in an effect, not
through `detail` captured before its declaration. With the new hook calls, that capture made the compiler skip the page.
The behaviour is the same.

**Pins.**
- characters-ui 186/186: CH1 is green again. A new check pins what a static render cannot show (both Lightboxes mounted,
  the raws handed to the panel and the sheet, the same hooks on both pages). The golden now renders under a stub app
  router, as the app runs (the hand-off uses useRouter); a provider adds no markup.
- REPIN of source pins that read the moved code (library-handoff C, pair-view E3, raw-done I/J). Each now reads
  useDetailExtras.tsx, or the page plus it, so raw-done's "reads only, no dialogs, no runs" rules cover the moved code.
- library-ui 162, pair-view 28, raw-done 162, context-menu 56, delete-ask 15 and library-grid 19 are unchanged.
  library-handoff is 28/29 with the same red as main (the selection check).
- 9 plants turned red: the options, the pairs, the viewer or the raws dropped on her page; the stale-photo guard; the
  double hand-off; the panel not following on close; the preload; the raw read.

**Walk** (production build, Aria › Clothing): View larger opens the Lightbox (« Compare with raw photo »), and Esc
closes only it. The « Raw photo » pair, « Use in Studio » and « See raw photo » are drawn. 0 console errors at 1440
light / dark and 390, and no write was attempted.
