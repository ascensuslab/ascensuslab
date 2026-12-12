# Wave 4 · A6 — an emptied "Her description" stays empty (2026-12-12)

**Found by:** the audit thread's read of e4e56fa..bcf60b2, finding 6 (LIKELY), reproduced here.
**Brief:** `/mnt/project-files/audit-1207/wave4-1212/brief.md` part A.6.

**What was true (HD1, 12-11).** On a character's page, emptying "Her description" and pressing Save sent
`description: undefined`, so the stored look kept only the old boxes' words. `descriptionOf` then seeded the box again
from them (her hair, Krea 2's character details). The page showed the old words as her description again, and every
Character swap and Krea 2 press sent them (`pressLook`), though she had emptied it.

**Fix.** Save sends the emptied box as `""`. `readStoredLook` keeps a description that is a string, even an empty one,
and `descriptionOf` answers a stored description (an empty one included) before it seeds from the old words. A
character never saved since HD1 (no description key at all) is still seeded as before. The old boxes' words stay
stored, as HD1 decided.

**Pin (red on main: 4).** `character-swap-golden` A6: an emptied description reads back as empty with the old words kept;
`descriptionOf` gives "" and `pressLook` gives none for swap and Krea 2; `checkLook` keeps a blank one as ""; HerLook's
Save sends `draft.description.trim()`. Control: no description key → still seeded. (This golden's two CB checks are
red on main already, unrelated: unchanged here.)

**Files.** `src/lib/characterSwap/look.ts`, `src/components/characters/HerLook.tsx`. **Migration?** None.
