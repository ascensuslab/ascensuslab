# 2026-11-27 · Who added it, on the tile (AB1)

Asked (a teammate's chat, forwarded by Bartolic): "a tag visible on here just next to "US" on the right, that show who
added this … same for clothes … we already have this when we click on the details but we need a faster visibility".

- **Trending Hub and Saved reel tiles**: right of the region code, a small dark tag with who added the trend
  (`trendingModel.addedTagOf`: a member's first name, a followed profile's `@handle`; the tooltip is the full "Added by"
  label). Not on a profile's library (one profile). The tag rides inside `.tr-rg`, so Select mode's shift still works.
- **Library tiles** (the page, her folders, the Studio's pick window): bottom-right on the picture, the same tag with
  `uploaded_by`'s name (`team.saverName`, team mode only, as the detail's "Added by" line).
- This lifts the 2026-11-04 "never on a tile" rule for these two places only; saves, references, the Feed and History
  still show who did it only once opened.

Gates: tsc 0 · lint (touched files) 0 · trending:ui 277/277 (+1 check) · library:ui 162/162 · wan 7/7 · build clean ·
team:golden 301/302 (the one failure, EM4, fails on main too). Look checked on a static render of the real components and
CSS at 1440 light/dark and 390 (no production login in the cloud container).

## AB2 · the day, and readable tags (same day)

Bartolic: "also the date it has been added visible here please", then "the tags have low visibility, they are gray on dark".
- The tag reads "Adam · 27 Nov" (Trending: `created_at`, the day it reached the feed; Library: `created_at`); a long name
  gives way, the date stays.
- The tag is white with dark text, like the Done mark, on both pages.
- Root cause of the gray: `.tr-root button{color:inherit}` beat `.tr-tile{color:#fff}`, so in light mode every overlay on a
  Trending tile (region, duration, the character chip) was the ink colour, dark on the dark shade. `.tr-root .tr-tile`
  puts them back to white.

Gates: tsc 0 · lint 0 (touched) · trending:ui 277/277 · library:ui 162/162 · wan 7/7 · build clean.

## AB3 · Saved: who saved it, and when (2026-11-28)

Bartolic: "we also need who added it to the save … a difference of who added it to the app and … who added it to save";
then the "Followed · 27 Oct" tag "doesn't really help us … should just be … the date this was added into saved".
- Saved tiles get a second white tag bottom-left, after the network glyph: a bookmark, the saver (`saved_items.saved_by`,
  team mode) and the save's day (`savedTagOf`). Saves made before saves were signed show no saver tag.
- Saved's top tag (`savedAddedTagOf`) shows only a PERSON who added the trend to the app, name only: no followed
  profile ("Followed" = Trend Hub pulled the reel from a followed profile), no date. Trending keeps "Adam · 27 Nov".
- The model tag (the character chip) is unchanged: Trend Hub's assigned model, else the followed profile's, matched to
  our character through her Agency names.

Gates: tsc 0 · lint 0 (touched) · trending:ui 278/278 (+1) · saved 203/203 · wan 7/7 · build clean.
