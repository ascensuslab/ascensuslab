# 2026-12-12 · OP11 · History's first pass waits for neither the Realtime channel's user check nor the character list

**What.** When the document's early read is waiting (`hasHistoryEarly`, a look that clears nothing: an answer started
under 10 s ago and not taken), `useHistoryRuns` asks its first pass at mount. Before, the first pass was the channel's
`afterSubscribe`, which runs only after `cachedUser()` (`/auth/v1/user`). The channel's own pass is then a **live**
re-read, once: the runs and the bar rows, and only the moving runs' children and outputs. A later (re)subscribe is a full
read, as always. Without an early read (a client navigation), nothing changes.

**Why.** After PR 332 the read left with the HTML on www and answered at 0.81 to 1.45 s, but the rows did not come
sooner (median 1.77 s against 1.78 s). The first pass was still waiting for `/auth/v1/user`, which starts after the
scripts and ended 0.2 to 0.5 s after the answer (`audit-1207/wave3/op11-early/www-1212.md`). The live pass on subscribe
also reads again what moved between the snapshot and the subscribe. Before, that waited for the 10 s poll.

**Cost.** One live re-read per cold open: direct reads of the top-level runs and the bar rows, and none of the route.
There is no second route read.

**Proof** (the real hook in Chromium, `op11-early/run3.cjs`, the channel's user check made to take 600 ms):
- With an early read waiting, the first rows came at 79 ms and there were 0 route GETs. One live pass ran at the subscribe. A run shown running in the snapshot, which finished inside the window, showed as finished at 673 ms.
- With no early read, the first rows came at 679 ms, after the check, with 1 route GET.
- Plants:
  - "The channel's pass always full" gave a second route GET.
  - "No mount pass" put the first rows back at 676 ms, and the finished run stayed shown as running.

**Pins** (`history-ui` EB7):
- `hasHistoryEarly` is true only for a fresh, untaken read, and the look clears nothing.
- The mount effect comes ahead of the channel.
- The channel's pass is live once, then full.

Plants red:
- the channel's pass always full
- the flag never reset
- no mount pass
- the look clearing the read
- the look ignoring the mark
- the look ignoring the age

**The character list from the boot.** The first pass also waits for the characters (`fetchCharacters`, `GET
/api/characters`: the rows' names and avatars), which started after the scripts. `HISTORY_EARLY_BOOT` now also starts that
GET (`lib/early/charactersEarly.ts`, `CHARACTERS_EARLY_START`). Each of the two reads is started only without its own taken
mark. `fetchCharacters` reads through `readCharacterList`, which takes the early list once, when it is under 10 s old and
a clean `{ characters: [...] }`. The taken mark is set first, whatever is there, and anything else falls back to the GET.
With nothing early, which is every other page and every client navigation, it is the same GET with the same init as
before, and the cache around it is unchanged. A character write (`write` in `characters.ts`) drops the early list before
it is sent, so a list read before a write is never used after it.

**Proof (2).**
- Built page served as `/history`, its stylesheets held 600 ms: both reads leave at 26 to 28 ms (before: 625 to 657 ms).
- Local logged-in build, document load of `/history`: 1 characters GET (the boot's, taken by fetchCharacters, no second GET) and 1 History read.
- `/studio` loaded as a document: 1 characters GET, fetchCharacters' own, as before.
- Studio to History by client navigation: 0 characters GETs (the cache) and 1 History read.
- The first row comes 35 to 40 ms after the History read's answer (lt.mjs, 3 runs). Before, it came after the later of the user check and the characters.

**Pins (2)** (EB1, EB2, EB8):
- The boot starts the two reads (same init) and never rejects either.
- Each mark stops only its own read.
- `readCharacterList`:
  - no early read: the GET alone, with the init `{ method: "GET", cache: "no-store" }`
  - a clean early answer: no GET, taken once, the mark set
  - null, the wrong shape, a rejection, 11 s old, or no time: the GET
- The wiring of `fetchCharacters` and `write`.

Plants red:
- the take ignoring the age
- no shape check
- a write keeping the early list
- the boot ignoring the characters' mark
- the mark only when something is taken
- a rejection not caught (the golden crashes)
- the boot reading another URL

**Not here.** `cachedUser` (getUser makes a network check; getClaims with the committed key verifies locally) is shared auth.
The audit has handed it to the Studio thread.
