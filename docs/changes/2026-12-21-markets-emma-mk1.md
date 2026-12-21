# MK1 · Her market (a flag on every character) + Emma — 2026-12-21

**Asked:** Bartolic, 12-21 15:45Z: "new model to add as well - emma , it's isa but for french market … basically isa,
also i think in characters we should add the market they are active in for example valentine is french and elena in
american, so just add fla[g] to characters and a argument for country ofc".

## What it does

- Every character has a **market**: the country her content is made for (`characters.settings.market`, a Native Export
  country key: us · fr · es · uk · de · it · nl · pt; absent = none).
- Her **flag** shows after her name on the **Characters** cards (desktop + phone), in her page's header and its ▾
  switcher, and in the **Studio's character menu** (the card and every row), so Emma and Isa, who share a face, are told
  apart at a glance.
- Her page has a **Market** row under Agency names: her flag + country as a chip (a press opens the list: every market
  with its flag, a tick on hers, "No market"), or "none yet" + the +. One pick saves it (PATCH settings.market).
- The **Claude connector**'s `characters` tool says her market (`"market": "France (fr)"`), in the list and for one.
- Her Native Export settings (the Send dialog's remembered phone / country / city) are NOT tied to the market: they stay
  their own.

## Data written on production (on his ask)

- **Emma** (`61c38eb3-fa03-4c01-9f56-ea7ca95c0804`) = a copy of Isa by `scripts/copy-character.mts`: her 33 references
  (18 slots, the expressions sheet, 14 extras, every no-background copy), her turn (60 frames) and its two 360° videos,
  her 3 templates, her card cover, her look, her height — 126 files copied server-side into Emma's own folder, all 126
  byte-identical to Isa's (ETag + size); her 70 Library outfits linked to Emma too (same wardrobe items); her own empty
  Saved folder "Emma" (CF1); agency name "Emma"; market France; Native Export = Isa's with country France, city left to
  chance. `settings.copied_from` names Isa. Isa is untouched.
- Markets set: Valentine France (his word); Elena United States (his word); Isa, Anna Lush, Aria United States (from the
  country their Native Export already used). Katzu: none (no country known — one pick on her page).

## How

- `src/lib/markets.ts` (pure): `MarketKey`, `MARKETS` (from `NATIVE_EXPORT_COUNTRIES`: one country list in the app),
  `isMarket`, `marketOf(settings)`, `marketName`, `MARKET_COPY`.
- `src/components/ui/Flag.tsx`: the eight flags as small 3:2 SVGs (not emoji: Windows shows emoji flags as two letters).
- `src/lib/charactersServer.ts`: `readSettings` reads `market`; `readCharacterFields` checks it (given = a market, null =
  cleared, absent = kept); `updateCharacter` keeps the stored market when a writer (Her look, Krea 2, the "…" sheet) sends
  none. `src/lib/characters.ts` `CharacterSettings.market`.
- `src/components/characters/MarketRow.tsx` (the row + list, Agency names' look), wired in `CharacterPage.tsx`
  (`setMarket`); `Characters.tsx` `Card`; `studio/play/CharacterMenu.tsx`; `lib/mcp/appRead.ts` `marketField`.
- `scripts/copy-character.mts`: copies a character (dry by default, `--apply` writes; safe to run again). Usage in its
  header. No migration (settings is jsonb).

## Checked

- `npx tsc --noEmit` 0 · `npm run lint` 0 errors · `npm run wan:golden` 7/7 · `slots:cards-golden` 30/30 (the phone
  card's name now sits in `.pname` with her flag — repinned; new MK1 check) · `characters:ui-golden` 186/186 ·
  `characters-list:golden` 45/45 · `characters:reads-golden` 27/27 · `character-early:golden` 105 · `native-export:golden`
  · `ct:golden` · `candid-ct-golden` 43/43 · `character-swap:golden` 439/439 · `crm-voices` 49/49 · `slots:golden` 78 ·
  `slots:templates-golden` 35/35. `team:golden` E, I, X red the same on main without this change.
