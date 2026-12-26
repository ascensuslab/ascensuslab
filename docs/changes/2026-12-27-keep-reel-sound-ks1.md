# KS1 · Dubbing + Lip-sync: keep the reel's own sound (2026-12-27)

**Asked (Daniel, 12-27):** Elena 23 has the original reel's sound back; move her lips to it with LatentSync. Until now the
engine always made a new voice first (a dub, or her line), so a sound already right could not be used.

## What changed

- **Sound** (the bar, above Dub model): **Dubbed** (as before, the default) · **The reel's own**. With the reel's own, the dub
  settings go away and only the lip-sync is made and priced (LatentSync $0.01 a second, or Eleven Lipsync). A line typed
  in "What she says" still wins. Several reels at once work the same way.
- **The run**: the press sends `keepSound: true`. `/api/studio/voice` takes the sound out of the reel (ffmpeg, an MP3 at
  `generations/<user>/voice-engine/reel-sound/<hash of the reel's address>.mp3`) and starts VE8's outline, the one that already
  takes a finished voice. An audio address sent by the client is still never used. A reel with no sound: 422, nothing run.
- The Lightbox says « Sound: The reel's own ».

No worker file changed in behaviour, no migration. `next.config.ts` ships ffmpeg with `/api/studio/voice`.

**Not tested:** no paid run was made. LatentSync on a reel whose face leaves the picture for a moment (Elena 23) is unknown.
