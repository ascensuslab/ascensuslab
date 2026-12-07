# 2026-12-07 · OP5b · A Native Export send is idempotent 💰

**Why (audit NE-1 / CT-3; Bartolic's overnight word of 12-07 15:32Z).** `enqueueCtNativeExport` triggered
`ct-native-export` with no idempotency key. The CRM learns about a file only when the worker finishes it (45 s to many
minutes), so a second `POST /api/ct-export` meanwhile — another tab, a teammate, the toast's Retry — encoded the file
again (paid worker time) and imported it a second time (two different "iPhone" files for one output in the CRM).

**What changed** (`src/lib/ctExport/nativeDispatch.ts`)
- Every trigger carries a GLOBAL idempotency key `ct-ne:<labId>:<sha256 of the settings that change the file>:<send|replace>`
  (country, city, device, platform, advanced, selfOverlay, removeAudio; not the model, not the person) with
  `idempotencyKeyTTL: "2h"` (the worst queue: 4 slots × 50 files of up to ≈ 3 min, 3 attempts).
- A hit (`isCached` on the handle) is answered as that run → the send says `queued`, never an error. If the reused run
  ended without the file (FAILED, CRASHED, SYSTEM_FAILURE, TIMED_OUT, EXPIRED, CANCELED, INTERRUPTED) the key is reset
  (`idempotencyKeys.reset`, global) and ONE new run is made — a Retry after a failure always runs again. A status that
  cannot be read → reused (fails toward not spending).
- A hit on a COMPLETED run (audit read, 12-07 16:22Z): the enqueue is reached only after the CRM pre-check found no
  queued / running / done copy, so a finished run there means the CRM no longer holds a live copy (its processing
  failed after the import, or the card was removed) — exactly when a person presses Retry. It is reused only when it
  finished under a minute ago (`CT_NATIVE_FRESH_DONE_MS`: the pre-check read just before the import landed) or when the
  pre-check got no answer (`crmAnswered: false`, passed by `exportOutputs`: never re-encode what the CRM may hold);
  otherwise the key is reset and the file sent again. A guard never answers « queued » when nothing is on its way.
- `EnqueueNativeExportFn` takes `{ replace }` as a second argument (the key only; the task's payload is unchanged, so a
  worker on the old version runs a new trigger as before). `exportOutputs` passes it on a CT10 replace send.
- The CRM pre-check is left as it was (a slow CRM still does not refuse sends).
- `makeEnqueueCtNativeExport(deps)` makes the trigger / status / reset injectable for the golden.

**Trigger.dev v4 docs relied on** (`docs/idempotency.mdx`, triggerdotdev/trigger.dev main; SDK 4.7.3 source checked):
- "When a run with an idempotency key **fails**, the key is automatically cleared … However, **successful** and
  **canceled** runs keep their idempotency key." — CRASHED etc. are not named, hence the reset on any unsuccessful end.
- "When triggering from backend code, the scope doesn't matter since there's no task context. All scopes effectively
  behave as global." — the key is still made with `idempotencyKeys.create(key, { scope: "global" })`, which
  `idempotencyKeys.reset(task, key, { scope: "global" })` hashes the same way (core `idempotencyKeys.js`).
- "Even with `global` scope, idempotency keys are still isolated to the specific task and environment."
- The trigger response is `{ id, isCached? }` (core `TriggerTaskResponse`).

**For the morning list (not this PR, from the audit read):** when the CRM pre-check gets no answer, every selected file
is still enqueued, and each run encodes before it finds the CRM down (three attempts each).

**NE-7, not changed:** `concurrency: { total: 4 }` with `concurrencyKey: accountId` gives no per-account share (in v4
`total` caps all keys; only `perKey` caps each key's pool, as `workflow-run` does with `{ perKey: 10, total: 20 }`).
It is one line, but today exactly one account is on the allow-list (`CT_EXPORT_ACCOUNT_IDS`), so `perKey` below 4 would
only halve that account's own throughput. Add `perKey: 2` the day a second account is allowed.

**Proof:** `ct:golden` (v), the trigger stubbed as Trigger.dev behaves: same file + settings twice → one run, the second
answered `queued`; other settings → a new run; a teammate's send of the same file → the same run; replace → a new run;
after FAILED → Retry runs again; after CANCELED / CRASHED → key reset, one new run; unreadable status → reused;
COMPLETED under a minute ago or with the CRM unasked → reused, older with the CRM asked → one new run; no worker / a throwing trigger → `{ ok: false }`. These fail on main (no key, every send a new run).
**Not provable without a paid call:** that the real Trigger.dev answers `isCached: true` for a second trigger within the
TTL — no real export tonight. After the deploy: the worker's version moved (Trigger API, read-only).

**Migration?** None. **Env?** None.
