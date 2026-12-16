# Provider keys — every provider on the user's own key (contract + as built, 2026-10-30 — slice PK1)

Daniel, 2026-10-30: "cant we make runpod/atlas/openrouter all be through private keys so we can easily change these, like
any user can add their own keys" → "go". And: no app-level key, no app fallback — every cost sits with the account that
spent it. Supersedes `docs/ATLAS_KEYS.md` (the Atlas-only store of 2026-09-26, whose rules hold per provider). Brief, notes
and patches: `opus5-changes/2026-10-30-provider-keys/` (untracked); the one-page log: `docs/changes/2026-10-30-provider-keys.md`.

## The providers (`src/lib/providers.ts` — pure, client-safe; shared with PV1)
| id | name | serves | a key is | missing key |
|---|---|---|---|---|
| `atlas` | Atlas Cloud | video · image · audio models (the `model` node, the Playground, Wan, upscale, carousel slides) | an API key | 428 `no_atlas_key` |
| `openrouter` | OpenRouter | LLMs (the `llm` node, the clip analysis, the swap prompt writer, the carousel reading) | an API key | 428 `no_openrouter_key` |
| `runpod` | RunPod | the self-hosted GPU workers (the `gpu` node — the Qwen 2.1 swap) | an API key **and** an endpoint id per worker | 428 `no_runpod_key` |

Helpers: `providerOf`, `providerName`, `providerOfStepKind` (llm → openrouter · model → atlas · gpu → runpod),
`providerOfEndpoint` (`generations.endpoint`), `providerOfKey` (`llm:…` → openrouter · `worker:…` → runpod · else atlas),
`providersOf(steps)` (registry order, each once), `providersOfRun(steps, inputs, items)` (the steps that surely run: `when:
false` or a false `$inputs.<key>` not counted; a `when` on a step's output counted), `providerOfNoKey(error)`,
`noKeysText(missing)` ("No OpenRouter key on this account — add one in Settings › Keys." — ST1, 2026-11-05; "Costs › Keys" before,
still recognised in stored sentences) + `NO_KEYS_TEXT_RE`. A new provider =
one entry + its id in the table's check + one catalog adapter + one node kind.

## Data (`supabase/phase-bs-provider-keys.sql` — applied on staging, then on production 2026-10-30)
- `atlas_keys` renamed **`provider_keys`** (rows, ids, ciphertexts, RLS, grants and the FK `generations.atlas_key_id`
  follow the OID; `provider_keys_pkey` / `_user_id_fkey` / `_user_idx`). New: `provider` (`atlas` · `openrouter` · `runpod`,
  default `atlas`, checked) and `extra` (a jsonb object, default `{}`, checked; RunPod: `{ "endpoints": { "<runpod.json
  worker id>": "<endpoint id>" } }` — never secret). One active undeleted key per **(user, provider)**:
  `provider_keys_one_active`.
- A transitional view `atlas_keys` (the Atlas rows; auto-updatable, `security_invoker`, `with cascaded check option`,
  service role only) kept the code deployed before PK1 alive between the SQL and the deploy. **PK1 F (2026-10-30, slice
  HK1): `supabase/phase-bt-drop-atlas-keys-view.sql` drops it** — applied by Fable after the build without the alias
  routes is live; nothing in `src/`, `src/trigger/` or `scripts/` names `atlas_keys` any more.
- RLS on, zero policies — service role only, scoped by `user_id`. AES-256-GCM with `ATLAS_KEY_SECRET` (the name stays; it
  decrypts every provider's key). A missing or too-short secret throws `ProviderKeyConfigError` on a read too (503 at the
  key routes, a failed step with its words in the engine); a row stored under ANOTHER secret reads as unset (re-paste).

## Store
- `src/lib/providerKeys.ts` (client-safe): `KeySummary`, `KeyInfo` (+ `extra?` only when the key carries something),
  `DeletedKey`, `KeyState`, `NO_KEYS`, `ProviderKeyExtra` + `readKeyExtra` + `ENDPOINT_ID_RE`, `ProviderKeyStates` +
  `NO_PROVIDER_KEYS` + `readProviderKeyStates`, `KeyRef` / `keyRefText`, `readKeyState`, `sameKeyState`; balances:
  `KeyBalance` (Atlas — `balance`, `cash?`, `bonus?`, `frozen?`, `currency?`), `OpenrouterBalance` (its own shape:
  `usage`, `limit`, `remaining` — `limit` / `remaining` null on a key with no cap), `BalanceOf`, `readKeyBalances`,
  `readOpenrouterBalances`, `readProviderBalances`. `src/lib/atlasKeys.ts` re-exports them and keeps `rowAtlasKey`.
- `src/lib/providerKeyStore.ts` (server): `getProviderKeyStates` (one select, all three), `getProviderKeyState`,
  `listProviderKeys`, `listDeletedProviderKeys`, `getActiveProviderKey` → exactly `{ id, name, last4, key }`,
  `getProviderKeyById(db, user, provider, id)`, `listProviderKeySecrets`, `getProviderKeyBalances(db, user, provider)`
  (Atlas `/public/v1/balance`; OpenRouter `GET /api/v1/key`; RunPod none → `[]`), `addProviderKey(db, user, provider,
  { key, name?, activate?, extra? })` (checked with the provider first — Atlas `validateAtlasKey`, OpenRouter
  `validateOpenrouterKey` = `GET /api/v1/key`, RunPod `validateRunpodKey(key, endpoint)` = `GET /v2/{endpoint}/health`
  per endpoint, RunPod's documented health read: 401/403 "the key was refused", 404 "the key's account has no endpoint …
  — check the endpoint id"; a RunPod key without an endpoint is refused before any call, another provider's key with one
  too), `activateProviderKey`, `renameProviderKey`, `setProviderKeyExtra` (the endpoints replaced, re-checked on the stored
  key), `softDeleteProviderKey` (re-activates the newest remaining key OF THAT PROVIDER), `getRunpodAuth(db, user, worker)`
  → `{ key, endpoint, id, name, last4 }` | null, `missingProviderKey(db, user, providers)`, `KEY_SECRET_MISSING`. Errors
  `ProviderKeyInputError` (400 / 404 with its words) and `ProviderKeyConfigError`.
- `src/lib/atlasKeyStore.ts`: thin wrappers with the old names (`getActiveAtlasKey` = the store's `"atlas"`, …;
  `AtlasKeyInputError` / `AtlasKeyConfigError` are the provider errors).

## The clients and the call sites (keys explicit — no env key anywhere)
- `src/lib/openrouter.ts`: `ChatArgs.key` required (the Authorization header only; `chatBody` unchanged — the RAW request
  bytes are the same), empty → `{ status: 428, error: "no_openrouter_key" }`; `getOpenrouterKeyInfo`, `validateOpenrouterKey`.
- `src/lib/runpod.ts`: `submitJob({ key, endpoint }, …)`, `fetchStatus(key, ref)`, `cancelJob(key, ref)` (the endpoint
  rides in the job ref), `validateRunpodKey`; `apiKey / swapEndpoint / assertSwapReady / RunPodConfigError` gone;
  `runpod.json` / `runpodWorkers.ts` lost `endpointEnv`; `src/lib/workflows/runpodWorkerList.ts` lists the workers.
- The llm node → 428 `NO_LLM_KEY` / 503; `runAnalysis(…, { key })` (wan wording untouched — 7/7); the MCP's
  `write_video_prompt` / `generate_video` / `generate_image` / carousel tools resolve the key first (refusals
  `no_openrouter_key:` / `no_runpod_key:` before the guard — `src/lib/mcp/keyWords.ts`); `writeSwapPrompt({ key })`;
  `readPhoto(…, { key })`; `startCarousel` / the bulk carousel gates → 428 `{ noKey, provider }`.
- RunPod: `startRunpodJob` (the gpu node) and `startSwapJob` → `getRunpodAuth` → 428 `no_runpod_key`, the row records
  `params.providerKey { provider: "runpod", id, name, last4, endpoint }` and submits to that endpoint; the swap settle
  polls / cancels with `settleRunpodKey` (the recorded key, else the active RunPod key, else the row stays in flight and
  nothing is asked — the webhook settles from its payload). Atlas rows keep `params.atlasKey` + `atlas_key_id`.
- The engine: the `llm` and `gpu` estimates are `paidBy: "key"` ("· your key"). The run route and MCP `run_workflow` /
  `run_preset` ask `missingKeys(providersOfRun(EXPANDED steps, values, items))` after the estimate: a dry run names what
  is missing (`missing` / `missing_keys`), a run answers 428 `{ error, code, missing }` / a refusal before any row.

## Routes and UI
- `/api/account/keys`: `GET` → `{ atlas, openrouter, runpod }` (KeyState each); `POST { provider, key, name?, activate?,
  extra? }`; `PATCH { provider, id, name?, active?, extra? }`; `DELETE { provider, id }` — every write answers the states
  (POST adds `added`). `/api/account/key-balances?provider=` → `{ provider, balances }`. The Atlas-only aliases
  `/api/account/atlas-key` + `/api/account/atlas-balance` are gone (PK1 F, 2026-10-30 — HK1). The (app) layout seeds every
  provider's state.
- `shell/KeyMeta.tsx`: `meta` (Atlas — the readers that gate on the media key), `states`, `setStates`,
  `openProviderKeyDialog(provider, { add, activate })` (`openAtlasKeyDialog` / `openAddAtlasKeyDialog` its Atlas calls).
  `ui/ProviderKeyPanel.tsx` (was AtlasKeyPanel): the words per provider, RunPod's "Endpoint id · Qwen 2.1 swap" field, the
  registry's "Get a key →". Settings › API keys (`settings/KeysSection.tsx` on `/settings#keys` — on Costs until ST1, a table per provider since SR1,
  `docs/SETTINGS.md` "API keys"; a manager seat reads it only — "Only owners change keys." — the dialog shows a manager "Only the owner manages the
  account's keys."): per provider — Atlas Cloud (balance) · OpenRouter ("$x left" under a cap, "$y used" without) · RunPod (the endpoint id). `lib/useKeyBalances.ts` (per provider; `useAtlasBalances`
  wrappers).
- The Run popover blocks with "No OpenRouter key saved · add one in Settings › Keys" (`runSheetView.missingKeysOf`); the editor
  opens the missing provider's dialog on a 428; the Studio's modes refuse per provider (`studioView.STUDIO_PROVIDERS` —
  Video / Carousel: media + LLM; Image: LLM + GPU, an edit model media + LLM).

## The app's spend — retired
Nothing runs on an app key, so H2's daily cap on the app's keys is gone (`src/lib/appSpend.ts` and its hooks; the
`profiles.app_daily_cap_usd` column and the phase-aw / phase-bo SQL objects stay, unused). Costs splits the range per
provider ("$94.99 Atlas Cloud · $3.84 OpenRouter · $1.20 RunPod"; the CSV `atlas_usd, openrouter_usd, runpod_usd`); the run
view counts the LLM / GPU money on "your key"; the header chip "on your keys". The MCP keeps the token's own caps.

## The MCP
The six key tools take `provider` (absent = the media key — never named; `"openrouter"`, `"runpod"`) and `add_key` an
`endpoint`; `key_balance` reads OpenRouter's spend too. Still 92 tools. `docs/MCP.md` "API keys".

## Proven offline
`npm run keys:golden` (`scripts/provider-keys-golden.mts`, 108): the registry and the run's providers per built-in; the
shapes; the store per provider (one active per (user, provider), the validations and their words, the RunPod endpoint
rules, the encryption, the one-read states, the balances, the loud missing secret); the llm node on the user's key (the
header, 428, 503); the RunPod settle on the recorded key (K1 → K1, deleted → the active one, none → in flight, nothing
asked; the webhook needs none); the gpu node's 428; the SQL file's shape. Also `workflows:nodes` (the gpu / swap starts:
the user's endpoint and key, `params.providerKey`, 428), `workflows:routes` + `mcp:workflows` (K — the 428 before any row),
`mcp:act` / `mcp:read` / `mcp:carousel` / `carousel:bulk` (the refusals), `workflows:parity` (the LLM bodies byte for byte).

## Env
Removed: `OPENROUTER_API_KEY`, `RUNPOD_API_KEY`, `RUNPOD_SWAP_ENDPOINT` (Vercel + Trigger.dev — read nowhere). Kept:
`ATLAS_KEY_SECRET`, `RUNPOD_WEBHOOK_TOKEN`, `ATLAS_WEBHOOK_BASE_URL`.
