# SA1 · The References sheet lines her figures up (2026-12-13)

**Why.** A filled slot drew its picture `object-fit: contain` at the bottom of the tile's lower 92 %. A picture wider than
the tile's shape came out shorter: on Aria's page 08 and 11 (cut at the thighs, wider pictures) stood lower than 10 and 09,
and 15–17 (wider face crops) smaller than 14. Elena's and Katzu's pictures all fit by height, so theirs lined up.

**What.** Display only — no stored file is cropped, changed or uploaded again.
- `lib/subjectBox.ts` (pure): the person's box = the opaque pixels of the tile's picture (its no-background copy; no alpha =
  the whole picture). `lib/subjectBoxServer.ts` measures it with sharp on the 400 px variant; `GET /api/characters/subject-box?u=`
  answers it (session, own storage only, browser-cached for a year — a stored URL's file never changes).
- `components/characters/sheetFit.ts` (pure): a group of tiles (the full-body views 08–13; the face row 01–05 + 14–18) shares
  one height for the person — her top on one line, her bottom on the floor — the tallest that keeps EVERY person whole in her
  tile (≤ the 92 % the tile always gave). A picture that would pull the group under 75 % of that is fitted alone. Centred, moved
  only to stay whole. Bust-up 06 and half body 07 keep the plain fit.
- `useSubjectBoxes.ts` asks the route once per URL (fails → the picture's own shape); unknown yet → the plain fit.
- `References.tsx`: a filled tile's CrispImg sits in a `.fit` box placed by sheetFit (`FitBox`); `characters.css` `.ch-slot .fit`.
- `next.config.ts`: sharp traced into the new route. Dev-only `/dev/sheet?c=<id>` (404 in production; the middleware lets
  `/dev/` through only outside production) shows a real character's sheet, the boxes measured server-side and handed in.

**Checked.** Captures before/after at 1440: Aria's six full-body figures now share the head line and the floor (194 px each);
her ten faces share the crown line. Elena and Katzu unchanged (±1 px). tsc, lint, build, characters-ui, slots, slots-cards,
slots-lightbox, hardening goldens green. Not walked logged in (the route's session path), not at a true 390 viewport.
