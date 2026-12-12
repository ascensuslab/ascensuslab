# 2026-12-12 · OP11 · the four red suites on main: three stale goldens, one real bug (a slot Replace could trash a moved picture)

Asked by the audit under Bartolic's bug-finding word (12-12 13:01Z): for each red suite, stale golden or wrong code; fix forward,
never skip or loosen a check.

| Suite | Kind | Broken by |
|---|---|---|
| characters:ui (crash, no check ran) | stale harness | CP1 c4a5adde (12-03): CompareLightbox's `lightbox.css` became reachable through LibraryPage; tsx stops at a `.css` import. The css-stub is added first, as library-ui does (RD5b). |
| characters:ui (7 checks once it ran) | stale checks | (i) CP2 8568d33's fixture had no runId/stepId (feedRunOf, FG1 33d18d7d, reads that as no stamp) · (j) CLEANUP 040f55df renamed the tick's comment · (l) RV1b bfb524da moved the one-voice rule to voice/onePlayer.ts (now also run with fake audio) · (n) CP1 c4a5adde put Compare first; DN2 8db92064 made Remove a worded button · (p) K2 11414bb6 put its CSS after the phone glue (glue now ends at the next section; nothing after it touches the sheet's wrap) · (p) TR3 1539dfaa's `item.ms ?? OK_DISMISS_MS` |
| characters:ui (l) CH1 detail parity | **real gap, left red** | RD1j 9be725c8 (12-06) and RD5b 95a013ea (12-07) gave the Library page's detail Use in Studio, the raw/clean pair and View larger; the character page's Library section (CharacterFolder) still passes `{ lib, phone, open }`. The port (one shared hook) is its own PR, on the audit's yes. 183/184. |
| character-swap (2) | stale | K2 11414bb6 (12-06): Krea 2 is the 4th Custom row; the `?engine=` chain goes on after Describe (K2, VE1 77003bec, SC1 05e0ed9e). 292/292. |
| character-swap-video (1) | stale | UA2 d9f63d03 (12-03): every tap on a try only shows it, so `bulkBar` went. 223/223. |
| slots (`admin.rpc is not a function`) | stale fake **and a real bug** | TR1 66c5fbbb (11-25) sent a replaced slot's row to the Trash (`trash_delete`), the fake had no `.rpc`. With a faithful fake (trash_delete by id and user only, as the SQL does; trash_restore), two race checks went red. |

**The bug.** A Replace on a slot reads that the old picture still sits in the slot, then deletes it. The plain delete asked
the slot in the same statement; `trash_delete` takes the row by id alone. So a picture another member moved out of the slot
(to Extras, or another slot) in those milliseconds went to the Trash, and the page was told it was replaced.

**The fix** (src/lib/charactersServer.ts replacedOut, src/lib/trash/store.ts untrashOne + isTrashOf): `trash_delete` answers the
row as it was when it held it. If its slot is no longer `n`, that one Trash row is put back at once (trash_restore), and the
replace reports nothing replaced (the upload stays in Extras, as when the race is seen before the delete). The put-back acts
only on the Trash row this delete wrote: the newest of that picture, holding exactly that one row as answered. An older
Trash row of the same picture is never touched. If the put-back cannot happen, the picture stays in the Trash (restorable
there) and the page is told it went (logged).

**Pins** (slots 78/78): the V and P race checks; the moved picture came back with no Trash row left; a normal replace leaves
the old 01's row in the Trash as it was; a Trash row from before stays untouched (older, and one that reads as newest);
isTrashOf's shape. Plants: the old `return trashed.length > 0` → 4 red; no isTrashOf guard → 1 red; isTrashOf without
the one-row rule → 1 red. Each repin carries a REPIN line naming its commit; each repinned check was planted red once.

Production impact (read-only query for the audit): audit-1207/wave4-1212/slots-race/affected-read-only.sql. The Trash has
no timed purge since 11-27 (2026-11-27-trash-owner-final.sql unscheduled `purge-trash`); files were never deleted by it.
