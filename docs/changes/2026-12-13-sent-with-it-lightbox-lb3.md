# 2026-12-13 · LB3 · Studio: a try's "Sent with it" thumbs open the Lightbox

**The ask** (Bartolic, with a screenshot of a plain try's side panel): "the little icons here on the right side of the try
cant be opened in lightbox". The "Sent with it" row (numbered thumbs 1–4) did nothing on click.

**Cause.** LB2 (12-11) made every try's sent thumbs open THE lightbox through `SentZoomProvider` / `useSentZoom`
(`play/shared.tsx`): the page provides its opener `openSent`, a try's component reads it and spreads `zoomProps` on each
thumb. The plain try's side panel (SL1b) is drawn by `StudioPlay` itself — the component that renders the provider — and it
called `useSentZoom()` there. A hook reads the context ABOVE its component, where there is none, so it returned `{}`: no
click, no `data-zoom` cursor, no keyboard. The swap / video swap / tool tries are children of the provider and worked.

**Fix.** `StudioPlay`'s `sentZoom` calls its own `openSent` through `zoomProps` (same label, same ← → over that try's sent
items, pictures and videos, the one page Lightbox). `useSentZoom`'s comment says it is for children only.
Pin: `studio-play-golden` LB3 (no `useSentZoom(` on the provider's page; `sentZoom` → `openSent`; the panel's thumbs spread
it). That golden is red on main before this change (a load crash in `frame/FramePick.tsx`), unchanged here.

**Looked at, not changed.** The Lightbox's own "Made from" rows open the original in a new browser tab (by design since
SB2). The History run page (desktop): a step's "Went in" pictures are plain tiles (`BlockView` files, no click), only
"Came out" opens the Lightbox.
