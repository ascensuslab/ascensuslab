# BK1 · Back returns to the same place, and a picked photo survives a change of engine (2026-12-31)

**The report (Adam).** 1) All generations filtered by model, a photo opened, "Open in Playground" or "Open in Carousel",
then Back: the page comes back without the filters, he has to set them again and find the photo again. 2) "Open in
Carousel" on a photo, then another engine (GPT Image 2.6 Sunburst): the photo is gone.

**The causes.** The filters and the open photo lived only in the page's memory, which is lost on leaving. And the
Carousel keeps its photo in its own settings, while the other engines read the pictures bar: nothing carried it over.

**The change.**
- **Filters in the address** (`src/lib/ui/useUrlQuery.ts`, `src/components/feed/feedUrl.ts`): All generations and History.
  A filtered page can also be sent as a link.
- **The open photo comes back** (`src/lib/viewerPlace.ts`, `src/lib/ui/useViewerBack.ts`): the viewer reopens on the same one,
  with the list scrolled where it was. All generations, By original, History, a run, Trending, Saved, a character's page.
  Only on Back (`cameBack()`): the same page opened from the menu starts fresh.
- **Smaller choices** (`src/lib/ui/useBackState.ts`): the Playground's filters and its runs' Pictures / Videos.
- A run's back arrow returns to History with its filters.
- **Change of engine** (`src/lib/studio/switchEngine.ts`): the Carousel's photo goes to the new engine's pictures bar, and back.
- **"Open in Playground" that led nowhere**: on a photo made outside the app it is now **"Open in Studio"**, with that photo
  in the bar and her character picked (`feedItems.ts` `studioOf`).
- Found on the way: in By original the viewer opened under the top bar, its Close and Download hidden. Fixed.

**Not covered.** The Studio's own viewer, Compare, the Library's details; the Playground keeps its filters, not its scroll.

**The gates.** tsc · eslint · NEW `npm run back-place:golden` and `npm run switch-engine:golden` · the `feed*`, `history*`,
`saved*`, `trending*`, `characters*`, `originals*`, `slots*` goldens (five repinned on the new code) · walked signed in: each
page above, wide in light and dark, All generations at 390 px, 0 console errors, nothing generated.

**Migration?** None.
