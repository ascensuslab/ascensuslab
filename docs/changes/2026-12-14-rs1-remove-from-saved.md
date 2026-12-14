# RS1 · Remove from Saved, in words (2026-12-14)

**Ask (Adam, 12-14):** on Saved, the selection bar's last tool was a trash icon. It only takes the save away (the
generation stays in All generations), but the team read it as « delete for good » and did not know the option existed.

**The button.** `ToolsSaved`'s Remove is now in words: « Remove from Saved » under All saved, « Remove from folder » in a
folder (the lightbox's own words), in the style of « Send to Content Tracker ». Same place (last), same action, off state
and `data-set-remove`. The count leaves its name: the pill beside it already says it.

**The icon.** A bookmark with a minus (`RULE_ICONS.unsave`, the repo's bookmark plus a bar; none existed). The trash path is
gone from that icon set; `SetMoveButtons` takes the new one too. The lightbox's Remove rows never had an icon: unchanged.
The real Trash (Move to Trash, Saved › Trash, a folder's Delete, the Library's Delete) keeps the trash.

**The hover.** `lib/toolHints.ts` `removeSayOf(all, trends, generations)`: « Takes it out of Saved. It stays in All
generations. »; reels and carousels « stay in the Trending Hub »; both kinds selected, both places.

**Room.** Under 1320 px the words go and the icon and the hover stay (a media query, as the Feed's Content Tracker tool):
with them, a folder's path in the header had less room than it has at 1180. Phone: the icons on one line, then Remove in
words beside the black button (the bar is 136 high, the grid ends above it). Under 375 px these two drop their icons.

**Files.** `components/trending/TrendingSelect.tsx`, `trending.css`, `panel/panelModel.ts` (the two counted labels are gone),
`components/saved/SavedPage.tsx`, `SetButtons.tsx`, `lib/toolHints.ts`.

Goldens: `saved:golden` (x) + 3; repinned: (x) SV4's bar, `trending:ui-golden` (r). No route, no table, no migration.
