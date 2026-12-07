# RD2b — Clean outfits, the Library's half (2026-12-07, Adam)

Adam: select Raw outfit photos in the Library → « Clean outfits (N) » runs the account's outfit extraction template on
each one on the server and saves each result to Clean (the raw → Done). RD2a is the server (`/api/wardrobe/clean-batch`,
`…/active`); this slice is the UI.

- **The button** — All outfits › Raw tab (the set bar, the phone's bottom bar: « Clean (N) ») and her Raw or a raw folder
  of hers (the set bar after the tools; the phone's bottom bar as an icon) — never Done, never Clean. N = the selected Raw
  photos not being cleaned already; off with a tip when all are cleaning or N > 100 (« 100 at a time »); hidden with no
  Raw photo (`cleanBatchModel.ts cleanEligibleOf`, `cleanButtonOf`).
- **The panel** (`CleanPanel.tsx`, the Library's `.rs-modal-ov › .rs-dialog`; the phone's bottom sheet): the template's
  name, the engine (the Studio's EnginePicker, image models that take a picture; the dry run's model first; a change asks
  the price again), Save to (her Raw → « her › Clean » + her Clean folders; All outfits → « Each model's Clean » (null) or
  one model + folder), « N × $u = $total », the photos left out and why, Cancel / « Clean N outfits · $total ». An answer
  to an older question is dropped (`seq` + `quoteKeyOf`). 404 / 428 / 402 / 503 → words in the panel. Esc closes it (its
  menu first; the engine menu owns its own); the body's and All outfits' Esc yield to `.rs-modal-ov`.
- **After launch** — toast « Cleaning N outfits… »; the photos show « Cleaning… » at once; ONE `useCleanBatches` per page
  polls `/active` every 4 s only while something is queued / running / saving (plus 12 s after a launch); a photo
  turning done → `lib.refresh(true)` + the pairs dropped (data swapped in place, no flash). The progress line « Cleaning ·
  5/12 done · 1 failed » sits beside the meta (the phone: over the grid).
- **Badges** — « Cleaning… » (spinner) and « Failed · Retry » (red; the error on hover; Retry = the same POST for that one
  photo with the batch's engine and destination, kept per batch in sessionStorage). The detail: a Raw photo shows its
  state, or « Clean outfit » under « Extract outfit in Studio » (one photo, through the panel).
- Goldens: `raw-done:golden` P (O before the rebase on RI1; pure helpers + wiring), two regex repins (K `useAllOutfits(… clean: cleaning)`,
  handoff C `<LibPhoneBar … extra=…>`).
