# 2026-10-31 · RT1: Trending goes live, a Realtime ring from the webhook refreshes the open page at once

**Claim (2026-10-31, an Opus agent for Fable).** New: `src/lib/trending/liveTopic.ts` and `src/lib/trending/live.ts`. Changed:
`src/lib/trending/webhook.ts`, `src/app/api/trending/webhook/route.ts`, `src/components/trending/useTrending.ts`,
`src/lib/trending/reconcile.ts`, `scripts/trending-store-golden.mts`, `docs/TRENDING.md` (one section) and this file. No
migration, no new environment variable, no new dependency (realtime-js 2.110 is already installed). Brief and notes:
`opus5-changes/2026-10-31-trending-live/`.

**Ask.** Daniel, after the sync assessment: "Is there a reason the sync is not 100% instant?" The store already was instant
(Adam's push becomes our row in a median 3.8 s). The wait was the Trending page, which re-read every 3 minutes or on focus
(`useTrending.ts` `POLL_MS`). Daniel: "That would also mean that Ascensus Lab will show immediately what needs to be done …
Okay, then let's do it."

**Design (settled by Fable's probes).**
- **One public Supabase Realtime Broadcast topic, `trending:live`**, event `changed`, payload `{ event: "item.created" |
  "item.deleted" | "walk", at }`. The payload is a doorbell with no data: the page re-reads through its own signed-in routes,
  exactly as it does on focus. No table, no publication, no RLS.
- **The server sends over HTTP, never a socket.** `ringTrendingLive(admin, event)` in `live.ts` calls
  `admin.channel("trending:live").httpSend(…)`. It has a 3 s timeout and never throws; a failure is one log line,
  `trending live: ring failed (<why>)`.
- **When the webhook rings** (`webhook.ts`, after a successful write; the route rings in `next/server after()`, so Adam's
  200 never waits on Realtime):
  - `item.created` of an item the Trending tab shows (not `source: "profile"`, with media) whose row is new or changed;
  - `item.deleted` when a row was marked.
  - `item.updated` only when it creates the row (a trend first seen through an update — Fable's one change at review; the
    agent's build never rang on an update). The ≈ 36 000 daily updates of known rows never ring (the poll keeps covering
    them); never a library item, never `profile.updated`. At most one ring per call. A queue failure after the write still
    rings; a ring failure keeps the 200.
- **The daily walk** (`reconcile.ts`, step 8) rings once (`walk`) when it stored at least one new trend.
- **The page** (`useTrending.ts`) subscribes for the Trending feed only, never a profile's library, with one channel per page.
  - On a ring it runs the existing live merge with the 20 s gap waived, after a trailing debounce of 1.5 s.
  - The wait is capped at 6 s after a burst's first ring, so a steady stream still merges.
  - Never two merges in flight; if a reload, Load more or another merge is running, the ring waits for it and asks again.
  - The 3-minute / focus / visibility poll stays as the fallback.
- **Cost.** About 600 rings a day. Realtime counts each send and each delivery, so 10 tabs open all day come to about
  200 000 messages a month, against the Pro plan's 5 M included.
- **Why not `postgres_changes`.** It would need a publication migration and send one message per subscribed tab for each of
  the ≈ 36 000 daily updates (RLS-checked, carrying the row).

**Found while building (recorded in `docs/TRENDING.md` "Live (RT1)").**
- The merge only adds and replaces cards, and the list never answers a deleted row. So an `item.deleted` ring re-reads but
  cannot remove the card; it goes on the next reload, as before.
- A trend the walk back-fills with an `updated_at` older than the newest card on the page is not in a `since` answer.
- The likely fix for both: a quiet reload on `item.deleted` / `walk` rings. That is Fable's call, so it is not built.
- realtime-js returns the existing channel for a topic, so the hook must stay the topic's one holder.
- `removeChannel` takes a channel off the client in the same tick (phoenix closes a leaving channel locally), so a remount
  always gets a fresh channel. This was verified against the real Realtime server.

**Gates.**
- `npx tsc --noEmit`: 0.
- `npm run lint`: 0 errors. The 27 warnings are elsewhere; the touched files are clean.
- `npm run trending:store-golden`: 167/167. It was 155; there are 12 new f/RT1 checks, and 2 pins are updated: item.created
  now ends with `ring item.created`, item.deleted with `ring item.deleted`.
- `npm run trending:ui-golden`: 255/255.
- `npm run wan:golden`: 7/7.
- `npm run mcp:read-golden`: 289/289. It imports the webhook route.
- `npm run trending:copy-golden`: 94/94.
- `npm run build`: no Turbopack warnings block.

**The walk and the live proof** (headless Chrome over CDP, signed in, every non-GET `/api` call refused):
- **Why not `next dev`:** Next 16 refuses a second `next dev` in one folder while the features session's runs on 3006. The
  walk therefore ran against this slice's own production build on `next start -p 3005`.
- **The walk:** `/trending` at 1440 light, 1440 dark and 390 shows the list, with no sideways scroll, 0 console errors and
  no 4xx / 5xx.
- **The proof** rang the topic with the service-role client over HTTP:
  - One ring: the page heard it ≈ 0.2 s later and issued exactly ONE `GET /api/trending?…since=…` ≈ 1.7 s after the ring.
  - Three rings 300 ms apart: still ONE request, ≈ 1.6 s after the last ring.
  - A profile's library open (entered in-app; the page's channel left): a ring caused no request and no frame.
  - Back on the feed (in-app): the channel joined again, and one ring caused one request.
  - The exact timings are in the slice's NOTES.

**Migration?** None (no table, no publication, no env; the Realtime topic is public and needs no setup).
