# SC-1L · Seedance creative: one References list (pictures, videos, sounds), Neon works out what each is

**Asks (Bartolic, 2026-12-14 10:22–10:28Z):** "for seedance creative why we have props and all that? doesnt seedance
creative get neon" · "the difference we have props and outfit in motion control is cause we dont use neon, but in
seedance because we use neon we dont have to have all those special extra stuff cause neon is smart enough to know whats
up right and we just have a note for neon" · "and references can also be audio and video and so on right?" — told what
a video reference does to his fully-original rule and the bill (≈ $4.26 → ≈ $5.10 for a 15 s 720p video with a 15 s
reference, Atlas's estimate) — "yes please add also audio and video references to be possible with seedance".

## What changed
- **The bar** (`SeedanceCreativeBar`): the "Products, props, scene" group and every name box are gone. Her References
  list takes any picture, any video (a Trending reel over 30 s lands as its first 30 s) and the Studio's sounds (dropped
  audio files, "Add her voice"), each with its tag (img / vid / aud). The Clip group above stays Neon's alone. The note
  ("Anything Neon should know") stays: it is where "use this exact product" or "put her in this room" goes.
- **Where a file lands**: on her tile = replaces that picture; on the list (or + after clicking its add place) = one
  more reference (a picture from her photos = more of her, internally `character_extra`; anything else = `reference`);
  a video let go anywhere else is still the clip.
- **His package** (`lib/seedance/creativeEngine`, a reviewed prompt change): a new asset role `reference` with a `kind`
  (image / video / audio). Each gets a binding rule telling Neon to work out what it is, guided by the note; videos are
  `@Video1…` (after the source video, which never goes in the app), sounds `@Audio1…` (after a voice slot). Neon's system
  prompt gets an "ADDED REFERENCE BINDINGS" line and the tags to cite — only when there is a reference: with none, its
  text is byte-identical to before. Neon gets the reference videos and sounds as attachments too.
- **The checker**: a reference must be cited somewhere (a video: an error → the one repair; a sound: a warning). The old
  "a product must appear inside the timeline" warning applies only to product / prop roles, which the bar no longer sends.
- **Seedance**: the run's one call carries `reference_videos` / `reference_audios` from the manifest. The bar blocks
  Generate before anything is paid when Seedance would refuse: > 10 videos or sounds, one under 2 s or over 30 s, over
  30 s in all per kind, a sound that is not WAV / MP3 (no conversion), or a length still being read. The worker refuses a
  non-WAV/MP3 sound too.
- **Price**: the quote sent to Atlas carries the reference files (Atlas reads a video's real length: with a reference
  video every token, output + reference, bills at the lower video-token rate). Neon's estimate adds the seconds it watches
  and hears.
- **Older drafts / runs**: a draft's product / prop / scene items read back as plain references (their names dropped);
  a request made before is still read as it was.

## Not verified
No paid run (Neon or Seedance) — the first real press is the test. Not walked logged-in (no screenshot asked).
Before / after of Neon's text: `/mnt/project-files/seedance-one-list-1214/`.

Golden: `npm run seedance-creative:golden` 39/39 (R1–R7 new).
