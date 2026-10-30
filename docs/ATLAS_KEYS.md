# Atlas keys — several per account, one active (contract, 2026-09-26)

> **Superseded 2026-10-30 by `docs/PROVIDER_KEYS.md` (PK1)** — one store for every provider (Atlas Cloud · OpenRouter ·
> RunPod): the table is `provider_keys` (phase-bs; its transitional `atlas_keys` view dropped by phase-bt), the store
> `src/lib/providerKeyStore.ts` (`atlasKeyStore.ts` is its Atlas face), the routes `/api/account/keys` +
> `/api/account/key-balances` (the Atlas routes below are gone — PK1 F, 2026-10-30). The rules below hold per provider.

Daniel, 2026-09-26: "keys will change regularly — add multiple Atlas keys to one account, give them
custom names, toggle which one is active inside Costs; 'this week' shows the app spend + all Atlas keys
combined; content shows which key generated it; a deleted key still shows its name and last four and
says it was deleted."

## Data (`supabase/phase-ai-atlas-keys-multi.sql`, applied 2026-09-26)
- `atlas_keys`: one row per key — `id` (pk) · `user_id` · `name` · `key_ciphertext` · `key_last4` ·
  `active` · `created_at` · `updated_at` · `deleted_at`. Exactly one active undeleted key per user
  (partial unique index `atlas_keys_one_active`). Delete = soft: `deleted_at` set, `key_ciphertext`
  blanked (`''`), name + last4 kept. The pre-existing row of each account became its active key,
  named "Atlas key".
- `generations.atlas_key_id` → the key a Wan video ran on. The row's `params.atlasKey` snapshots
  `{ id, name, last4 }` at submit, so attribution never depends on the key row.

## Server
- `src/lib/atlasKeyStore.ts`: `listAtlasKeys(db, userId)` (undeleted, by created_at; the active one
  first), `getActiveAtlasKey(db, userId)` → `{ id, name, last4, key }` or null, `addAtlasKey(db, userId,
  name, plainKey)` (validated against Atlas first — `validateAtlasKey`; the first key of an account
  becomes active; later ones are added inactive unless asked), `renameAtlasKey`, `activateAtlasKey`
  (one UPDATE clears the others, one sets — the unique index makes a race lose loudly, retry once),
  `softDeleteAtlasKey` (blank ciphertext, `deleted_at = now()`; deleting the active key activates the
  newest remaining one, or leaves none active). Names: 1–40 chars, trimmed, default "Atlas key".
- `src/app/api/account/atlas-key/route.ts` (the same path, extended — the popover and the panel use it):
  `GET` → `{ active: { id, name, last4 } | null, keys: [{ id, name, last4, active, createdAt }] }` (plus
  the legacy `set` / `last4` fields for the callers that still read them), `POST { key, name? }` → add
  (validated), `PATCH { id, name? , active?: true }` → rename / activate, `DELETE { id }` → soft delete.
  Own rows only (`user_id`), service role, `apiRoute` helpers.
- `src/lib/wanStart.ts` callers (`/api/video`, `/api/bulk/generate-wan`): the key comes from
  `getActiveAtlasKey`; no active key → 428 `no_atlas_key` as today; the generations row gets
  `atlas_key_id` + `params.atlasKey = { id, name, last4 }`. `src/lib/wan/**` wording untouched.

## UI
- **Costs › Keys** (the $ view, a new Group under the Rates box): the list — name · `····last4` ·
  active radio/toggle · rename (inline) · delete (confirm: "Videos already made with it keep saying
  '<name> ····last4 (deleted)'") · "+ Add key" (name + key; the dialog `AtlasKeyPanel` extended with a
  name field). The Account popover's key row shows the ACTIVE key's name + last4 and opens the same
  dialog for a quick add/change; the shell's `useKeyMeta()` becomes `{ active, keys }` (keep `set` /
  `last4` derived from `active` so Studio/Bulk gating code keeps working unchanged).
- **"This week" chip** (`SpendChip`, `useSpend`): app spend + Σ `params.atlasUsd` over ALL keys
  (today the chip is app-only and Wan is a separate line). Costs shows the breakdown: app · per key
  (name, ····last4, deleted marker) · total.
- **Content attribution**: History's rail and the lightbox (R13 area), the batch monitor's item
  detail, and the Costs ledger show `Key: <name> ····last4` for a Wan video (from `params.atlasKey`,
  else from the joined key row, else "unknown key"); a deleted key: `<name> ····last4 (deleted)`.
  Old rows without a snapshot: resolve through `atlas_key_id` when present, else "Atlas key ····ff37"
  from the account's single legacy key is NOT assumed — show "key not recorded".

## Not in scope
Per-key spend caps, sharing keys between accounts, rotating keys automatically.

## As built (2026-09-26, Opus 5.5 — `opus5-changes/2026-09-26-cleanup/atlas-keys-multi/`)
- **Shapes** live client-safe in `src/lib/atlasKeys.ts` (`KeySummary`, `KeyInfo`, `DeletedKey`,
  `KeyState`, `rowAtlasKey`, `keyRefText`, `readKeyState`); the store builds them. The key state
  also carries `deleted: [{ id, name, last4, deletedAt }]` — so "(deleted)" is known without a
  second read. Every write (POST / PATCH / DELETE) answers with the whole key state (POST adds
  `added`). POST also takes `activate?: true`.
- **Store** (`atlasKeyStore.ts`): as the contract, plus `getAtlasKeyState` (route + layout),
  `getAtlasKeyById` (settling) and `AtlasKeyInputError` (400 / 404 with its words). A key with
  no name gets "Atlas key" (first) / "Atlas key N". The old single-key functions
  (`getAtlasKeyForUser`, `getAtlasKeyMeta`, `setAtlasKeyForUser`, `deleteAtlasKeyForUser`) are
  gone; every caller was moved. Activation = clear-then-set, 23505 → one retry; between the two
  UPDATEs there is a few-ms window with no active key (a submit landing in it gets the 428).
- **Body-less DELETE dropped** (400 "which key?"): the dialog was migrated in the same change.
- **Settling** (`wanSettle.ts`): a prediction is polled on the key it was SUBMITTED on
  (`params.atlasKey.id`) while that key exists, else the active key. A deleted key's ciphertext
  is gone, so a video still running on a key deleted meanwhile settles only through the webhook
  (prod) — locally it waits and gives up after 2 h. Delete an old key after its videos finished.
- **Bulk**: every clip takes the key active at ITS submit — switching keys mid-batch moves the
  remaining clips to the new key (each row records its own).
- **Attribution** prefers the live key's CURRENT name (a rename shows everywhere), then the
  deleted list ("(deleted)"), then the snapshot's name + last4; no id and no snapshot → "key not
  recorded". Shown in History's rail (`Key: …`), the lightbox rail (`key` line), the batch
  monitor's clip detail (`WanItemDetail`, Status section, `Key: …`), the Costs › Content tile
  badge's tooltip, and Costs › Summary "This week".
- **Costs › Summary** right column = "This week" (app · per key · total — the chip's figure) →
  Rates ("Active key" line) → Keys (`KeysBox.tsx`, `.st-cbox.st-rates`: `.st-toggle` as the
  active radio, ✎ inline rename, ✕ delete through the global `confirm()`, "+ Add key" opens the
  shell dialog on its add form with "Make it the active key" unticked). The popover's Change
  opens it with that box ticked. No new CSS (stone.css untouched; a few inline layout styles).
- **Chip** (`SpendChip`, the popover's week line): `combinedUsd` = app + Σ `params.atlasUsd` of
  the week's completed Wan videos over all keys; its tooltip splits the two.
- **Balances** (2026-09-26, Daniel: "just convenient" — `opus5-changes/2026-09-26-cleanup/atlas-balance/`):
  Atlas's Billing Public API `GET https://api.atlascloud.ai/public/v1/balance` (Bearer + `ATLAS_UA`;
  its own `/public/v1` prefix — the `/api/v1` variants 404; free). Answer: money objects with the
  value as a string — `available`, `cash`, `bonus`, `subscription_bonus`, `frozen`
  (`{ value: "29.695968", currency: "usd" }`), plus `credit_grant` / `account` (not used).
  `getAtlasBalance(key)` (`atlas.ts`, 10 s) → `balance` = `available`, `cash`, `bonus` = bonus +
  subscription_bonus, `frozen`, `currency`; there is no separate "credits" unit (bonus is USD too).
  `GET /api/account/atlas-balance` decrypts every live key of the caller (`listAtlasKeySecrets`,
  server-only), asks Atlas in parallel, answers `{ balances: [{ id, ok, balance?, cash?, bonus?,
  frozen?, currency?, error? }] }` — ids and numbers, never a key; no server cache. Client:
  `useAtlasBalances` (one module-level read shared by both places). **Costs › Keys** shows each
  row's `available` right of ····last4 (`fmtUsd`; tooltip: available · cash · bonus / frozen when
  non-zero · read time), "—" while loading, "balance unavailable" (title = why) on failure; read
  on mount, on the header's ↻, and when a key appears without a figure. The **Account popover**'s
  key row shows the active key's balance (the same read; re-read on open only when older than 60 s).

**The connected agent (2026-10-03, docs/MCP.md "API keys"; the tools renamed 2026-10-06 — they were `list_atlas_keys` …)**: the MCP server sees and changes the keys through the same
store — `list_keys` (names, last4, active, live balances, this week's spend per key), `key_balance` (the active key +
"≈ N minutes of 480p video"), `add_key` (validated first), `rename_key`, `activate_key`, `remove_key`
(`confirm: true`; refused while a job runs on the key; removing the only key leaves generates at 428 until another is active).
Writes stop while the Agent switch is off; no answer ever carries a key. The balance route's core moved into the store as
`getAtlasKeyBalances` (the route calls it, answer unchanged).
