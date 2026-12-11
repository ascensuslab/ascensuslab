# CP2 · the character page: tabs on top, her generations below (2026-12-11)

**Ask (Bartolic, 12-11):** the page made you scroll past References, then her clothes, then her look / LoRAs / voice
before her generations. And the generations showed steps (depth maps, cut-outs) and clothes. Wanted: a tab row like
Pictures | Templates — References · Clothing · LoRAs + her details · Voice — and right under it, after a small
scroll, her generations, final ones only, as All generations shows them.

**What changed**
- `CharacterPage.tsx`: a tab row (`CharacterTabs`, the `.ch-viewseg` look, left-aligned) under the head; one section
  at a time: References (unchanged, with its own Pictures | Templates) · Clothing (the Library section, her Clean
  folder) · Looks & LoRAs (`HerLook` + `Krea2Loras`) · Voice (`VoiceSection`). The tab is kept per screen
  (`rs.character.tab`). Nothing inside the sections changed.
- `MadeWith.tsx`: the grid is "Generations" and shows `finalGenerationsOf(jobs)` = the Feed's own rule (`feedJobsOf`:
  no failed row, no step on the way) minus Clean outfit tries (stamp step `first` / `retry`) and Studio outfit extractions (SV5 `isOutfitExtraction` on the row's prompt — e.g. Elena's 12-06 "Outfit · Front" Seedream tries). The heading's count is
  gone (the card's count still counts every row; the grid only finals).
- `characterModel.ts`: `CHARACTER_TABS`, `CH_COPY.generations` / `tabsLabel`; `characters.css`: `.ch-tabs`.
- Golden `characters:ui-golden` repinned (heading, page order) + a finals check. Note: the golden already fails to load
  on main (tsx cannot load a CSS import via `CompareLightbox.tsx`), before this change.
