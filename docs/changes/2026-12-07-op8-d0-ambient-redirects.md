# OP8 · D0 — typing in the Studio, and the pages that loaded twice (2026-12-07, overnight, Bartolic's go)

**What the person feels:** a key in the Studio's prompt paints in 24–40 ms instead of 136–248 ms (local production
build, the same headless Chromium as the live walk); `/` (the front door), `/studio/images`, `/studio/videos`, `/runs`
and `/tutorials` load ONE page instead of two.

## 1 · The ambient was blurred again on every frame
Profiled before touching anything (CDP trace, 12 keys 150 ms apart, on the live site and on a local `next build` +
`next start`):
- Event Timing: processing 1–9 ms per key, input delay ≈ 0, but 136–304 ms to the next paint. A click: 152 ms too.
  A blank page with a textbox in the same browser: 16 ms. So the time was not React, the handlers or layout.
- Main thread per key: ≈ 18 ms script, style 0, layout 0.3, paint 0.5. The **VizCompositorThread** was busy 1,698 of
  1,952 ms (`Display::DrawAndSwap`): drawing the frame itself was slow.
- Bisecting with CSS injected into the live page: `backdrop-filter:none` → keys still 112–240 ms; `filter:none` →
  24–32 ms; `box-shadow:none` → no change. The only `filter` on the page is `.hl-amb`, the shell's ambient: a
  1,720 × 1,180 layer with `blur(80px) saturate(1.5) brightness(1.05)` behind every page. Any change on screen (a caret
  blink, a key) made the compositor blur it again.

**Fix (the look does not change):** `shell/Ambient.tsx` `AmbientLayer` draws the still ONCE into a small canvas with the
same filter (`ambientBake.ts`: blur ÷ 4 on a canvas 1/4 the size; the phone's 60 px → ÷ 3), stretched over the same
layer, which then has no filter (`.hl-amb[data-baked]{filter:none}`). Until the bake is done, or where a canvas cannot
filter (`ctx.filter` unsupported: older Safari), the layer is exactly what it was (background + CSS filter). It is baked
again on a theme switch (`data-theme`) and a resize. Phone Search draws the same layer.
Screenshots main vs branch at 1440 light, 1440 dark and 390: mean pixel difference 0.06–0.39 of 255, max 4.
**Machine note:** this headless browser has no GPU, so it exaggerates the cost. With a GPU the per-frame blur is cheaper,
but it is still a full-window 80 px blur per frame on every page (battery, older laptops); now there is none.
React's work per key (OP3) was already small; nothing else changed in the box (`press` and the flush handle untouched).

## 2 · Redirect-only pages paid for two page loads
Since OP2a's `src/app/(app)/loading.tsx`, a `redirect()` inside an (app) page runs after the shell has started
streaming, so Next cannot answer 307: it sends the shell (200, `<meta http-equiv="refresh">` + `NEXT_REDIRECT`) and the
browser loads the target as a second document. `curl` on the live site: `/`, `/studio/images`, `/studio/videos`, `/runs`,
`/edit`, `/tutorials`, `/blueprints` and `/studio/carousel` all answered 200 + refresh. The cold Studio walk saw both
documents, `/api/workflows/runs?status=…` twice and every prefetch twice (part of the walk's 114 → 135–148 requests).
**Fix:** `next.config.ts` redirects answer these before any render (Next passes the query on): `/` → `/trending` unless
`?reuse=`; `/studio/images|videos` → `/studio?kind=image|video` unless a `kind` is given; `/runs` → `/history`;
`/tutorials` → `/studio?kind=video`. The pages stay for what the rules do not take. Local cold `/studio/images`: one
document, `workflows/runs` read once, 104 requests. `/edit`, `/blueprints` and `/studio/carousel` still redirect from
their page (they carry logic; old links only).

## Proof
`npm run op8:golden` (new): the bake's scale, filter and cover rectangle, the fallback pins, the five rules (and `/` =
`HOME_HREF`). Every other golden identical to main (`clean-batch` H differs only when a `.env.local` is present: the same
on main). tsc 0, lint 0 errors, wan 7/7, build with no warnings block.
Not proven without a GPU machine: the number on his Mac (expected lower, before and after).
