# SV7 · The Studio's Select › Save counts only finished tries (2026-12-12)

**Asked (Bartolic, 12-12).** "What happens if I save a generation that's still generating?" — traced read-only first:
a try's own Save shows only once it is done (running = Cancel), All generations can't pick a running row, and the
server saves completed rows only (`saveOutputs`, SV1 audit 12-05). Live DB: 53 output pointers, 0 broken, 0 saved
before their row finished. The one quiet spot: in the Studio's sessions strip / Sessions view, Select lets you tick a
try that is still generating, the set bar read "Save 5" counting it, and it was left out without a word ("Saved 3 to
…"). His answer to the proposed fix: "yes fix".

**Decision.** The set bar's Save number counts the picked tries that made something (`pickedDone` — `filesOf` has a file;
a carousel still running counts with its slides made so far, as before). The rest (still generating, or failed) are
left out, and the toast's detail says so in All generations' words: "2 not finished, left out" (`leftOutWords`,
`lib/downloadSet.ts`), before the existing "file isn't a finished generation" line when both apply. With nothing finished
picked, the button stays greyed and its tooltip says "Nothing finished to save yet". Save to Library's set-bar count
(outfit picks) follows the same number.

**Files.** `src/components/studio/play/StudioPlay.tsx` (`pickedDone` / `pickedNotDone`, the set bar's Save),
`src/components/studio/play/session/SaveTries.tsx` (`save(urls, at, notDone)`, `leftOutDetail`),
`scripts/saved-golden.mts` (o: the set bar's call repinned, SV7 check added).

**Gates.** tsc 0 · eslint on the touched files 0 errors · wan:golden 7/7 · saved:golden green · build. Not walked
logged-in (a running try is needed to see it, and agents don't generate). Migration? No.
