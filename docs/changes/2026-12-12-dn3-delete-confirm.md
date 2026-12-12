# DN3 · Library: a confirm window on every delete, with its raw / clean partner (2026-12-12, agency agent)

**Asked (Adam).** "I can no longer delete outfits completely" — DN2 put « Remove from <model> » in a model's folder bar and
Delete was only in All outfits. And: "a confirm window on every delete, from wherever we delete; it says it leaves the
Library for every model, with its raw or clean version". He picked a check box. The Trash stays: Delete = to the Trash
for every model (restorable); emptying the Trash is the only final delete.

**What changed.**
- `src/components/library/deleteAsk.ts` (new): `askDelete(ids, {items, roster})` asks before every Library delete.
  - The title names the picture, or says « this picture » when it has no real name (`_`, none).
  - The body names the models that hold it and says « You can restore it from Media › Trash ».
  - « Also delete its clean outfit » is TICKED by default when a raw has outfits made from it.
  - « Also delete its raw photo » is NOT ticked by default when an outfit has its raw (a clean is often redone from its raw).
  - Each box shows up to 4 thumbnails; the Delete button counts the pictures as the boxes stand.
  - Pure parts: `deletePlanOf`, `deleteChecksOf`, `deleteIdsOf`, `shownName`.
- The window opens AT ONCE. The raw ↔ clean pairs read (`fetchOutfitPairs`) took ~6 s cold in the walk. While it runs, the
  dialog shows « Looking for its clean outfit or raw photo… » and holds Delete (Keep stays). The boxes come in when the
  pairs do; a failed or > 20 s read means no boxes.
- `ui/Dialog.tsx`: `confirmChecks()` — check boxes under the body (a list, or a promise of one), the confirm's words follow
  the ticks; the host lands late boxes only on the question still up. `rs.css`: `.rs-checks`, `.rs-check`, `.rs-checks-wait`.
- The callers that ask:
  - `PictureMenu.trash`: the right-click menu, the detail panel and the bars that use it.
  - `LibraryBody.removeIds`: Pictures and All outfits.
  - The right-click Delete no longer arms itself twice (`deleteStep` runs at once: the window is the ask).
- Delete is back in a model's folder bars, desktop and phone (`LibraryPage` `herDel`), beside « Remove from <model> ».

**Goldens.**
- `npm run delete-ask:golden` 15/15 (new).
- context-menu 56/56 (E3/E4/E6 repinned), raw-done 161/161 (P9), done-sync 17/17, wan 7/7.
- `library:ui-golden` 148/162: (G) repinned to « Delete n pictures »; the 14 failures (h, i, q, r, t, w, v, A, F, H, I) were
  there before this change.

**Walk (localhost:3005, Adam's Chrome, 1440 light).**
- Isa › Raw › Done, right-click › Delete: the window shows at once with the waiting line and Delete held; « Also delete its
  clean outfit » (ticked, thumbnail) comes about 3–8 s later; the button reads « Delete 2 pictures ».
- Valentine › Clean, select one, then the bar's Delete: « Also delete its raw photo » is unticked; ticking it gives
  « Delete 2 pictures ».
- Keep every time, so nothing was deleted. 0 console errors.
- Not walked: dark mode and the 390 phone bar (covered by the golden's wiring pins; the dialog uses the theme's tokens).
