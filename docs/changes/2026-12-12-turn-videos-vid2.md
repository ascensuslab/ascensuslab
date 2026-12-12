# 2026-12-12 · VID2 · Characters › References: her 360° videos play in every browser (Adam's agent)

**The ask** (a compatibility fix to VID1, which Adam put live): the 360° originals are 10-bit HEVC with the moov at the
end. Chrome and Safari on a Mac play them; Firefox and many Windows browsers cannot decode 10-bit HEVC, and the team works
on Windows PCs.

**The decision.** The originals stay as stored, same bytes, same URLs. Each gets a derived H.264 copy beside it:
`characters/<team>/<character>/turn-videos/<name>-<sha8>-h264.mp4`, where `<sha8>` is the original's hash. The copy is
libx264 High@4.1, yuv420p 8-bit, CRF 18, preset slow, same 1248×1664 and 24 fps (241 frames), no audio, bt709 tags,
`+faststart` (moov first). SSIM against the original is 0.99. A new optional key in the jsonb `characters.turn.videos[i]`
holds it: `h264` (no DDL). The server (`readTurnVideos`) keeps it only when it is on our storage, and the page
(`turnVideosOf`) only when it is not blank. The player (`TurnVideos.tsx`) lists the H.264 copy as the first `<source>`
and the original second. A browser takes the first source it says it can play and does not fall back if decoding fails
afterwards: Windows can claim HEVC support and still fail on 10-bit, and at CRF 18 the copy looks the same. A video with
no copy has the original as its only source, as before.

**The data.** A one-off script snapshotted each character before writing (`characters/<team>/<character>/versions/<UTC>.json`).
It then uploaded the copies, checked each with HEAD, and added only `turn.videos[i].h264` on Katzu (2), Isa (2), Valentine (1)
and Elena (1). A read-back confirmed the turn minus `h264` equals the snapshot.

**The files.** `src/lib/characters.ts` (CharacterTurnVideo.h264), `src/lib/charactersServer.ts` (readTurnVideos),
`src/components/characters/slotsModel.ts` (TurnVideo.h264, turnVideosOf), `src/components/characters/TurnVideos.tsx`
(the `<source>` list), `scripts/characters-ui-golden.mts` (the VID1 check's markup is now `<source>`; a new check "(o) VID2").

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · characters:reads-golden 13/13 · characters:ui-golden 185/186: VID1 and VID2 pass; "(l) CH1" also fails on origin/main without this change · build clean. **Migration?** None.
