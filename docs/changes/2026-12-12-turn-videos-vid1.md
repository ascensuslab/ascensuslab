# 2026-12-12 · VID1 · Characters › References: her 360° videos (Adam's agent)

**The ask** (Adam: « Oui, mets en ligne »): show the 360° turnaround videos made for the character sheets on her page.

**The decision.** A new optional key in the jsonb `characters.turn`: `videos: [{ url, poster?, label }]` — no DDL. The
server (`readTurn`, `readTurnVideos`) keeps a video only when its URL is on our storage and it has a label (a poster only
when on our storage too, at most 8); the page (`turnOf`, `turnVideosOf`) adds `videos` only when there is one, so a turn
without videos reads exactly as before. References draws them as a group "360° videos" under her turn and the sheet,
before Extras (`TurnVideos.tsx`): each a 240-wide 3:4 card on `--m-tile` with the hairline, `<video muted loop playsInline
controls preload="metadata">` with its first-frame poster, its label under it; two per row on the phone. No video = no
group: the page is as it was.

**The files.** `src/lib/characters.ts` (CharacterTurnVideo), `src/lib/charactersServer.ts` (readTurn + readTurnVideos),
`src/components/characters/slotsModel.ts` (Turn.videos, turnVideosOf, SLOT_COPY.videos / videoAria),
`src/components/characters/TurnVideos.tsx` (new), `References.tsx` (one line), `characters.css` (VID1 block at the end),
`scripts/characters-ui-golden.mts` (one check, "(o) VID1").

**The videos** are the stored originals as made (HEVC mp4, never re-encoded), uploaded by a one-off script under
`characters/<team>/<character>/turn-videos/<name>-<sha8>.mp4` (+ a JPEG first-frame poster); before each character's
`turn` is written, her row is snapshotted to `characters/<team>/<character>/versions/<UTC>.json` (import-final-1212's format).

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · characters:reads-golden 13/13 · characters:ui-golden: the new check
passes; the 7 checks failing before this change fail the same (and the golden needs a .css stub under tsx — both
pre-existing on main) · build clean. **Migration?** None.
