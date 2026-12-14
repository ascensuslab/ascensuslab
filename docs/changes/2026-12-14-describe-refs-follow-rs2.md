# RS2 · Describe & generate: References follow a character switch again (2026-12-14)

**Ask (Bartolic, 12-14 08:50Z).** "with describe and generate we should have the references correctly change when switching
the model rn they dont change". "Model" = the character (his word for the girls; RS1 on 12-03 used the same words).

**Cause.** RS1 (PR 190) swaps the References on a switch by FILE: a reference is followed only when its URL is one of the
previous character's pictures today. The field keeps `url + label`, no mark of whose place it is (the bar's pictures keep
`her: { id, ref }`, so they are not affected). On 12-12 Adam replaced Katzu, Elena, Aria and Valentine's pictures and
templates (new files), and on 12-13 the face fix replaced Aria's and Katzu's again. A References field filled before then
holds files that are no longer anyone's current pictures, so no switch ever recognises them: they stay as they are
forever, whatever character is picked. Checked on the real characters (read-only): Katzu's old `kit-2026-11-13` Bodies and
Faces sheets with Aria → Valentine, 0 followed on main, both followed after the change. Reproduced in a local Studio (real
characters, every write and paid call stubbed): Valentine's three references, her pictures replaced, switch to Aria → the
field still showed Valentine (main) / Aria's three (this change).

**Changed (lib/studio/herSwitch.ts `switchHerRefs`, keep/followHer.ts passes every character).** Each reference's place is
found first, then the bar's matching does the rest:
- one of the pictures of ANY character (the previous one or another): its place there (slot, sheet, extra, candid);
- else a file in a character's folder (`characters/<account>/<character>/…`, `folderHerOf`) that is no longer one of her
  pictures: the place of the same name among that character's pictures (the previous character's when she is not
  listed), else it is taken out (the toast names it, his RS1 rule "if … missing, then just don't use that");
- the new character's own pictures and anything that is no character's (Library, uploads, Trending, tries) stay.

Nothing else changes: no default references are added (DG2), the field stays one plain list, the bar's pictures and the
tools keep their own switch (`switchHerPictures`, unchanged).

**Not changed: the "Generate with" model.** Switching the generation model keeps the References as they are; only the cap
on the field changes ("Qwen Image 3.0 takes 3"), and Generate says why when there are more.

**Gates.** `studio:keep-golden` 45/45 (3 new RS2 checks), tsc 0, lint 0 errors, wan:golden 7/7, build.
