# SW1 · Character swap: the opening names what is sent (2026-12-11)

Bartolic: the swap prompt's opening hard-coded "Images 3 and 4 … the white circle only hides a face"; the circle is
not always there, and "Image 4 is just a body picture from all sides". What Seedream gets: [depth map (or room-only
map), her face, her bust, her body] (`herThree` → `swapBodyRefs`: the "Bust, clothes grey" / "Body, no face, clothes
grey" extras, else her body slots).

- `templates.ts`: with no old look boxes (`CharacterLook.plain`: her description, or no look) both headers say
  "Image 3 is her bust and image 4 is her body from all sides …, and the clothes in them are never worn and never
  appear." — no circle. A run made with the old boxes keeps its words (the .md HEADER sections, golden-pinned).
- Neon's BODY block (Body match): "(her bust, and her body from all sides; the clothes in them are only fit
  references)" — the circle line dropped; `docs/character-swap/B-body-match.md` changed with it (byte-for-byte golden).
- Golden `character-swap`: HD1 repinned + 2 SW1 checks.
