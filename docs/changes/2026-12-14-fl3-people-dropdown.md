# FL3 · Saved and Library: the people as a dropdown (2026-12-14)

**Ask (Adam, 12-14, after trying FL1 and FL2):** the people as a dropdown, not a long list; no "admin", no "Unknown"; in the Library
keep only Added by.

**The Library.** "Added by ▾" in place of the Filters button: the same dropdown as Saved's "All characters". Model and Added date are gone
in every view. **Saved.** The Filters popover stays; under "Saved by | Made by", one dropdown that unfolds in place, its list scrolling
past 272 px.

| Case | Answer |
| --- | --- |
| Someone named "admin" (any case, trimmed): the team account's own row, a seat, a removed person | a shared login: never listed |
| The team account belongs to a person with a real name | listed as everyone else |
| An item with no recorded person | only under Everyone |
| A removed person | Saved: listed once an item names them. The Library doesn't know their name: not listed, as on its tiles |
| An address with `unknown`, "admin" or an id nobody has | filters nothing |
| An address with several people | the first one in the list |
| A Library address with `model` or `when` | ignored, dropped at the next change |

**The keyboard.** Every `Drop` (Trending, Saved, the Library): ↓ ↑ open it, ↑ ↓ Home End step, Enter picks, Esc and Tab leave it with the
keyboard back on the button (`ui/AnchoredPop` `keys`).

Goldens: `library:ui-golden` (K), `saved:golden` (fl1). In a real browser, on fake data, no server: `scripts/library-filters-walk.mts`,
`scripts/saved-filters-walk.mts`.
