# 2026-12-12 · OP9 (ii) follow-up · shell_seed gets its own deadline and backs off after a timeout

**What** (the audit's note on #362, before the apply): `readShellOne` (src/lib/shell/shellSeed.ts) now has its own
deadline, `SHELL_FN_MS` = 1.5 s. The function answers in tens of ms; the reads keep their 3 s. A call with no answer in
time is now treated like a missing function: the function is not asked again for `SHELL_FN_RETRY_MS` (60 s) per server
instance, and the timeout is logged once per process.

**Why.** Before this, a hung call cost its 3 s and then both fallback steps (the profile, then the rest, each up to
3 s): up to 9 s per page load instead of 6, and on EVERY load while the database was slow. Now the worst case is
1.5 + 3 + 3 s on the first load, then the reads' own 3 + 3 s for the next minute.

**Pin on the fallback path** (the audit's green plant). Only a seat account's SELF row names it. A row of another
account whose member is that id is not its name. The new fixture has a team (V2) with no self row, whose id is a
member of another account (W); the person's seat on V2 stays unnamed, and the names read is made.

**Pins** (`shell-seed-one` 61, was 54):
- the 1.5 s default;
- no request and no wait within the minute after a timeout;
- asked again after it, and a second timeout is not logged again;
- used once it answers;
- the names rule.

21 plants red, including the audit's four: any row names it, the reads' 3 s deadline, no back-off after a timeout, a
timeout logged every time.
