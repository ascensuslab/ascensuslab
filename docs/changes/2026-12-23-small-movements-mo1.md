# MO1 — small movements: picking, tabs, menus, windows, buttons (2026-12-23)

Adam: some of the CRM's and the Content Tracker's animations should be in the Lab, "when we select content, when we
change menu". Four, everywhere, from one place; no component was changed for them.

1. **Picking.** A picked picture draws in to 95 %, its tick bounces, the selection's bar appears: from the bottom on the
   phone, a small rise on the computer, where it sits in the top row. Trending, Saved, Library, All generations, the
   Studio's tries.
2. **Tabs.** The chosen background slides to the new tab (`SEGS`), the top menu's line too, once its page is there. A
   multiple-choice row never slides.
3. **Menus and windows.** A menu comes out of the button that opened it, a window fades and grows a little; both leave
   softly. Hover tips stay immediate.
4. **Feedback.** A button gives under the click, a message slides in from the bottom.
   A button's edges never move more than 1 px (`pressScale`): with 4 % at every width, a wide button drew back from under
   the cursor and the browser dropped the clicks made near its edges (fixed 2026-12-23, Bartolic's word on Adam's message).

"Everything needs to be instant" stands: the state changes at once and the movement only accompanies it, nothing lasts
over 300 ms, nothing waits for it, nothing moves when a page opens. Nothing at all under "reduce motion".

**Files.** `src/app/motion.css` (what enters; imported last) · `src/components/ui/MotionLayer.tsx` (what leaves, the pill,
the press, the first tick; mounted once in `AppShell`) · `src/lib/ui/motion.ts` (numbers and decisions).
**Leaving.** React removes a menu at once; the layer puts the removed node back as an inert copy for 140–200 ms
(`data-mo-ghost`: no pointer, no role, no id). The next press or key drops it first, so an Esc handler that looks for an
open window (`.rs-modal-ov`, `.hl-pop`) never finds one that is closed.
**New pieces.** A new tab row: add its class to `SEGS`. A new menu on `.hl-pop` or window on `.rs-modal-ov`: nothing to do.

Gates: `tsc` 0 · eslint 0 on the touched files · `motion:golden` 31/31 · signed-in walk on Trending, Saved, Library, All
generations, the Studio and the phone layout. No migration, nothing generated.
