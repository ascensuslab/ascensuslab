# 2026-11-11 · UI1 — the reference slots' foundation: the slot model, the figures and tokens, upload progress (Fable; one Opus agent)

**Ask.** Daniel picked direction **D · Sheet** for the 18 reference slots (the handoff
`design/2026-11-11-reference-slots-brief/handoff/reference-slots-round-1/`), then, 2026-11-11 ~12:00Z: "just finish everything urself
the designer is done" and "ok lock in and be fast". The open points were settled by Fable in
`opus5-changes/2026-11-11-reference-slots/DECISIONS.md` (one picture per slot, nothing "held", a man has no figure, the copy is
`nobg_url`, the turn and the templates live on the character). Brief: `opus5-changes/2026-11-11-reference-slots/BRIEF-UI1-foundation.md`.

**What.** ADDITIVE: the page as built compiles and looks as it did; the References rewrite (the next slice) draws from this.
1. `src/components/characters/slotsModel.ts` (pure): her pictures by slot (1–18 → the picture or null) and her extras (kind extra,
   no slot, row order) — SL1's `slot` / `nobg_url` / `turn` / `templates` read defensively, so it compiles before and after SL1; the
   count `{n} of 18`; `setChips` for the card (`Set · {n} of 18` / `No set`, `Turn`, the Voice chip as today, CHANGES §9's titles);
   `placeFiles` (CHANGES §5: a leading 1–18 → that slot if empty; filled → Extras as `{name} 2`, `3`…; no number → Extras asking; one
   file on a tile takes it) with the toast's title and lines exactly as drawn; the Put-in-a-slot match and grid; the lightbox's order
   (filled slots by number, then extras); `addedOn` → `11 November`; her turn (the five numbers, `frameAt` — one frame per
   width × 1.15 / 60 px —, the arrows, the floor dot); the eight templates with what each misses; a tile's words and classes; the
   figures (`slotFigure`: 03 = 02 mirrored, 09 = 10, 14–18 = 01, a man none) and the five expression marks (the design's `MARK`);
   `SLOT_COPY`, every new string of CHANGES.md. `CH_COPY` is untouched.
2. `public/figures/`: the 22 masks `NN-shape.webp` + `NN-tone.webp` (byte copies of the handoff's; no `-line`).
3. Tokens (`src/app/hairline.css`, both theme blocks): `--slot-hair`, `--slot-skin`, `--floor` with CHANGES's values, plus
   `--slot-blur` (light `blur(6px) saturate(1.5)`, dark `none`) and `--slot-edge` (CHANGES §2's drop-shadows per theme), so the
   light-only blur and the edges follow the theme like the rest. `src/components/characters/characters.css`: one new block (the
   class map is in its head comment) — the section's head row, `Pictures · Templates`, the quiet `Upload`, the sheet, its rows and
   floor line, the tile sizes (87 × 116, 187 × 250, 150 × 250, 92 × 250), the two-mask figure, the add mark, the number + mark,
   Options, every state of CHANGES §2 but "held", the picture standing on the tile floor, the turn stage (ring, dot, chips, Play),
   the drop outline + card, the slot menu (`.ch-tmenu.is-slot`, 224) and the Put-in-a-slot grid, the extras tile, the templates grid,
   the 390 rules of §11. Popovers keep `.hl-pop`; every backdrop pair `-webkit-` first. At 390 the section is full bleed on its own
   (`.ch-sec.ch-slots` 16 0 18, its head 0 16; it needs no `.ch-refs`), and `Pictures · Templates` is the head's next sibling, as
   D-390 draws it (inside the head at 1440).
4. `uploadFile(file, { scope, onProgress })` (`src/lib/uploadClient.ts`): with `onProgress` and an XMLHttpRequest the PUT goes
   through XHR (`upload.onprogress`; the same presign, URL, Content-Type and File body; non-2xx retried once in the same words);
   `onProgress` hears 0 at a PUT's start, each new fraction (0.99 at most: a browser reports every byte sent before the answer),
   and 1 only on the 2xx, so a refused PUT never fills the bar; the caller scales it to the bar's first 70 %. Without
   `onProgress` (or without XHR) the fetch PUT is unchanged.

**Where CHANGES.md and `slots-r5.css` disagreed, CHANGES won** (the brief's rule): a slot's radius 2 (CSS 3); the add mark is a dashed
`--m-edge-2` outline, always shown on an empty slot at 1440 (CSS: a panel button shown on hover); an empty slot's hover on the sheet
`--m-glass-2` (CSS `--m-glass`); keyboard focus = the 2 px ink ring + the add mark (no dashed outline); Play 36 × 36 at 1440 too (CSS
28); the ring dashed `--m-faint` with a turn as well (CSS: a solid hairline with a turn); the five turn chips at the bottom, centred
(CSS's D override: top-left — to check in the walk: they sit on the ring's front arc); popovers on `.hl-pop` (blur 40, not 24).

**Files.** NEW `src/components/characters/slotsModel.ts`, `public/figures/*.webp` (22), this page. EDIT `src/app/hairline.css` (tokens
only), `src/components/characters/characters.css` (one appended block), `src/lib/uploadClient.ts`, `scripts/characters-ui-golden.mts`,
`scripts/media-ui-golden.mts`. Untouched: `References.tsx`, `CharacterPage.tsx`, `Characters.tsx`, the lightbox, the Studio,
`src/lib/characters.ts`, `charactersServer.ts`, `src/app/api/**`, `src/lib/mcp/**`, `package.json`, `src/lib/wan/**`.

**Goldens.** `characters:ui-golden` 126 → 157: NEW (o) — the model (slots, extras, the count, the chips, `placeFiles`' edge cases and
the drawn toast, the match and grid, the lightbox order, `addedOn`, the turn maths, the templates' missing numbers, the tiles, marks,
figures) and the CSS (the tokens in both themes, the masks and the 22 files, the sizes, the states, the turn, the phone, the phone
section without `.ch-refs`). `media:ui-golden` 73 → 81: NEW the XHR branch with a fake XMLHttpRequest (the PUT, the header, the body,
the progress, the retry, a 403 after the whole body went up never saying 1, the dropped connection, the fetch path without
`onProgress` or without XHR). No repin of an older check; one of UI1's own (the progress now `[0, 0.3, 0.99, 1]`) after the review.

**Gates (agent, 2026-11-11 12:42–12:46Z — `date -u`).** tsc 0 · lint 0 errors (27 old warnings) · characters:ui 156/156 · media:ui
80/80 · wan 7/7 byte for byte · and, for hairline.css: shell 149/149 · progress 39/39 · trending:ui 276/276 · studio:ui 369/369. Both
CSS files parsed with Lightning CSS (0 warnings, both backdrop declarations kept). Not run by the agent (Fable's): `npm run build`, the
walk. No paid generation, no SQL. **After the review (13:03–13:05Z):** tsc 0 · lint 0 errors (27 old warnings) · characters:ui
157/157 · media:ui 81/81 · wan 7/7; characters.css through Lightning CSS again, 0 warnings.
