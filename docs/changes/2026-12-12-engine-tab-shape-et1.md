# ET1 · The Engine menu keeps its shape on a switch of the Image | Video tab (2026-12-12)

**Ask (Bartolic, 12-12, with a screen recording):** "when switching from video to image or vice versa it just does this
small bug". Seen in stills of the recording: in the Video Studio's Engine menu (Voice in use), a click on the Image tab
widened the panel from the short menu (460 px, one column) to the full two-column menu (720 px) with an empty right
half and the Custom + Tools rows only, for about 0.7 s; then it snapped back to 460 px with the team favourites in place.

**Cause (`EnginePicker.tsx`, since OP3's ST-4 on-demand reads, not today's Voice / Carousel PRs):** the panel's shape
came from `favs.length` — the account's ★ ids found in the shown tab's list. The other tab's list was read only after the
tab was clicked, so until it landed `favs` was empty, the short menu turned off and the full menu (`.vp-pop` without
`.one`) drew, its side pane empty. The OP3 note said the other kind's list was read when the menu opens; the code read
only the shown tab's.

**Fix:**
- Once the menu is wanted (opened, or the pointer on the trigger), a menu with the tabs reads both kinds' lists and specs
  (cached per tab, one read each), as OP3 described. The switch finds them read.
- A read never changes the shape: while the shown tab's list is on its way, the menu stays the short one when the team
  has favourites at all (the ★ list not read yet counts as yes), showing Custom and "Loading the model list…"; the
  favourites and the Tools then land together. A failed read lands as an empty list, as before. "Show all models"
  follows the same rule.

No new UI, no CSS change. Checks: `tsc` 0, `eslint` 0 on the file. No logged-in walk: the walk account's password is
stale (one login try, refused).
