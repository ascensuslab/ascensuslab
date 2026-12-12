# SP-W5 8 · The run route's independent reads go out together (2026-12-12)

**Why.** The Trending Lightbox's price (POST /api/trending/copy-run/price → copyPrice → the run route's dry run) waited
0.32-0.58 s on the server when warm. A local probe of the dry path (copyPrice for builtin:video with a character, every
fetch timed) showed four database round trips one after another: the character check (characters select id), the saved
look (characters select id, settings), the quote pass's key read (provider_keys), then the key pre-check (provider_keys,
one per provider). From fra1 each Supabase call costs 40-100 ms (SP-W5 5's Server-Timing).

**What.** In `startRun` (src/app/api/workflows/_lib/handlers.ts), with no answer changed:
- the character check and the saved-look read start together. The look read is the user's own rows (`user_id` filter:
  an id not theirs reads nothing) and is used only after the check passed; the check's answer or failure is read first,
  so a character not the user's is still the 404, even when the look read fails;
- the key pre-check (missingKeys) starts before the price list's estimate and the quote pass, which it does not need;
  its answer is read where it was (an estimate that throws still answers first; a missing key is still 428 before any
  row, and the dry run still names it);
- both early reads are kept settled (`settled` / `valueOf`): a route that answers before reading one leaves no
  unhandled rejection.

Every run route shares `startRun` (Studio runs, the Queue, Character swap, the system runs), so each saves the same.

**Measured locally** (the probe, this container → Supabase, ~150 ms a call): the warm dry run 627-701 ms → 357-395 ms
(4 sequential reads → 2 stages). On www the expected saving is two fra1 round trips (~80-200 ms); measured after deploy.

**Pins (workflows-routes-golden, SP-W5 8, 13 checks):** the look read starts while the character check is out; the key
pre-check starts while the quote pass is out (both red on main); plus the answers as before: not the user's → 404 in the
same words (also when the look read fails), a failed check / look read / key check / estimate → the failure answer with
nothing quoted or created, a missing key → 428 before any row (and named by the dry run), a run created once with her
look, no unhandled rejection. Plants: the look read started after the check, the key check started after the quote,
the 404 skipped, valueOf swallowing an error, the look answer read before the check, either early read not settled:
each red.

## Two more pins (SP-W5 8b, the audit's read of 360)
- The key pre-check's stub answers only once the quote pass is out: "the quote pass starts before the key pre-check
  answers" goes red if the route reads that answer before the estimate (which would put the two back in series).
- A preset of another of her characters with the request naming Elena, on a body definition with no character input:
  Elena's look is read and used and Elena is the run's character (red if the look follows the preset's character).
Plants: the key answer read before the estimate, the look under the preset's character: each 1 red. 251/251.
