# KS1 · Scroll places kept: back where you left it (2026-12-17)

**Ask.** Bartolic: in the Studio's Sessions view, scrolling down a long session, picking a picture to look at it and
going back made the session "restart and jump back up". "Just make sure the scroll position is saved wherever it was, so
we don't have to scroll again if we go back. That should apply to a lot of things."

**Why it jumped.** The Sessions view and the strip under the Output are ONE box (`.bp-strip`): a tap on a try turns it
back into the sideways strip, which draws it at 0, and opening Sessions again showed it from the top. Every app page
scrolls inside its own box (`.fd-scroll`, `.tr-scroll`, `.hh-page`, `.ch-scroll` …, never the document), and the
browser's Back only puts back the document's scroll, so a page came back at the top too.

**What it is.** One hook, `lib/ui/useScrollPlace.ts` (`useScrollPlace(key, when)` → the scroller's ref), over one store,
`lib/scrollPlace.ts` (memory + sessionStorage `rs.scrollPlace:v1`, the newest 60 places, none older than 12 h).
- **Kept:** each scroll of the box under the page's key (not the box's own putting back; a null key or a hidden box
  keeps nothing — the sideways strip's 0 is not a place).
- **Put back** as the content arrives (`lib/ui/useScrollBack.ts`, moved from the Studio's `keep/`: again on every
  growth — now also a tile added, MutationObserver — until reached, the person scrolls, or 15 s).
  - `"always"` — the Studio's Sessions view, per session and template filter (`studio-sess:<kind>:<session>:<filter>`,
    desktop only): every time it opens, after another page, after a reload. A session with no place starts at the top.
  - `"back"` (pages) — a key seen again while the page is open (Trending's views, a Saved / Library folder gone back
    to, All generations' order), or a return to the page: the browser's Back / Forward (the shell's `noteReturns`:
    popstate in the capture phase + the Navigation API's traverse, for 10 s) or an in-app Back that says so
    (`markReturn`: History's run page Back and crumb, her page's Characters crumb). A fresh visit (a top-bar link)
    starts at the top.
- **Where:** Studio Sessions, All generations (`feed:<order>`), Saved (`saved:<folder|trash>:<sort>`; not inside the
  Studio, whose source pane keeps its own — CSW7), Trending Hub (`trending:<query>`; replaces All content's own
  scroll ref), History (`history:<desk|phone>:<layout>`), Characters, her page (`character:<id>`), Library
  (`library:<desk|phone>:<folder>:<kind>:<q>`).

**Checked.** tsc 0, lint 0 errors, `npm run build` clean, `wan:golden` 7/7, `npm run scroll-place:golden` 46/46 (the
store, the returns, the hook by behaviour under React 19, the wiring); every other golden as on main (25 fail there
too, same lines). Real Chrome on a dev-only page with the Studio's own CSS (`.st-sessfull` grid ↔ the strip): scroll to
6000 → tap a try → Sessions again 6000; another session → top, back → its place; a page scroller 4000 → a link away →
Back 4000; a fresh link → 0; a reload → Sessions 6000; 0 console errors. The logged-in walk of the live data was not
run (the walk login was refused).
