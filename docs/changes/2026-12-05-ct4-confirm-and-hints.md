# CT4 · Content Tracker: ask before sending, every tool explains itself on hover (2026-12-05)

Adam, 2026-12-05, after testing CT2/CT3: a click on the Content Tracker tool sent at once — he wants a validation first;
and hovering the selection bar's tools explained nothing ("same for the other features of that menu").

## Ask before sending (`src/components/ctExport/useCtSend.tsx`, pure words `src/lib/ctExport/ui.ts`)
- 0. Every file already in the CT (the page's states: done / queued / running) → the existing "Already in the Content
  Tracker" toast, no question, no call.
- 1. The dry check (`dry: true`) now runs for ONE file too. Which character / her CT model asked as before. Something not
  saved for a model → the existing "Not saved for a model yet" dialog, unchanged: its answer IS the go-ahead (no second
  question). Otherwise the question (`CtDialog`, never native): **"Send to the Content Tracker?"**, Cancel · **Send**
  (primary); Enter sends, Esc / the scrim cancel. Only "Send" makes the real call.
- Its body (`ctConfirmOf`, `ctWhatOf`), the files already in the CT left out of the count:
  "1 picture will be added to Isa's Content Tracker." · "3 pictures and 1 video will be added to the Content Tracker
  (Isa · Anna)." · "2 videos will be added to the Content Tracker." (no model known) · one known + one not → "(Isa)".
  The name = the character the dry pass says it goes for (server: a dry pass now answers `characterId`), else the
  generation's character. Kind = the file's URL (`kindOfUrl`), carried on the target (`CtSendTarget.kind`).
- `send(targets, { confirm: false })` skips step 0 and the question: the failed popover's **Try again** and the failed
  toast's **Retry** re-send without asking again.

## Explanations on hover (`src/components/ui/HoverTips.tsx` + `hoverTip.css`, sentences `src/lib/toolHints.ts`, CT's `CT_HINTS`)
The app had only native `title`s on these buttons; its one styled tip was the Studio's shape tile (playground.css
`.st-tip`, local to ShapePicker / SettingHelp). HoverTips is that look, shared: the button carries `data-tip` (its name)
+ `data-tip-say` (one sentence) via `tipAttrs()`; one `<HoverTips />` per page (Saved and the Feed, desktop) draws them on
the popup glass, above the button (below when no room), never over it, after 300 ms of mouse hover, at once on a
keyboard focus, never on touch; gone on leave / press / Esc / scroll. The native title is set aside while it shows
(no double tip) and put back; pages without HoverTips keep their titles as before. `aria-label`s untouched.
Buttons: Saved's bar — Select all, × Clear the selection, Move to a collection, Download n originals, Compare n, Copy n
ids, Remove n (from this collection / from Saved), Send to Content Tracker / In Content Tracker, Open in Character swap,
Done. The Feed's — Select all, Clear, Download n, Save to…, Move n to Trash, Compare n, the CT tool, Done. The lightbox's
header — Raw, Side by side, Send to Content Tracker / In Content Tracker (/ Sending… / Couldn't copy), Details, Download,
Close. The tiles' CT marks too.

## The bar's CT icon
The selection bar's Content Tracker tool wears the Ascensus mark (`shell/BrandMark`, 16 / phone 18 — the other icons'
size) instead of the tray-and-arrow, read as "share". The lightbox's quiet button is unchanged.

## Golden
`npm run ct:golden` 114 (+9, section n: the words of what goes, one model / several / none / mixed, those in the CT left
out, all in → already, the dry pass's character, the hints). Repins (attributes added, nothing else): feed:ui (t) Raw's
markup, (x) `Download 3`'s markup and the Feed's Move to Trash line, (p) the set bar's Done; saved (l) the Feed's Move to
Trash line. saved 224, feed:ui 321, wan 7/7.

Walked on :3007 (the Feed): the CT tool's tip; a set with an unsaved file → the unchanged dialog; one Isa picture → "1
picture will be added to Isa's Content Tracker.", Cancel → only the dry call went. Not walked: Send itself (no real
send made), Saved (this account's Saved is empty), the phone.
