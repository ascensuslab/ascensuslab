# RD4 — readable model lists (2026-12-07, Adam)

Adam: an outfit held by several models showed « Valentine, Isa, … » cut by an ellipsis; on hover it must show every model,
and every place that lists models must stay readable as the roster grows (today 6, tomorrow 30+). One piece for all of
them: `src/components/library/ModelList.tsx` (UI) + `modelListModel.ts` (pure rules, golden-checked).

- **The stack** (`ModelStack`) — up to 3 overlapping photos then a « +N » bubble; beside them the names that fit the room
  (measured in their own font, again on resize) then « +N » — never an ellipsis cut mid-list. Hover (after the tips'
  300 ms), keyboard focus or a tap shows the FULL list on the popup glass: photo before name, by name, scrolls past ~10
  rows, the pointer may go into it. Esc, a press elsewhere, an outside scroll or a resize closes it. The stack carries
  `data-tip-off` so the card's own text tip does not show over it (`HoverTips`). Used on All outfits' card footers.
- **The detail's Location** (`LibraryDetail`) — each path starts with her photo, the models by name; past 4 paths, the
  first 4 and « Show all N » / « Show fewer » (`locationRows`).
- **Toasts** — the assign toasts name at most 2 models then « +N models » (`namesShort`; « Isa, Elena +1 model »).
- **Menus** — Assign to ▾, the « +N ▾ » filter menu, Move to / Add to (`ChoiceMenu`), the detail's « pick the model »,
  Clean's Save to (`CleanPanel`) and the Studio's Save to Library (`SaveToLibrary.tsx`): rows in a bounded, scrolling
  `.ml-rows` (a menu's foot stays pinned); « Search models » on top past 8 models (case and accents aside, every word;
  Esc clears it first, then closes the menu — `escClearsField`, `AnchoredPop` honours `data-esc-clear`); the selected
  models first, the order taken when the menu opens (a click never makes rows jump).
- **Filter chips** (All outfits) — ONE line: the chips that fit, then « +N ▾ » (a check-box menu of the rest); a
  selected chip is always visible (`chipsOverflow`, measured in a hidden copy of the row).
- **The tree** (Library rail) — All outfits and « Characters » stay above the scrolling list, Pictures below it; past 8
  models « Search models » under « Characters ». 30 models scroll inside the rail, nothing pushed off-screen.
- Behaviour unchanged: assign / unlink / move / drag-drop / selection — presentation only. `ModelPhoto` moved to
  `ModelList.tsx` (re-exported from `AllOutfits.tsx`).

Goldens: new `npm run model-list:golden` (57/57: sort, selectedFirst, filter incl. accents/case, the search threshold,
namesThatFit, namesShort, stackOf, locationRows, chipsOverflow incl. selected chips, 0/1/30 models, wiring). Repin:
`raw-done-golden` M (« Assigned 3 outfits to Isa, Elena +1 model · 1 already there »). raw-done 153/153, clean-batch
40/40, wan 7/7.

How to check: Library › All outfits with an outfit at 4+ models → the footer shows 3 photos +N; hover / Tab onto it →
the full list. Open it → Location lists 4 paths + « Show all N ». Open Assign to ▾ with 9+ models → « Search models »,
« éva » finds Éva, Esc clears then closes. Narrow the window → the filter chips stay on one line with « +N ▾ ».
