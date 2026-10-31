# 2026-10-31 · SY1: the trending store becomes an exact, self-healing mirror of Trend Hub

**Claim (2026-10-31, an Opus agent for Fable).** New: `supabase/phase-bv-trending-mirror.sql` (for Fable to apply — not
applied), `src/lib/trending/mirror.ts`, `src/trigger/trendingMirror.ts`, `scripts/trending-mirror.mts`,
`scripts/trending-mirror-golden.mts`. Changed: `src/lib/trending/store.ts`, `shape.ts`, `types.ts`, `webhook.ts`,
`accountTypes.ts`, `reconcile.ts`, `src/app/api/trending/webhook/route.ts` (the new writers wired), `package.json` (two
scripts), `scripts/trending-store-golden.mts`, `docs/TRENDING.md`, `docs/WORKER.md`, `docs/TO_IMPLEMENT.md`, this file.
Deleted: `src/trigger/trendingAccountTypes.ts` (the 10-minute schedule, retired). No new env, no new dependency, no UI.
Brief + notes: `opus5-changes/2026-10-31-trending-mirror/`.

**Ask.** The agency's agent (Trend Hub, Adam's system): "Make Ascensus Lab an exact, self-healing mirror of Trend Hub
(read-only) … `GET /api/v1/sync` returns the COMPLETE list of what exists, with an etag per object … every hour … id missing
or etag different → refetch and overwrite; id on your side but not in the list → delete on your side; a profile whose etag
changed → refetch its library and REPLACE it … compare etags, never dates." Daniel: "we can start working on what you said."
Fable's answer: deletions are SOFT here; a per-profile `library_etag` requested; model briefs stored, no UI yet.

**Design (Fable's, settled).**
- An hourly Trigger.dev task (`trending-mirror-hourly`, `:17`, → `trending-mirror` on small-2x, 900 s, one at a time) runs
  `mirror()`: `/sync` → the trends refetched by etag (4 at a time, written with **force** — the date order not consulted) and
  the unlisted ones soft-deleted · the profiles (every field + etag; a changed etag marks the library dirty; unlisted ones
  removed, cascaded) · ≤ 10 dirty libraries a run replaced (the daily walk's own per-library code, factored out) · the
  account types · the model briefs. One `trending_sync` row (kind `mirror`) per run.
- **The 50 % guard per collection**: a list under half of what we hold live removes nothing that run.
- **A first etag never dirties a library** (the first run would dirty all 323); a changed one does; once `/sync` carries
  `library_etag` it decides — it arrived on `/sync` at ≈ 14:50Z while this was built, so it decides from the first run.
- **A failed refetch never deletes.** A malformed `/sync` aborts with nothing written. `dryRun` writes nothing at all.
- The webhook: items keep their `etag`; an `item.updated` carrying the etag we hold writes nothing; six new events —
  `profile.deleted` (cascaded), `account_type.updated / .deleted`, `model_brief.updated / .deleted`.

**Found while building.**
- **65 account types here vs 217 there:** not a filter — 152 of the agency's types (DE, IT, ES, NO, BR, empty CRM placeholders)
  carry `crm:DE:<hex>` ids; phase-bd's key is a uuid and the reader skipped any other id. phase-bv makes the key text and the
  mirror stores all 217 — **the Account types section will list five more countries** (parked note in TO_IMPLEMENT).
- The AT1 "changed" count was wrong: Postgres' jsonb reorders object keys, so every type with accounts read as changed (28
  of 65). The comparison now ignores key order.
- `source <> 'profile' and deleted_at is null` over ≈ 127 000 rows passes PostgREST's 8 s timeout; the live trends are read
  through the existing indexes (the trends index, then the source index one source at a time) — no new index.
- A stored `library_etag` must keep the walk's `/profiles` rows and the webhook (neither carries one) from dirtying on the
  profile etag — `store.libraryDirty` reads the stored one too.
- An unlisted trend that also sits in a library (`profile_handle`) is refetched before it is hidden: a 404 deletes it, a
  library answer moves it back to its library.
- The code tolerates phase-bv's absence (the webhook and the walks write without the new columns, once per process, one
  log line); the mirror records and writes nothing until it is applied. Deploy and migration in either order.

**The dry run against production** (`npm run trending:mirror -- --dry-run`, 2026-10-31 ≈ 14:56Z, read-only, phase-bv not
applied): trends 299 listed · 398 live here · 299 to fetch (no etag stored) · 99 to delete (stale, Sep 5–22, none in a
library) · profiles 323 listed (323 in /sync) · 0 new · 0 to remove · 0 dirty · library_etag decides · account types 217 ·
152 new · 0 to remove · model briefs 8 · 8 new. 4 agency GETs, 4–6 s.

**Gates.** `npx tsc --noEmit` 0 · `npm run lint` 0 errors (the touched files clean) · `npm run trending:store-golden`
189/189 (was 168: +17 f/SY1, +4 i/SY1; repinned: the AT1 delete → removed_at, a full empty answer removes nothing, the
`not-a-uuid` fixture → an unusable id, "no uuid id" → "no usable id", the sync's `deleted` → `removed`) · `npm run
trending:mirror-golden` 92/92 (new) · `trending:copy-golden` 94/94 · `trending:ui-golden` 255/255 · `mcp:read-golden`
289/289 · `wan:golden` 7/7 · `npm run build` with no Turbopack warnings block.

**For Fable.** Apply phase-bv (it also widens `trending_account_types.id` to text), push (the Action deploys the app and the
worker — the worker deploy adds `trending-mirror` + its schedule and drops `trending-account-types`), then `npm run
trending:mirror` (or wait for :17) and `npm run trending:mirror -- --verify`.
