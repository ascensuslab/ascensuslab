# AM1 · The Studio says when a photo was already made for a model (2026-12-14)

**Ask (Adam, 12-14):** we sometimes make the same photo for the same model twice without knowing. Say it as soon as the
photo is in the bar and the character is picked. It informs: it never blocks Generate and opens no dialog.

**The line.** « Already made for Katzu with Krea 2 · 2 outputs, 1 saved · View », between the bar's pictures and its foot.
`StudioPlay` mounts it once, so every engine of the Image and Video Studio has it; tools have none. The hover says who and
when, engine by engine.

| In the bar | The line |
| --- | --- |
| made with this engine | Already made for Katzu with Krea 2 · 2 outputs, 1 saved |
| made only with another one | Already made for Katzu with Character swap · 1 output |
| running now, nothing made yet | Being made for Katzu with Krea 2 now |
| several photos | 3 of 5 photos already made for Katzu · 4 outputs, 2 saved |

« saved » counts outputs saved in HER folder tree only (« Fails » or another model's folder do not count), and is not
said at 0. **View** opens what was made in the Lightbox (OG1's `OriginalFamily`).

**Which pictures are sources** (`sourcesOf`): Trending content, uploads, her candid photos. For an engine with a place
(Krea 2, Character swap, Describe & generate, Carousel; Swap video, Motion control, Seedance creative, Voice) its place
picture or clip, whatever it comes from. Never her sheet, references, templates or a Library picture; never one that is
switched off.

**What is the same photo.**
- Trending: the original (`params.originals`, OG1). Character swap, Swap video and Carousel now keep `origin` on their
  stamp's picture, as the others did, so a reel's frame counts there too. Any frame of a reel is that reel.
- A picture already on our storage: its path (host and query ignored).
- The same file uploaded again: its content. The browser sends the picture's sha256 to `/api/upload/presign`, which puts
  its first 32 hex in the new key (`uploads/<account>/<ms>-<8 hex>-h<32 hex>.<ext>`). Each upload keeps its own new key.

**What counts.** Runs of the account (the whole team) for that character with at least one finished output that is not in
the Trash, or running now. A batch counts its children's outputs. Failed or paused with nothing made does not count.

**The reads.** `POST /api/studio/already-made { characterId, runs, files, find }`. The Trending runs' ids come from the
browser's own store. The files are looked for once per set of photos: the Studio's runs of the last 60 days
(`workflow_runs_studio_top_idx`), 60 a read at most. Then the outputs, the children and the folders together, then the
saves. Asked 400 ms after the bar rests; a change of engine asks nothing; a run that starts or ends asks again by ids.
Nothing found = one read. `Server-Timing`: gate, runs, outputs, saved, n. A failure shows no line.

**Not covered.** A file uploaded before today and uploaded again now (its key has no hash). Files used more than 60 days
ago (Trending has no limit). Videos and pictures over 30 MB uploaded twice (no hash). A photo re-encoded or cropped.

**Files.** New: `lib/studio/{alreadyMade,alreadyMadeServer}.ts`, `lib/uploadHash.ts`, `api/studio/already-made/route.ts`,
`components/studio/play/made/`. Changed: `StudioPlay.tsx`, `api/upload/presign/route.ts`, `lib/uploadClient.ts`,
`lib/studio/{characterSwap,carouselEngine}.ts`, `lib/characterSwap/video.ts`.

Golden: `npm run already-made:golden` (61). No table, no migration, no new index.
