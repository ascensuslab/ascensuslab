# 2026-11-13 · TP1 — three templates (Fable; one Opus agent)

**Ask.** Daniel, 2026-11-13, after seeing the new reference kit for all characters: "ok nice, now remove all other templates
and just add these 3". A character's Templates view (References › `Templates`) showed eight 16:9 sheets (UI7, 2026-11-11). It
shows three now. Brief: `opus5-changes/2026-11-13-three-templates/BRIEF.md`; log: `LOG.md` beside it.

**What.**
1. `SLOT_TEMPLATES` (`src/lib/characterSlots.ts`) is three, in this order, each with a default ratio (width / height):
   `bodies` · Bodies · 08 09 11 · 1.2 — her three bodies front · side · back, cut just above the knee;
   `face-front` · Face · 01 · 0.77 — her face from the front, on white;
   `faces` · Faces · 14 02 03 · 0.8 — 2 × 2: soft smile · three-quarter view / left profile · right profile (the three-quarter
   view is an extra, not a slot, so it is not in the numbers).
   New keys on purpose: the eight old keys stay in `characters.templates` until Fable removes them after the deploy, so the
   live code and this code each ignore the other's keys.
2. The pictures are not 16:9 any more. Their real size is in the stored file's name (`…/templates/kit-2026-11-13-<key>-<W>x<H>-
   <sha8>.png`, `scripts/references/import-kit.mts`): `slotsModel.templateRatioOf` reads W / H from a name (or URL) ending
   `-<W>x<H>-<8 hex>.<ext>`, else null. Each `TemplateView` carries `ar` = that ratio, else the template's default, and the
   lightbox item takes it (`ar`, and its words through `ratioWords`: "1.20:1", "3:4", "4:5" for the defaults). `TEMPLATE_AR`
   (16 / 9) is gone.
3. The grid is 3 across at 1440 and at 390 (three small cards in one row on the phone). The picture box is a white square with
   the hairline, the picture contained, portrait or landscape. Everything else of the card as it was: name + numbers under it,
   Download at 1440 only, the dashed "missing" chips, the hover / focus rings, the lightbox set (now up to three). The preview is
   still `thumbUrl(url, 400)` with `thumbFallback`; Download, Open original and the lightbox are the original file.

**Files.** `src/lib/characterSlots.ts` (SLOT_TEMPLATES + `ar`, its comment) · `src/components/characters/slotsModel.ts`
(`templateRatioOf`, `TemplateView.ar`, comments; one SLOT_COPY comment that named Everything) ·
`src/components/characters/TemplatesView.tsx` (the head comment, `TEMPLATE_AR` gone, the item's ratio) ·
`src/components/characters/characters.css` (`.ch-tgrid` 3 across in both blocks, `.tpic` square) · the goldens
`scripts/slots-templates-golden.mts`, `slots-golden.mts`, `slots-lightbox-golden.mts`, `characters-ui-golden.mts` ·
`docs/CHARACTER_REFERENCES.md` (the app's templates, `kit.py` / `import-kit.mts` / `compose.py` in the kit table) ·
`docs/CHARACTERS_BULK_WAN.md` (its Templates line) · `docs/CHANGELOG.md` · this page. Untouched: `References.tsx`,
`CharacterPage.tsx`, `src/lib/characters.ts` (none of them says eight or names an old key), `scripts/references/**`,
`src/lib/wan/**`, the database, storage.

**Goldens** (every moved check named `TP1 REPIN`). `slots:templates` 28 → 35: the fixtures are the kit's names now; 22 repins
(A2–A9, B1–B7, C1, C2, C4–C6, E1, E3), 6 unchanged (A1, D1–D4, E2) and 7 new — T1 the three (keys, names, slots, ratios), T2 no old key reused, T3 the ratio
reader (a kit name → W / H; `set-2026-11-10-face-0a1b2c3d.jpg` → null; malformed names → null), B8 the eight old keys alone →
three waiting cards, nothing opens, B9 old keys beside the three → only the three, C3 a name with no size → the default
ratio and nothing says 16:9, D5 the item's ratio is the view's, no `TEMPLATE_AR` / 16:9 in the code, the preview unchanged.
`slots` 73 → 73 (K repinned: the three, their ratios, no old key). `slots:lightbox` 51 → 51 (E repinned: three, each at its
default ratio). `characters:ui` 181 → 181 (three (o) checks repinned: the three views with what each misses and its ratio,
their words + an old key ignored, the phone grid 3 across).

**Gates (agent, 2026-11-13 19:29–19:31Z — `date -u`).** tsc 0 · lint 0 errors (27 warnings before and after, none in these
files) · wan 7/7 byte for byte · slots:templates 35/35 · slots 73/73 · slots:lightbox 51/51 · characters:ui 181/181 (and,
untouched, slots:cards 28/28 · media:ui 81/81). Not run (Fable's): `npm run build`, the walk at 1440 light + dark and 390.

**Known, accepted.** For Anna and Elena the front body in the Bodies strip is slot 12 (Daniel's word); the definition still
says 08. The three-quarter view in Faces is an extra, not a slot. A template is not re-made when one of its slots changes
(it waits with the missing numbers, as before).

**Gates (Fable, 2026-11-13 19:36–19:55Z — `date -u`).** tsc 0 · lint 0 errors (27 warnings) · slots:templates 35/35 ·
slots 73/73 · slots:lightbox 51/51 · slots:cards 28/28 · characters:ui 181/181 · wan 7/7 · `npm run build` exit 0, no
warnings block · the walk on the dev server (port 3006, the live data, the team login, every write answered 418):
12 screens, 0 console errors — Templates at 1440 light + dark (Isa), Anna, Elena, Valentine; the lightbox on Bodies, Face
and Faces at each picture's own ratio ("1.18:1 · 1 / 3"); 390 light + dark and the lightbox there. Every card ready, 3
columns at both widths (cards 333 px at 1440, 105 px at 390).

**The data (Fable, on Daniel's words).** `scripts/references/kit.py` makes the three pictures from her no-background
slot pictures and her picked three-quarter view (Daniel's picks, 2026-11-13: Isa "Three quarter left 4", Elena / Valentine
"Three quarter left", Katzu "Three quarter left", Anna "Three quarter left 2"; Aria has one); for Anna and Elena the
front body is slot 12 ("for anna switch the front body with n12" · "same for elena"). `import-kit.mts --go`, 19:20Z:
18 PNGs up unchanged (6 characters × 3; Valentine has Elena's), their keys ADDED beside the eight old keys — verified by
a read (11 keys each) and a HEAD of every file (200, the local file's size, image/png; one md5 compared). After the deploy:
`import-kit.mts --go --only-kit` leaves exactly the three keys (the rows' keys only; no file is deleted).
