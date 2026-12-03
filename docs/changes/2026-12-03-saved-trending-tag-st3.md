# 2026-12-03 · Saved: the Trending mark on who added the reel

Bartolic: "in saved in media add the trending icon to the name of the person who added the reel to trending hub in the
first place, similar to how there's a saved icon to the name that saved it".

- A Saved tile's top tag (the person who brought the trend into the Trending Hub, `savedAddedTagOf`) now leads with the
  Trending Hub's mark (`STRIP_MARKS.trending`, the same bars as the top tab), drawn like the bookmark tag of who saved it.
- The adder is already stored (`added_by` on the agency's item); a followed profile's pull still shows no tag, as before.
- The Trending Hub's own tiles are unchanged (the flag `by.trending` is set only by `savedAddedTagOf`).
- Tooltip: "Added to the Trending Hub by: <name>". `trending:ui-golden` (f) repinned for the new tag shape.
