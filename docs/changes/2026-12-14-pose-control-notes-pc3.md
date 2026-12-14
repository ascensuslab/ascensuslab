# PC3 · Pose control: a Note for each picture in bulk — 2026-12-14

**Asked (Bartolic, 12-14 12:57Z, project chat, dictated):** "When there is bulk in Pose control … have an image on the left
side of the note. We have multiple text boxes for notes, and you can scroll down. If there are 10 different images … you
will see 10 different text boxes. On the left is the thumbnail of the image that you want to input the specific note for,
so this way each note goes for a specific image, even in the bulk."

## What changed

- **One picture (or none): the one Note box, as before.**
- **Several pictures: one Note box per picture**, in the order of the bar, each with its picture's thumbnail on the left
  (`SwapBar.tsx SwapNotes`, CSS `swap.css .pc-notes-*`). The list scrolls past three rows.
- **Each run is told only its own picture's note** (`swapPressBodies` → `swapNoteFor`), and the run stamps it, so Use
  again puts it back.
- **How the notes are kept:** the draft keeps `notes` (JSON: picture url → note) beside `note`.
  - A picture without its own note follows `note`, so when you add a picture to one that has a note, the first picture
    keeps the note typed so far. A row emptied means no note for that picture.
  - With one picture left, the box edits `note` again and that picture follows it.
  - Notes are kept only for the pictures still in the bar (`swapNoteSet`).
- Pure helpers in `lib/studio/characterSwap.ts`: `swapNoteFor`, `swapNoteSet`, `readNotes`.

Gates: tsc 0 · lint 0 errors · character-swap 364/364 (8 new PC3 tests) · character-swap-video 225/225 · describe 82/82 ·
studio:play 143/143 · studio:source 73/73 · studio:keep 48/48 · live-steps 24/24 · wan 7/7 · build. No paid run.
