# 2026-12-07 · OP5a · A4 · An account off the agency voices gets "off", not a red 404 on every Characters load (C5)

**Ask.** The 12-07 audit (C5's second half), overnight brief section A4, on Bartolic's overnight word of 12-07. Not paid.

**What was wrong.** `GET /api/trending/voices` answered a client account (`@clients…`, the brand's client domain) with
`404 { error: "not_found" }` (RV1, "as if the route did not exist"). The Characters pages ask on every mount, so every
Characters load of such an account showed a red console error (the second timed walk counted it).

**What it does now.**
- The route answers such an account **200 `VOICES_OFF`** = `{ off: true, voices: [], as_of: null, cached: false,
  source: "off" }` (`src/lib/voice/gate.ts`), `Cache-Control: private, no-store` (a browser cache is per URL, not per
  account). The agency listing is still never read for it, and it still sees no voice (the body holds none).
- The Characters hook is unchanged: it keeps asking once per mount (a small 200, no listing read). A page-life "off"
  flag was tried and dropped on the audit's read: sign-out / sign-in never reload the page, so the flag would outlive
  the account (an owner signing in after a client account would see "No voice" until a reload).

**Proof.** `voice:golden`: the route check repinned (was the 404 line; named in the golden with the old text) + a new
check of the body, its reader, and that the hook keeps no flag. Local walk (admin through a one-time link, `next start`,
production data read-only): /characters at 1440 light, dark and 390 → `/api/trending/voices` 200 each time, **0 console
errors** (the live walk had the 404 there).

**Gates.** tsc 0 · eslint 0 on the changed files · `wan:golden` 7/7 · goldens vs a clean main worktree (44b2493):
identical last lines (voice-golden's one old failure unchanged) · `next build` clean, no Turbopack warnings.

**Files.** `src/app/api/trending/voices/route.ts`, `src/lib/voice/gate.ts`, `scripts/voice-golden.mts`.

**Migration?** None.
