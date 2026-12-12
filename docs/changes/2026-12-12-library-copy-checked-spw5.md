# SP-W5 1c · A Save to Library copy with no studio stamp is stored as checked (2026-12-12)

Follows wave 4 B1 (All outfits 0.74 → 1.4–1.5 s in walk 5). The cause there was 17 Save to Library copies of 12-08 with
`made_from_checked = false`: while any copy is unchecked, every outfit index build (`GET /api/wardrobe/extracted-from`)
scans all the account's generations for it. Those 17 rows were marked checked on the owner's word (a data write, 12-12
14:20Z). This change stops new ones.

## Why they stayed unchecked
`madeFromOf` (RD1p) wrote made_from only for copies whose output's run stamp the save's read found. A copy whose output
has no stamp (no generation row with a run, no run, or a run and parent with no `params.studio`) was left unchecked "for
the derived chain". But the derived chain (`buildOutfitIndex`) reads the same way, output → its generation's run → its
stamp, else its parent's, so it finds none for that copy either, on every build, forever.

## What changed
Such a copy is written `'{}'` with `made_from_checked = true` (searched, none found), like a plain try's copy. A stamp
read that FAILS still writes nothing (the save passes no map), so a transient error leaves the copy to the derived chain.
No data change: the 17 old rows were already done; `SELECT count(*) … made_from_checked = false and url like
'%/outfit/studio-%'` = 0 on 12-12 14:20Z.

Known edge, unchanged: the save's stamp read skips archived generations, the derived chain does not, so a copy saved
from an output in the Trash that is later restored gets `'{}'` where the derived chain would find its raws.

## Pins
`npm run raw-done:golden` (red on main, 160/162): L madeFromOf repinned (SP-W5 1c REPIN: the no-stamp copy → `'{}'`);
L SP-W5 1c new: through `fileOutputsToLibrary`, no stamp found → written `'{}'`; the stamp read failing → nothing.
