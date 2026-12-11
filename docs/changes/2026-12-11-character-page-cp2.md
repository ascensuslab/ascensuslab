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

## HD1 · one "Her description" (same day)
Bartolic: "we only want her description please not 5 different text boxes". Before: Hair / Pose match / Body match /
Her body pictures / Age (+ three video boxes) filled fixed gaps of the two swap templates (Seedream 5.5), the video
swap (Neon, Seedream, Wan) and Krea 2's Qwen3.8 Flash traits (Hair + body), next to Krea 2's own "Character details".
Now: `settings.look.description` (one text, ≤ 1500) + `settings.look.off` (the engines it is switched off for:
`swap`, `krea2`). `look.ts` `descriptionOf` (the stored one, else her old hair + Krea 2 details as the first text),
`pressLook` (what a new press sends: the description alone, none when off/empty). With a description the swap
templates' structure is fixed (`FIXED_SWAP_LOOK`) and "Her description: …" replaces the hair sentence; Krea 2's traits
are the description alone. Old runs keep their own inputs (the old fields still read). The Claude connector shows the
description. Krea 2's details box is gone from the page (its words seed the description). Golden: `character-swap`
+5 HD1 checks (its 2 CB failures are on main already).
