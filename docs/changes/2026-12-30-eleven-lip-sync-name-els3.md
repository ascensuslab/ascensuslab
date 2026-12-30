# ELS3 — « ElevenLabs Lip Sync V1 », the model's full name (2026-12-30)

Adam: the ElevenLabs lip-sync says its whole name, version included, so nobody mixes it up with another one.

- Dubbing + Lip-sync › Lip-sync: « Eleven Lipsync » → « ElevenLabs Lip Sync V1 » (`LIP_MODELS` in
  `src/lib/voiceEngine/model.ts`), and with it the price tips, « Lip-sync again », « Resume lip-sync », the Lightbox's row,
  the errors and the costs page.
- It is `eleven_lipsync_v1`, the only version ElevenLabs has (checked 2026-12-30). A later one is a new row with its own
  number.
- `lipNameOf` no longer repeats who runs a model when its name says it (« LatentSync · WaveSpeed » is unchanged).
- Tries made before keep the name written on them; the id, the price and the default (LatentSync) do not change.

No migration, nothing generated.
