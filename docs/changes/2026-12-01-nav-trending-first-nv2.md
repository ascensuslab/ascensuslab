# NV2 · Trending Hub first, the Feed is "All generations", Trash without media, paused runs off the Feed (2026-12-01)

Bartolic, testing the live app: "put trending hub first … feed on the last page … don't call it feed … all generations";
the Feed showed many Aria reels "Waiting for your review" that opened in History as "Running" with nothing running;
"Trash doesn't have to be displayed … show the picture ID … a toggle, show media".

## What changed
- **Strip** (`shell/dest.ts`): Trending Hub · Create · Media · Playground · All generations. The Feed's label is
  "All generations"; its URL stays `/feed`. `HOME_HREF = "/trending"`: `/`, every sign-in landing, the logo, the account
  switch and Costs' / Settings' Back on the phone go there. Media's order was already Characters · Saved · Library ·
  History · Trash.
- **Paused runs** — what the cards were: the 65 children of the three "Reel · depth swap" batches launched 11-30
  (e81d07c0, e71d5fac, 065fe45e; `--stop-after cutout`), each paused at its cut-out waiting for a continue to Wan. Not
  the Studio rollback, not broken: paused by design. The Feed's queued cards now show only queued / running runs
  (`queuedRuns.shownQueued`); the paused card, its "Waiting for your review · Open" line and the Studio-Prepare flag
  are gone. History's run view says "Paused" for a paused item (was "Running"); History's list says "Paused" (was
  "Paused · waiting for the agent"). No data touched.
- **Trash** (`trash/TrashPage.tsx`): by default each deleted thing is a row (box · name · reference = the id's first 8
  · the day), with the same click / hold / paint gestures; "Show media" in the title row brings the picture tiles back,
  remembered per device (`localStorage` `trash:show-media`).

## Goldens
shell 147/147, login-ui 90/90, feed-ui, history-ui 98/98, runs-ui 131/131, wan 7/7. hardening 129/130 (J fails the same
without this change: it needs a database).

## NV3 (same day, Bartolic: "move carousels into their own specific tab, put all generations under media … create, you can just put studio … It just has image and video")
- Strip: **Trending Hub · Studio · Carousels · Media · Playground**. Create is renamed Studio; its menu lists Image and
  Video only (each row goes to its Studio; Edit sits beside Image, Blueprints and Tutorials beside Video, on hover / in
  the phone sheet, so they stay reachable). Carousel is a top tab, "Carousels" (`/studio/carousel`, lucide
  `gallery-horizontal`). All generations (`/feed`) is in Media after History: Characters · Saved · Library · History ·
  All generations · Trash. Group keys: `trending` · `studio` · `carousel` · `media` · `playground`; the Feed's mark is
  gone.
- Goldens: shell 147/147, models-page 294/308 (the 14 others fail the same on main).
