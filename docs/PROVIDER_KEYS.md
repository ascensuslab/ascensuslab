# Provider keys — every provider on the user's own key (contract, 2026-10-30 — slice PK1)

Daniel, 2026-10-30: "cant we make runpod/atlas/openrouter all be through private keys so we can easily change these, like
any user can add their own keys" → "go". And: no app-level key, no app fallback — every cost sits with the account that
spent it. Supersedes `docs/ATLAS_KEYS.md` (the Atlas-only store of 2026-09-26, whose rules carry over per provider).

> **Stub (PK1 step A/B).** The data and the store are written; the clients, routes, UI, MCP and the retired app-spend cap
> follow in PK1 C–E and complete this file. The design is `opus5-changes/2026-10-30-provider-keys/BRIEF.md` + the plan it
> points at.

## The providers (`src/lib/providers.ts` — pure, client-safe; shared with PV1)
| id | name | serves | a key is | missing key |
|---|---|---|---|---|
| `atlas` | Atlas Cloud | video · image · audio models (the `model` node, the Playground, Wan, upscale, carousel) | an API key | 428 `no_atlas_key` |
| `openrouter` | OpenRouter | LLMs (the `llm` node, the clip analysis, the swap prompt writer, the carousel reading) | an API key | 428 `no_openrouter_key` |
| `runpod` | RunPod | the self-hosted GPU workers (the `gpu` node — the Qwen 2.1 swap) | an API key **and** an endpoint id per worker | 428 `no_runpod_key` |

Helpers: `providerOf` (an id as given → the id or null), `providerName`, `providerOfStepKind` (llm → openrouter · model →
atlas · gpu → runpod), `providerOfEndpoint` (`generations.endpoint`), `providerOfKey` (a model id: `llm:…` → openrouter ·
`worker:…` → runpod · else atlas), `providersOf(steps)` (registry order, each once), `providerOfNoKey(error)`. A new
provider = one entry + one catalog adapter + one node kind.

## Data (`supabase/phase-bs-provider-keys.sql` — NOT applied yet; Fable applies it on Daniel's "apply")
- `atlas_keys` is renamed **`provider_keys`** (phase-z3 + phase-ai's table; rows, ids, ciphertexts, RLS, grants and the
  foreign key `generations.atlas_key_id` follow the OID). New: `provider` (`atlas` · `openrouter` · `runpod`, default
  `atlas`) and `extra` (a jsonb object, default `{}`; RunPod: `{ "endpoints": { "<runpod.json worker id>": "<endpoint
  id>" } }` — never secret). One active undeleted key per **(user, provider)**: `provider_keys_one_active`.
- A transitional view `atlas_keys` (the Atlas rows; auto-updatable, security_invoker, service role only) keeps the code
  deployed before PK1 alive until the new app and worker are live; phase-bt drops it.
- RLS on, zero policies — the service role only, scoped by `user_id`. Encryption unchanged: AES-256-GCM with
  `ATLAS_KEY_SECRET` (the name stays; it decrypts every stored provider key).

## Store
- `src/lib/providerKeys.ts` (client-safe shapes): `KeySummary`, `KeyInfo` (+ `extra?` when the key carries one),
  `DeletedKey`, `KeyState`, `NO_KEYS`, `ProviderKeyExtra` + `readKeyExtra`, `ProviderKeyStates` (= `Record<ProviderId,
  KeyState>`) + `NO_PROVIDER_KEYS` + `readProviderKeyStates`, `KeyRef` / `keyRefText`, `readKeyState`, `sameKeyState`,
  `KeyBalance` (+ `usage?` / `limit?` for OpenRouter) + `readKeyBalances`. `src/lib/atlasKeys.ts` re-exports them and keeps
  `rowAtlasKey`.
- `src/lib/providerKeyStore.ts` (server): every rule of the Atlas store, per provider — `getProviderKeyStates` (one
  select, all three), `getProviderKeyState`, `listProviderKeys`, `listDeletedProviderKeys`, `getActiveProviderKey` →
  `{ id, name, last4, key }`, `getProviderKeyById`, `listProviderKeySecrets`, `getProviderKeyBalances` (Atlas today),
  `addProviderKey` (validated with the provider first: Atlas `validateAtlasKey`, OpenRouter `GET /api/v1/key`, RunPod
  `GET /v2/{endpoint}/health` — the key AND its endpoint; a RunPod key without an endpoint is refused before any call),
  `activateProviderKey`, `renameProviderKey`, `softDeleteProviderKey`, `setProviderKeyExtra`, `getRunpodAuth(db, user,
  worker)` → `{ key, endpoint, id, name, last4 }`, `missingProviderKey(db, user, providers)`. Errors
  `ProviderKeyInputError` (400 / 404 with its words) and `ProviderKeyConfigError` (the secret missing).
- `src/lib/atlasKeyStore.ts` = thin wrappers with the old names and shapes (its importers unchanged):
  `getActiveAtlasKey(db, u) = getActiveProviderKey(db, u, "atlas")`, … `AtlasKeyInputError` / `AtlasKeyConfigError` are
  the provider errors under their old names.

## Proven offline
`npm run keys:golden` (`scripts/provider-keys-golden.mts`).
