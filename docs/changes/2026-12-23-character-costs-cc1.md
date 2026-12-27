# CC1 · What each character costs, by month — one read-only route for the agency's CRM (2026-12-23)

**Ask (Adam, 12-23):** the CRM's new "Profit split" page takes every cost off a model's revenue; its "AI" line must fill itself
with what her pictures and videos really cost in the Lab.

**Built:** `GET /api/agency/character-costs?from=YYYY-MM&to=YYYY-MM` (both included, ≤ 24 months) — a machine route, GET only,
selects only. `src/app/api/agency/character-costs/route.ts`; the read `src/lib/costs/characterCosts.ts`.

```json
{ "ok": true, "currency": "USD", "timezone": "Europe/Paris", "from": "2026-12", "to": "2026-12", "at": "…",
  "months": { "2026-12": { "total_usd": 31.5, "characters": [{ "id": "<characters.id>", "name": "Elena", "usd": 16, "generations": 5 }],
              "unassigned": { "usd": 0.75, "generations": 1 }, "unpriced": 1 } } }
```

- **The money is Costs' own**: `costUsdOf(costRowOf(row))` (`lib/costLedger.ts`), no second rule. Counted: the account's completed,
  unarchived generations (Costs' filter; a trashed one was paid, it counts). A failed row is $0; one still running counts once it
  completes. A run the app has no price for is $0 and counted in `unpriced` (GPT Image, LatentSync …), never guessed. Not in
  it, as in Costs' ledger: language-model calls that belong to no generation, dubbing credits, the plans.
- **Her**: the row's `character_id`, else the ledger's (the params' id, the run's, a name matched to the account's characters). Costs'
  page does not read `character_id`, so this route names more rows than its By character; the month's total is the same. A
  character deleted since keeps its id. Nobody → `unassigned`.
- **The month is Paris's** (the CRM's days); Costs' page is on the viewer's clock.
- **Never a partial total**: pages are read until an empty one (a shorter clamp cannot end them), a failed page / a failed runs read /
  45 s passed / 100,000 rows → 500.
- **The key**: an `api_tokens` row whose name is EXACTLY `Machine: Character costs (CRM)` (`machineKey.COSTS_TOKEN_NAME`), an
  owner's, switched on. The table has no scope column and none was added: the name is the scope. Every other token gets 403
  `wrong_key` here; this one gets 403 from the MCP (as every machine key) and, new, from `POST /api/agency/raw-outfits`. Made by an
  owner with `POST /api/account/api-tokens { name }`; it shows in Settings › Connections on the machine keys' row and is revoked there.
  Errors: 401 `bad_token` · 403 `account_inactive` / `wrong_key` / `owners_only` / `key_off` · 400 `bad_range` · 503
  `not_set_up` · 500 `server_error`.

**Files:** the two above (new), `src/lib/mcp/machineKey.ts`, `src/lib/mcp/auth.ts` (re-export), `src/app/api/agency/raw-outfits/route.ts`
+ `src/lib/wardrobeRawIntake.ts` (the refusal), `src/middleware.ts` + `src/lib/crossSite.ts` (the machine path),
`scripts/character-costs-golden.mts` (new, `npm run character-costs:golden`), `scripts/hardening-golden.mts` (REPIN: the new machine
path), `package.json`, `docs/CODE_MAP.md`, `docs/CREDITS.md`.

**Migration?** No.

## Gates

- `tsc --noEmit`: 0 errors. `eslint` on the touched files: 0.
- `character-costs:golden` 27/27, `raw-intake:golden` 37/37, `hardening:golden` 128/128, `wan:golden` 7/7, `activity-export:golden` 43/43.
- `costs-overview:golden` also fails without this change (checked at 8b7d4f6e: env names not listed); this slice adds no env variable.
- Not run: `npm run build`, a live HTTP call (no key exists yet).
