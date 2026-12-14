# EN1 · Enhance prompt takes a note (2026-12-14)

**Ask (Bartolic, 12-14 10:10Z / 10:12Z).** "i think enhance should have like a button where you type in the note and the
note can even go without any prompt there or it could already have a prompt and we want it to enhance it and then it
would take the note and current dragt prompt, this way the prompt box stays true to it, but the enhance note is hidden
unless clicked on right". Checked: the instruction before (lib/studio/enhance.ts) only said to improve the typed prompt.

**Changed.**
- **Note** beside Enhance (plain models only, the row under the prompt) opens a text box under the row: the Notes box's
  text area (`rv-ta hv-ta`), up to 2,000 characters, Esc folds it, ⌘↵ enhances. Folded with a note in it, the button
  shows a dot and the note on hover.
- Enhance sends the draft (the box, as before) and the note as two separate parts of the message: "The owner's draft
  prompt" and "The owner's note to you (do what it asks; it wins over the draft)". It goes with a note alone (no
  draft, no reference).
- The instruction (system message) now says: the draft is the prompt, the note is what to do and never prompt text;
  note + no draft = write it from the note and the references; draft + note = change the draft as the note asks, the
  note wins where they differ; draft alone = improve it as before; neither = from the references. The rest is as before.
- An Enhance that used a note clears it (it was carried out); Undo / ⌘Z brings back the draft and the note.
- The note is not kept across a reload.

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · enhance:golden 18/18 (3 new) · studio:play-golden 140/140 ·
build. No paid call, no walk, no screenshot.
