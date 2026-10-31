# 2026-10-31 · PC1: the Playground's model cards — logo-based, input → output

**Claim (2026-10-31, Fable, the features session).** `src/components/playground/{catalogView.ts,Catalog.tsx,playground.css,
modelPictures.ts (new, generated)}`, `scripts/models-pictures.mts` (new), `scripts/models-pictures/logos/**` (new),
`scripts/models-page-golden.mts`, `scripts/brand-golden.mts` (one exemption), `public/models/**` (new), `package.json` (one
script line), `tsconfig.json` (the exclude list), `docs/MODELS.md` (one section), this file.

**Ask.** Daniel, 2026-10-31: "in the playground, there's like weird images. On the models, we need to have a unified system to
display the models … some images are taken from Atlas and some are just placeholders … mostly what I'm looking for is to show the
input and output right in the cards already." Then, after seeing the first set: "I like the SVGs, but can you add the logo of the
provider? So it needs to be Atlas logo, and it also then needs to be like the actual model provider. So Atlas, Byte Plus, or what
else, like OpenAI for ChatGPT, and like Qwen, and you gotta find the actual logos of these companies and make like a logo based
cards." He designs final pictures himself later (the design brief is a Claude doc of 2026-10-31); his files replace ours by name.

**Decision.**
- **The rule** (pure, `catalogView.ts`, golden-pinned): a row's picture = the model's own file `/models/<modelSlug>.webp` → else
  its developer × family file `/models/<developerSlug>__<familySlug>.webp` → else its family file `/models/<familySlug>.webp` →
  else today's chain (the account's still → the cover → none). A designed picture ALWAYS wins over the account's own still (its
  results live on the model page). Twins share a picture. Stills only. `CatRow.designed`; `own` / `video` keep their meaning
  for the chain. The slugs: `familySlugOf` (the capability's words hyphenated; `chat` for a chat model, `face-swap` for the
  worker), `developerSlugOf` (the developer word slugged + an alias table: ByteDance Seed / BytePlus → bytedance, Kuaishou →
  kling, LTX → lightricks, Mistralai → mistral, SpaceXAI → xai, Sync.so → sync, the brand's name → ascensus-lab …),
  `modelSlugOf` (the row key; never contains `__`). The client never probes for a file: `modelPictures.ts` is GENERATED from
  the folder (`MODEL_PICTURES`, `MODEL_PICTURE_SET`).
- **The pictures** (`scripts/models-pictures.mts`, `npm run models:pictures`; sharp over hand-written SVG, no new dependency):
  1024 × 1024 lossless WebP, ≤ 80 KB each, an 82 px safe margin the script enforces, one dark ground, silver ink, gold only in
  the output. **The card:** the model maker's logo as the hero (a 420 box), the serving provider's mark (Atlas Cloud ·
  OpenRouter · RunPod — the family decides it) in a small disc top-right, the family's input → output drawing as a strip
  along the foot. 154 developer × family files + the 16 family files (the drawing as the hero; the fallback for a developer a
  catalog sync brings in) = 170 files, 2.83 MB. The generator never overwrites a file it did not write (`manifest.json` records
  the sha256 of its outputs) — Daniel's designs drop in under the same names; a second run writes nothing.
- **The logos:** 55 SVGs vendored byte for byte from `@lobehub/icons-static-svg@1.101.0` (MIT; the marks are their owners' —
  `scripts/models-pictures/logos/ATTRIBUTION.md`); Atlas Cloud's and OpenRouter's marks are in that set; RunPod's cube is cut
  from runpod.io's own logo file. Colour marks as they are, mono marks in the ink. Stand-ins: BytePlus → the ByteDance mark
  (no BytePlus mark exists; BytePlus is ByteDance's cloud brand), Amazon → Bedrock, Black Forest Labs → BFL, inclusionAI →
  Ling. The provider's own 30 models (`atlascloud/…`, shown as the app's own) carry the app's chevron. 19 developers without a
  mark (one-model fine-tuners mostly) get a monogram of their initials in a ring, so every card has a mark.
- **A rule superseded, for the pictures only** (Daniel, 2026-10-31): since 2026-10-07 the product never showed a provider; the
  Atlas / OpenRouter / RunPod marks now appear as pixels in the cards. The UI's strings still never name a provider (the models
  golden's §G stands). The AN1 gate (`brand:golden` check D) gains a narrow exemption: the one vendor mark file, its
  attribution line and its one manifest slug — never code, a table or a key.
- Nothing else on the card changed. No database change. The model page is untouched.

**Files.** `src/components/playground/catalogView.ts` (the slugs, `pictureOf`, the row builders, `RowCtx.hasPicture`),
`Catalog.tsx` (`Picture`: a designed file drawn as is — no thumb, no Referer rule, never hidden), `playground.css` (one line),
`modelPictures.ts` (generated); `scripts/models-pictures.mts`, `scripts/models-pictures/logos/*.svg` + `ATTRIBUTION.md`,
`public/models/*.webp` + `manifest.json`; `scripts/models-page-golden.mts` (section PC; H / J3 / J7 / K4 repinned);
`scripts/brand-golden.mts` (check D's exemption — Fable); `tsconfig.json` (`opus5-changes`, `design` excluded, so a stray
`.mts` in an untracked folder cannot break tsc — Fable); `package.json` (`models:pictures`); `docs/MODELS.md` ("The cards'
pictures (PC1)" + "Part 2 — the logos"). Untracked: the briefs, notes and previews under `opus5-changes/2026-10-31-playground-cards/`,
the walk `design/showcase/pc1-walk.mjs`.

**Gates (Fable's run).** tsc 0 · lint 0 errors (27 old warnings) · wan:golden 7/7 + 24/24 · models:page-golden 290 → **317** ·
models:golden 164/164 · brand:golden 52/52 · `models:pictures` second run: 172 × unchanged · build clean (74 pages, no
Turbopack warnings block) · walk `pc1-walk.mjs` **20/20** at 1440 light + dark and 390, signed in: every one of the 789 tiles
and list rows draws its `/models/<dev>__<fam>.webp`, loaded, 1024², no Referer rule, 0 console errors, 0 4xx/5xx, no non-GET
`/api` call (never Generate / Queue). Screenshots under `opus5-changes/2026-10-31-playground-cards/walk/`.

**Follow-ups.** Daniel's own pictures: drop `public/models/<slug>.webp`, run `npm run models:pictures`, commit both. The model
page's header could take the same file later. `Catalog.tsx` still reads the account's outputs for the fallback chain only.

**Shipped.** 3f375c4 pushed 2026-10-31 09:43Z on Daniel's word ("push"); Action run 41189844574 green at 09:45Z (2 m 21 s); the `/login`
etag flipped; `prod-api-session-check.mjs` 7/7; the pictures serve from www.ascensuslab.com/models/… as image/webp.

**Migration?** No.
