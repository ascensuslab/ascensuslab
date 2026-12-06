# CT5 · Selection bar: "Send to Content Tracker" is a labelled button, tools in a sensible order (2026-12-05)

Adam, after testing the selection bar: the Content Tracker tool was the Ascensus mark alone — he wants to SEE the option,
words and all, like its neighbours; and the bar's buttons should read in an order that makes sense.

## The labelled tool (`src/components/ctExport/CtMark.tsx` `CtSendButton variant="tool"`, CSS `ctExport.css`)
- Desktop: `[mark] Send to Content Tracker`; every selected file already in the CT → `[mark] In Content Tracker` (the
  lightbox's done words), off. Busy (a send / dry check running) and off (nothing exportable) as before.
  `data-ct-send`, the aria attributes, the hover tip (`CT_HINTS.sendSet` / `sendSetDone`) and the confirmation flow are
  unchanged.
- The Feed: the bar's own `.ln` (30 high, radius 6, glass + ring, gap 6, 12.5/600, ink) with a 14 px mark — Save to…'s look.
- Saved: its tools pill's own `.ib`, widened for the words (`.ib.ct-tool`: auto width, 26 high, 12.5/600) with the 16 px
  mark of the other pill icons. The pill's other tools stay icons (that is Saved's bar design, SR3).
- Ink in light and dark: `.tr-root .tr-setbar .ln` / `.tr-root .tr-pill .ib.ct-tool` outrank trending.css's
  `.tr-root button{font:inherit;color:inherit}` (checked: ink #1d1d1f light, #fff dark).
- Phone: the neighbours are 48 × 48 icons, so the tool stays the mark (`.sec`) with its aria-label.
- Narrow: the Feed's row is one fixed line; under 1200 px its tool sheds the words (mark + aria-label + tip stay) so Done
  never leaves the screen (at 1024 the labelled bar pushed Done 5 px off). Saved's bar fits at 1024 with the words.

## The order — selection first, then save → send, then look / export, the destructive one alone at the end
- The Feed (desktop): `N selected · Select all · Clear` │ `Save to… · Send to Content Tracker · Compare · Download` │
  `Move to Trash` · (row end) Done. Phone: Clear · Save · CT · Compare · Download · the black Move to Trash.
- Saved (desktop): selection pill │ tools pill `Move to a collection · Send to Content Tracker · Compare · Download ·
  Copy ids · Remove` │ black `Open in Character swap` · Done. Move takes Save to…'s place (organise); Copy ids sits by
  Download (export); Remove (from this collection / from Saved) is the removal, last in the pill. Phone: Move · CT ·
  Compare · Download · Remove + the black primary. (`ToolsSaved` takes the CT tool as its `ct` slot.)
- Saved › Trash (desktop and phone): `Restore · Compare · Download` (Restore, the bar's verb, where Save to… stands).
- Nothing else changed: every button's action, words and tip are the same.

## Golden repins
- feed:ui (x) "the Feed: Save to… · CT · Compare · Download, then Move to Trash …; the Trash: Restore · Compare · Download"
  (the source order, desktop + phone, both bars). saved (l) "the Feed: Save to… first of the verbs, Move to Trash last".
- trending:ui (r) Saved's tools without a CT/compare are unchanged (Move · Download · Copy ids · Remove).
- Counts: saved 224, feed:ui 321, ct all passed, wan 7/7. trending:ui 319/326 and library:ui (crash) fail identically
  before this change (pre-existing, not touched).

Walked on :3007 (Adam's account, read-only): the Feed at 1440 / 1280 / 1024 and Saved at 1440 / 1024 (light, and Saved
in dark); the tool's tip; a click → the confirmation (Feed: the "not saved for a model" dialog; Saved: "1 video will be
added to Valentine's Content Tracker.") → Cancel. Not walked: Send, the phone bars.
