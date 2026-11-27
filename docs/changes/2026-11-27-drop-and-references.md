# 2026-11-27 · DD1–DD2 + UR1–UR3 · Drop pictures on any picture area; use or leave out each reference; tries bring their inputs back

**Why.** Bartolic, 2026-11-27: "everywhere where u can add pics to an area it should drag and drop" (before, a file went
in only through Add › Upload); "make the references used look bigger … i could have 10 references in pictures but only
use 2 of them"; "when i click on recent generations it should actually go back to that like it should show those
references in inputs that were used"; and recent uploads under Upload, "so if we wanna add a same image it will work".

**What.**
- **DD1 · Drop anywhere pictures go.** One handler, `components/ui/useMediaDrop.tsx` (+ the pure reader
  `lib/mediaDrop.ts`): a drop of files uploads them exactly as Add › Upload does (`uploadFile`, pictures filed in the
  Library's references), then hands the area all the pictures at once, in order. A picture dragged from the page
  (`PIC_DRAG_TYPE`, moved here from `lib/edit/edit.ts`) or a link to our own storage goes in as it is; a link to another
  website is refused. The area is outlined while a drag is over it, with "Drop to add" / "Uploading N…" in the middle
  (`.bp-dropzone`, `.bp-droptag` in blueprints.css). Wired into: Image / Video Studio's Pictures (Media), the Edit page's
  Picture to edit and More pictures (the canvas keeps its own drop, now reading through the same lib), a Blueprints
  step's Pictures, and both Add sheets (the Studio / Edit `PickSheet`, anywhere on the sheet; Blueprints' `AddSheet`, which
  now takes several files). Already had drops and are unchanged: the Playground's inputs, Characters › References, the
  Library, the Carousel.
- **UR1 · Bigger references, each one used or left out.** `.bp-pic` tiles fill a grid, about 137 px wide in the Studio panel (were 64 × 86), on every page
  that shows them. In the Studio each picture has the Blueprints-style tick: unticked = kept on the page, dimmed, struck
  through, **not sent**, not numbered and not an @ name (numbers and @Image/@Video count only the pictures sent, so the
  prompt stays exactly as typed and still points at what the model gets). `StudioPic.off`; `usedPictures`, `picUsed` in
  `lib/studio/play.ts`. A run's stamp holds only the pictures sent. Adding past what the model takes no longer refuses:
  the picture comes in left out ("Added, left out"); ticking one on when the model is full says which to leave out.
- **UR2 · A tap on one of Your tries puts its inputs back**: model, pictures in order, prompt as typed, settings (its
  stamp, as `?open=` does); the number of tries stays the page's.
- **UR3 · Recent uploads under Add › Upload**: the pictures filed in Library › references, newest first (60), a tap adds
  the stored file again — nothing is uploaded twice. Uploaded videos are not filed, so they are not listed.

- **DD2 · Drag the pictures into another order** (Bartolic: "make it so i can drag references around easily in the add
  pictures"): in the Studio, the Edit page's More pictures and a Blueprints step, a picture dragged onto another takes
  its place (`components/ui/useReorder.ts`; its own drag type, so the area's drop never adds it twice). The ‹ › buttons
  stay for touch screens only.
- **No captions under pictures, bigger pictures instead** (Bartolic: "remove all the bloated text like 'face sheet' …
  instead of that make the pictures look bigger"): the name under every picture tile is gone (Studio pictures and her
  quick tiles, the Add sheet's tiles and their dates / folders, Edit's More pictures, Blueprints step pictures and its
  Add sheet, the Templates page's references, the "Add" under +). The name stays in the tile's tooltip. Picture areas
  are a grid that fills the panel (3 across in the Studio panel, ~137 px wide); the Add sheet's tiles 150 px (were
  110), her quick tiles 92 px (were 62). Character names, reel handles, tabs and buttons keep their text.

**Checked.** tsc 0, lint 0 errors, build. No paid generation.
