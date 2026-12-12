# SP-W5 11 · The API lock check's miss reads in one trip, once per person (2026-12-12)

**Why.** Every session API route opens with apiRoute.requireActiveUser -> assertActive. An ACTIVE answer is kept
per instance for ACTIVE_TTL_MS (10 s); a miss made TWO trips one after the other: the person's profile (is_active,
username, account_id), then — needing the account id — the seat's row + the account's own switch + its owner ids (a
member seat) or the owner ids (an owner). www (30 Library reads ~2.3 s apart): 7 paid it, 81-222 ms; the rest 1.4-5 ms.
Concurrent misses for one person each made their own reads. Design note (options O1-O5, the audit picked O1):
/mnt/project-files/audit-1207/wave4-1212/b-results/gate-design-note.md.

**What (src/lib/apiRoute.ts).**
- A miss with an EXPIRED entry starts the account's reads for the remembered account beside the profile read
  (accountReadsOf, kept settled). They are used only when the fresh profile names that same account; else (a switch
  on another instance) they are dropped and read again for the account it names. The answer is always this miss's
  fresh reads; every check and refusal in today's order (the profile's first, then the seat / the account / the owner
  ids). A cold instance (no entry) and a forgotten person read as before (profile, then the account's reads).
- Concurrent misses for one person share one set of reads (missReads); a refusal there is each waiter's (fails
  closed) and is never kept. forgetSession drops the miss being read too: a request after a switch never joins a read
  begun before it, and that read remembers nothing (closes an old race: a read begun before the switch could write the
  old account back after forgetSession).
- The entry counts its 10 s from when its reads BEGAN (was: when they ended), so no answer is used more than 10 s after
  its read started. A locked answer is never kept (as before). ACTIVE_TTL_MS stays 10_000.
Expected: one trip (~40-100 ms) off every miss that has an expired entry, on every session route; duplicate reads gone.

**Pins (team-golden SG, 13 checks; 8 red on main):** cold read order unchanged; the member seat's three reads and the
owner's owner-id read START before the profile answers; a switch to personal / to another team / to a removed seat
uses only the fresh answers (equal to a cold read); 12 refusal cases equal cold vs expired entry (deactivated person,
her profile unreadable, no profile, removed seat, account off, account gone, seat unreadable, owner ids unreadable,
the owners changed, an owner's three); the window from when the reads began (9.999 s kept, 10 s read); a locked answer
never kept; forgetSession drops the entry and the account's reads wait for the profile again; forgetSession during a
miss; three concurrent misses = four reads (cold and expired); a failure fails each waiter (503 x3, currentActor null,
one profile read, next reads again; removed seat 403 x3). REPINS: team L (forgetSession also drops missReads),
team P (the owner's read through accountReadsOf). Plants (10, all red): early reads used whatever account, a failed
miss kept, window from the end, forgetSession keeps the miss, a forgotten read remembered, no joining, owner ids
before the removed seat, the early reads' failure met before the profile, no early start, the old seat's answer kept.

**SP-W5 12 (pins only, the audit's two green plants on 369):** early reads that REJECT (a dropped socket) leave no
unhandled rejection: dropped after a switch, dropped behind a locked profile, and read where used (503). The member's
account's own switch unreadable (or.error) → 503 ACCOUNT_UNCHECKED, cold and with an expired entry (it was unpinned on
main too). Plants: the early member read not settled (red), the `or.error` line removed (red).
