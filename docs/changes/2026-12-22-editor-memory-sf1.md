# SF1: the editor's models under one memory limit, off the graphics chip (2026-12-22)

Bartolic's MacBook Air crashed while he used the try-out page of PR 541. We have no crash report, so the cause is not
proven. What the first version did, measured on an emulated half-precision WebGPU:

- all three models (SCHP, FASHN, LaMa) stayed open in one graphics-chip worker for as long as the page was open: 1.2 GB of
  the chip's memory before LaMa had even run, and 1.05 GB of the worker's own heap. On a Mac both are the same memory;
- the work for a picture that was left stayed in the queue: six pictures clicked through were six full rounds on the chip.

Now (`v2/modelWorker.ts`):

- **The models run on the processor.** The chip stays off (`CHIP_ON`, `NEXT_PUBLIC_EDIT_CHIP=1` for a test build) until it has
  been measured on a real 8 GB Mac. The page's own drawing (WebGL) and MediaPipe are as they were.
- **One limit** for the models open together, 850 MB (500 MB on a phone or a computer with 4 GB): a model that does not fit
  waits until another is closed. Each model's share is measured (`mb`).
- **Closed after use**: a model's worker is ended 1.5 s after its last run, which is the only way to get its heap back.
- **Leaving a picture** or closing the editor stops its models at once, also in the middle of a run.

The background (`v2/aiInpaint.ts`): the quick fill (MI-GAN) comes first; when a slider really uncovers background, LaMa fills
that place sharp, square by square, her head first (`uncovered`, `squaresFor` in `v2/fillTiles.ts`), while the editing goes
on. LaMa takes 1.1 GB while it runs, so it runs alone, and not on a phone or a 4 GB computer. Save and Download wait for it
("Finishing the background…").

Measured in Chromium in the cloud (4 cores, no graphics chip; memory of the page with its workers):

| | the first version, its models on the processor | now |
|---|---|---|
| highest | 2.3 GB | 1.2 GB opening a picture, 1.56 GB for the half minute LaMa runs |
| at rest, a picture edited | 2.1 to 2.3 GB, for good | 0.4 to 0.5 GB, no worker left |
| 12 pictures clicked through, 1.3 s apart | a full round each | 0.7 GB, back to 0.5 GB after the last |

One square of LaMa takes about 25 s there; a head edit needs one, head + waist + hips two. The seconds and the memory on a
real Mac are still to be measured.

Same pictures: head -60, waist -60, hips +40, the new version against the one Bartolic liked (LaMa on the whole hole).
On the park and the beach picture they differ by 0.02 and 0.14 of 255 on average, 0.01 % and 0.1 % of the pixels by more
than 12. The boat, the garden and the snow were only looked at: clean.

Golden: `edit-tool:golden` + 6 checks, 54/54.
