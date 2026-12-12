# AU1 — sounds in the Studio's drop box; the Her voice row hidden for owners (2026-12-12)

**Ask (Bartolic, 12-12 15:21Z, the thread "Check Her voice on video models"):** the Video Studio's "Her voice" row
(RV1c, Adam's) "is not useful in video engines … for now just hide this" (a proper voice-first engine comes later).
Instead: "an easy way to add voice audio files, which are the voices from characters, to the drop pictures or media
files box … it should accept them for modes that accept audio … applicable to every video model that's listed there
that has audio as input."

## Her voice, hidden
- `AccountInfo.herVoice` (the (app) layout): the RV gate AND the login on `RV_PREVIEW_EMAILS` (`ownerGate.rvListed`).
  The agency's other owners keep passing the RV gate (Dubbing, Make her say, the Voice engine — PR 307) but the Video
  Studio's Her voice row and its lip-sync pass (`useHerVoice` / `useVoicePass`) are off for them. Adam's code is unchanged;
  StudioPlay only passes the narrower flag.

## Sounds (lib/studio/sounds.ts, components/studio/play/composer/useSounds.ts)
- **Which models:** any plain video model whose schema has an audio file input (`soundFieldOf`: a shown upload / uploads
  field that takes audio, never Kling's `voice_ids`). On the 12-12 catalog that is 56 video models: Seedance 2.0 / 2.5
  (Flash, Mini, US) reference-to-video `reference_audios` (3 to 10), HappyWan + Prime r2v / edit / extend
  `reference_audios` (10), Wan 2.5 / 2.6 / 2.7 and Van `audio` (1), Vidu Q4, Magi 2, Bach, Vega (lists), the avatars
  (OmniHuman, Kling avatar, HeyGen, InfiniteTalk, Fabric) and LTX audio-to-video (one, required). HappyHorse has none.
- **Adding one:** an audio file dropped anywhere on the bar (MP3, WAV, M4A…; a file the browser gives no type gets its
  extension's) is uploaded (presign now takes the audio family, unscoped, ≤ 50 MB; never filed in the Library) and
  lands as a sound. On a model without an audio input it is refused as before. "Her voice" under the grid: a menu of
  her agency voices (the Character page's voice tiles, by her agency names); a pick copies the voice's sample to
  `uploads/{account}/voices/{voice}-{hash}.{ext}` (POST /api/studio/voice-sample — re-read from the listing by id, copied
  once byte for byte, then reused; free).
- **In the box:** a tile after the pictures (a play button over its bars, its name; a click plays it, one at a time),
  its tag `aud1`, `aud2`… top left, its length bottom left, Remove, the use box. One past the model's room is added left
  out. The place reads "Drop files here, or add" on a model that takes sounds; the row under the grid reads
  "Sounds 1 of 10" with the "Add her voice" menu beside it. On a phone a full-width place puts its words over the count
  (both were cut before, with or without sounds).
- **Sent:** the ticked sounds go into the model's audio input (a list of URLs, or the one file). On a model without
  one they stay on the page greyed ("… takes no audio: not sent"). The prompt's `@aud1` is written `@Audio1` for a video
  model (Seedance's convention); "audio 1", "@Audio1", "aud 1" pasted or typed read back as `@aud1` ("sound" and "voice"
  stay prose). The try's stamp keeps its sounds (`params.studio.sounds`), so Use again / Open in Studio bring them
  back; the try's info lists them under "Sounds".
- **Not done (flag):** no format conversion (Seedance and Wan take WAV / MP3 only — an M4A is refused by the provider in
  its words); no drag of a sound tile to reorder; the engines (Character swap, Seedance creative…) take no sounds.

## Gates
tsc 0 · lint 0 errors · `npm run studio:sounds-golden` 37/37 (new) · 40 other goldens the same as main (repins:
hardening B presign allowlist now pictures + videos + sounds; activity words for the new route) · build.
