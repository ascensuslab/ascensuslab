# MH1 · Trending Hub: the filter lists held 10 minutes on the server (2026-12-14)

**Why (walk 8, 14-12 20:02-20:28Z on bb7461d7, `audit-1207/wave3/walks/walk8.md`).** Trending's cold "data in" went
from 2.43 s (walk 7) to 3.81 s. The last read in 6 of 6 loads was `GET /api/trending/meta`, the chips' lists, at 0.97 / 1.60 /
1.97 s cold (walk 7: 0.59-0.91). It was also the slowest read in 5 of 6 Trending clicks. The tiles drew at 1.95 s; the
lists came after them. The route is a `no-store` pass-through to the agency's `GET /api/v1/trending/meta` on EVERY
load, and its answer is the same for every account (the agency's key is the app's). The same /meta sits behind Aria's
`/api/trending/agency-names` (1.34-1.38 s when not held, against 0.83-0.95). The audit (20:41Z) gave a GO on one PR:
hold it and measure it, held for the shared deploy.

**What changed.**
- `lib/trending/metaHold.ts` (new) has `heldMeta(kind, read, t?)`:
  - **one hold per source kind** (only "agency" uses it), `META_HOLD_MS` = 10 min, per server instance;
  - calls that arrive while a read is in flight **share it**, so there is one upstream read per instance at a time;
  - **only a success is held**: a failure goes to every caller sharing it and is never held, so the next call reads
    again. An expired hold is never served after a failed read;
  - every answer is a copy, so a caller that changes it never changes the held lists;
  - `forgetHeldMeta` is for the golden; a read forgotten in flight is answered but not held;
  - `META_TIMING_PARTS` / `metaTimingOf` build the route's Server-Timing.
- `lib/trending/agency.ts` `meta(t?)` now goes through `heldMeta("agency", …)`. Its read is unchanged: the same GET,
  `fail()` words and `readMeta`.
- `lib/trending/stored.ts` `meta(t?)` passes `t` to the agency. Its table fallback after an agency failure stays
  **outside** the hold, so it is never held and the next load tries the agency again.
- `lib/trending/source.ts` `TrendingSource.meta(t?: MetaHoldTimings)` takes the timings optionally. The mock ignores
  them and is not held (its lists are fixed).
- `api/trending/meta/route.ts` adds **Server-Timing**: `auth` (sign-in + account), `held` (dur 1 = answered from the
  hold, 0 = not), `agency` (the wait for the agency's answer, shared or not; absent when held) and `json`. The body is
  `JSON.stringify(meta)` with `Content-Type: application/json`, byte-identical to what `NextResponse.json(meta)` sent. The
  failure answers are unchanged.
- `lib/trending/agencyNames.ts` now gets its `source.meta()` from the same hold, both ways. Its own 10-minute names hold
  and the profiles union are unchanged. Search's ⌘K tags (`lib/search/deps.ts`, its own 5-min hold) read through it too.

**The one visible effect.** A new tag, country, network, model or "added by" chip can show up to 10 minutes late.
Nothing else on the page changes.

**Checks.**
- `npm run trending:meta-hold-golden` 68/68:
  - the TTL edges: exactly 10 min is held, 10 min + 1 ms reads again;
  - every answer is its own copy, the first caller's included;
  - one hold per kind, and forget;
  - in-flight sharing, and a failure shared but never held;
  - the agency source: one GET for two calls, readMeta's answer, the failure words unchanged;
  - the stored source: the table fallback is never held, the agency's success is;
  - agencyNames through the hold, both ways, with its own TTL kept;
  - the route driven offline (fake session, fetch stub): the body and Content-Type identical to `NextResponse.json`,
    held;dur=0 then 1, the part order, the failure answer unchanged, signed out → 401;
  - wiring.
- Plants: 30/30 red.
- Unchanged: trending store 264/264, profiles 28/28, view 2435/2435, feed, ui 352/352, mirror 107/107; search 63/63;
  originals-lookup 79/79; warm-routes 8/8; wan 7/7. copy 62/65, the same 3 DM reds as on main.
- tsc 0, lint 0.

**After the deploy (helper).** Run the same walk 8 (`walks/w8/run8.sh`). Trending's meta should end within ~0.1 s of its
start on every load after the first per instance (Server-Timing `held;dur=1`). Read the `agency` part on the misses.
