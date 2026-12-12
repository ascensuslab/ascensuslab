# 2026-12-13 · VID4 · Characters › References: the 360° videos in the turntable's place; sharp templates (Adam's agent)

**The ask** (Adam): (1) the full-body 360° video replaces the turntable on the left of the references, with room for the
other (face) 360° video beside it, not in a row below; then — "remove the old 3D/image turntable from the UI entirely, for
every character": with videos the two panels, without videos no left panel at all. (2) The Templates tiles (Bodies / Face /
Faces) look soft until clicked: show them at full quality where they are.

**1 · The panels.** `TurnVideos.tsx` draws her videos (`slotsModel.herVideos` — `characters.turn.videos`, read whatever else
`turn` holds) as `.ch-vpanels` inside `.ch-sheetwrap`, before the sheet: full body first (`videoPanels`: its label says full
body / body, else its file name says body), the others after. Each panel is the old stage's size (300 × ≥ 472, as high as the
sheet, on --m-tile with the hairline), the video contained, its label under it; `muted loop playsInline preload="metadata"`,
no controls, the poster until it plays; an IntersectionObserver plays it while on screen and pauses it off screen. A click
opens `.ch-vbig` on document.body (Portal): the same sources (the H.264 copy first, VID2) with the browser's controls, autoplay,
still muted — a volume change is turned back to muted, so sound stays impossible; Escape, the backdrop or × close it.
Widths: the sheet is ≈ 1035 wide as drawn, so from 1560 px the panels narrow 300 → 220 to keep it beside them; under 1560 the
sheet goes under the panels (its wrapper wraps), panels at 300. Phone: the panels side by side (one alone: full width) × 380
over the sheet. The separate "360° videos" row under the sheet (VID1) is gone.

**Removed:** `TurnStage.tsx` (the cut-out frames turntable, its ring / dot / Play, the "made from 01 08 09 10 11" chips),
its CSS (`.ch-stage*`, the phone rule, the pan-y rule), its model (`turnOf`, `Turn`, `TURN_FRAMES`, `TURN_PLAY_MS`,
`TURN_REST_FRAME`, `TURN_DRAG_WIDTHS`, `turnNeeds`, `framePx`, `frameAt`, `stepFrame`, `floorDot`, the turn words), the
`turnFrame` prop, VID1's `.ch-vid` row CSS. The card's chip "Turn" ("She has a turn") is now "360°" ("She has 360° videos"),
shown only with videos. **Not touched:** the stored data — `characters.turn` keeps its base / frames / size, the server still
reads and writes them (`charactersServer.readTurn`), the cut-out frame files stay in storage; `TURN_SLOTS` in characterSlots.

**2 · Sharp templates.** The cause: each card showed `thumbUrl(url, 400)` — a 400 px variant on a card ≈ 450 CSS px wide at
1440 (≈ 900 device px at 2×, more on wider screens). Now `src` = `displayUrl` (1200 px WebP 85, the format that encodes fast)
and `srcSet` = 400w · 1200w · the original at its width (read from the kit's file name, `templateSizeOf`) when above 1200,
`sizes` = the card's CSS width (`thumb.sharpSrcSet`, `sharpFallback` drops the set and shows the original if a variant fails).
Only three pictures, so the original where a screen needs more than 1200 is fine. The lightbox still opens the original.
The Pictures view's slots and extras were checked and left: their largest tile is 187 × 250 (bust), whose picture is at most
≈ 374 device px wide at 2× — the 400 px variant covers it (extras 99 wide, the phone's grid smaller).

**Gates.** tsc 0 · lint 0 errors · build clean · characters:ui-golden 182/183 (the 1 = "(l) CH1", failing on main before) ·
slots:templates-golden 35/35 · slots:cards-golden 28/28 · characters:reads-golden · wan:golden 7/7 · slots / lightbox goldens.
Repins named "VID4 REPIN" where they stand. **Migration?** None.
