# ES1: hide the sessions while editing (2026-12-22)

Bartolic, 12-22, on the Studio's Edit: "what can we do about this its so small"; "maybe also a way to hide the sessions? just for
hte editor", "like a button show session"; "dont make a seperate UI just mke it able to hide sessions".

The strip of tries under the Output side took a third of the window's height, so the picture being edited was a thumbnail.

- **While the editor is up the strip is away**, and the picture or video has its height. The stage's header has **Show sessions**
  (then **Hide sessions**). Hidden to start on each page load; what he picks holds until then.
- **Only in the editor**: another engine, a picked try, a saved edit or the Sessions button (the session in full) show the strip as
  before. On the phone nothing changes: the strip sits under the picture there and takes none of its room.
- The edit is kept through it: only the strip is drawn or not (`edAlone` in `StudioPlay.tsx`); the editor's engines are not touched.
- A narrow Output side (under 620 px): Undo, Redo, Before and Download are icons, so the header fits with the new button.
- Dragging a slider no longer marks the panel's words as selected text.

Tried first and dropped on his word: the editor on its own full-window screen.

## Checked

The real Studio page run locally with six kept tries, no login: light 1340 × 690 (picture 114 × 204 with the strip, 267 × 476
without), light 1440 × 900 with a video (214 × 382, 403 × 718), dark 1024 × 700, dark 390 × 844. Show, hide, pick a try, back to the
editor, the session in full, another engine: the slider kept its value each time, no page errors.
Not checked: logged in on www (the walks' account is refused).
