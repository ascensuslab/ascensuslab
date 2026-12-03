# 2026-12-03 — SB1 set-bar buttons · SP3 picker shows only existing folders

**Asked (Bartolic, 08:15–08:16Z):** the set bar's underlined links (Select all, Clear, Save to…) "are not actually buttons
and are not fully visible — make them actual buttons, maybe an icon". And: "remove the feature where we recommend the new
folder generations … when we want to save, just display the folders we already have".

**SB1.** `.tr-setbar .ln` is now a 30 px glass button (`--m-glass-2`, `--m-edge-2` ring, ink text, 6 px corners) with a
14 px icon: Select all (check-square), Clear (×), Save to… (bookmark), Move to… (folder), Remove (trash), Download.
Disabled = 40 %. One rule, so the Feed (All generations), Saved, Trash and Studio Sessions bars all change together.
The black Download / Move to Trash buttons are untouched.

**SP3.** `SavePicker` no longer creates anything: the New folder button/field, the suggested "Generations · New" row
(`withHomeRow`, `HOME_ROW`, `homeNew*`) are gone. Quick save (Feed tile bookmark) and the Studio's Save still pass her
`<linked folder>/Generations` as `home`: when that folder exists it is picked; otherwise the deepest existing part
opens with nothing picked. New folders are made in Saved.

Goldens: saved (o) rewritten for SP3; feed-ui (x) and trending-ui (m) repinned for the icons and the absent New folder.
