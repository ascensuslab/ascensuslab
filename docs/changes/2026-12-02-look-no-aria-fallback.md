# 2026-12-02 · LK1 · Her look: never Aria's words for someone else

**Report (Bartolic, 12-02):** the video Character swap with Elena gave her long, straight, dark hair: Aria's look.

**Cause.** Two things together:
1. The video swap's press (`useSwapVideo.ts`) never sent the character's look, so every video swap ran with no look.
2. A missing look, or a missing field of one, fell back to **Aria's** words, field by field (`readLook` in
   `src/lib/reels/prompts.ts`, `lookOf` in `src/lib/characterSwap/look.ts`). Neon's describe step then wrote
   "long, straight, sleek dark black hair … very large bust" into the paragraph, and the swap and video prompts said
   "Her hair is … dark black". Elena's saved look has no `describe` field at all, so even with the look sent she
   would have got Aria's describe sentence.

**Fix.**
- The video press sends her look (`readStoredLook(character.settings.look)`), as the picture press already did.
- No fallback to Aria anywhere. A field she has none of is left out (hair, describe, video hair, tattoos: the
  sentence goes, her pictures decide) or neutral (`NO_LOOK` / `NO_SWAP_LOOK`: "her body shape", "her body",
  "the clothes in them are never worn…", "She is an adult woman."). No describe → Neon is told to call her only a
  woman, with no words on her hair or body.
- The Prompt tool's `{{look}}` and the Meta prompt step's template fill use her own describe, else nothing.
- Character page "Her look": empty fields say "Empty: left out, her pictures decide"; the reel-only fields are now
  "For video swaps" (the video swap reads them).
- Aria's prompts are unchanged byte for byte when her look is passed (goldens: reels 94/94, character-swap 260/260,
  character-swap-video 188/188 with a new Elena check, wan 7/7).
