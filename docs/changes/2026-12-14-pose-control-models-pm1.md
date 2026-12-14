# PM1 · Pose control: pick the model that makes her (the favourites, like Describe & generate) (2026-12-14)

**His words (15:44Z).** "can we make the post-control be able to take more models? So, it should be able to take, let's
say, GPT, Nano, Grok, definitely those favorites … maybe Nano 3, Nano 2.1 dev … like a selection of models, the
favorites."

**What changed.**
- The bar: under Control, **Generate with**, which is Describe & generate's picker (the Studio's Engine picker, models
  only, the team's ★ favourites first, "Show all models", only models that take her pictures). The default stays
  Seedream 5.5 Edit. The Settings fold is the picked model's own Atlas rows (less its pictures field and a count;
  Tries is the count), and a new pick drops the old model's hand-set rows.
- The size follows picture 1 the Studio's way: a "W*H" model gets its size, and an aspect-ratio model (Nano Banana,
  Grok) gets its ratio and resolution rows. The Previs map is made at 1K in that shape (`previsSizeOf` reads "3:4" too).
- The run carries `maker`, `makerName` and `makerSpec` (Describe & generate's three inputs; the outline takes them,
  optional). The recipe's swap step is `swapCallFields`:
  - Seedream 5.5 Edit: exactly its fields of before.
  - Another model: its pictures field (Describe & generate's MAKERS table, else read from its schema), the prompt, its
    "W*H" size when it takes one, its fixed fields, then the bar's rows. It never sends a count.
- The price is the picked model's (`swapTakeUsd`: Describe & generate's `makerUsd` at its resolution or size).
- Generate is blocked when the model takes fewer pictures than Pose control sends: the map, face, bust and body (4),
  plus an outfit. Grok Image 2.0 Dev takes 3, so it is refused. It is also blocked when the model takes none.
- The try view names the model on the Swap step and Open in goes to it. Swap again keeps it. The Inputs popup names it.
- The prompt words are unchanged ("Image 1 is …, Image 2 is her face …"), the same for every model.

**Not done / to know.** No paid run with another model yet; the first one is his. Not walked logged in (no app env in this
container); the picker is Describe & generate's, unchanged.

**Gates.** tsc 0 · lint 0 errors · character-swap golden 392/392 (16 new PM1 checks, 4 repins: the round trip
with `maker`, the Control menu's label "What the model follows", the swap step's Seedream fields now in swapCallFields,
the press's settings line) · describe-generate 82/82 · character-swap-video 225/225 · studio:play 143/143 ·
happywan 45/45 · wan 7/7 · build clean.
