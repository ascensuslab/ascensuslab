# 2026-10-30 · PK1: provider keys per user (Atlas Cloud · OpenRouter · RunPod), no app key left

**Ask.** Daniel, 2026-10-30: "cant we make runpod/atlas/openrouter all be through private keys so we can easily change
these, like any user can add their own keys" → "go". No app-level fallback: every cost sits with the account that spent it.

**Decision.** One store for every provider's key (`provider_keys`, one active per user and provider), every paid call on
the acting user's own key, the app's daily spending cap retired (nothing left on an app key). Provider names come back
quietly where the user needs them: Costs › Keys, the no-key words, Costs' per-provider split. The design is the plan's
"Slice PK1"; the contract and what was built are in `docs/PROVIDER_KEYS.md`.

**Files.**
- The data: `supabase/phase-bs-provider-keys.sql` (the rename, `provider` + `extra`, the per-provider one-active index, the
  transitional `atlas_keys` view). The registry `src/lib/providers.ts`. The store `src/lib/providerKeys.ts` +
  `providerKeyStore.ts`; `atlasKeyStore.ts` / `atlasKeys.ts` are its Atlas face.
- OpenRouter: `openrouter.ts` (the key an argument), the llm node, `wan/analyze.ts` (the key in the options only),
  `swapPrompt.ts`, `carousel/read.ts` + `start.ts`, `bulkCarouselServer.ts`, the MCP (`act`, `prompt`, `carousel`,
  `keyWords.ts`), `swapStart.ts`.
- RunPod: `runpod.ts` (the auth an argument), `runpod.json` / `runpodWorkers.ts` (no `endpointEnv`), `runpodWorkerList.ts`,
  `workflows/runpodStart.ts`, `swapStart.ts`, `swapSettle.ts`, the gpu node.
- The engine: the llm / gpu estimates on the key; the run route and `run_workflow` / `run_preset` answer 428 before any row.
  The spending cap went: `appSpend.ts` and its hooks (runner, run route, MCP, `write_video_prompt`), `estimateAppWorstUsd`,
  `worstUsd`, the worst-case LLM helpers.
- Routes `/api/account/keys` + `/api/account/key-balances` (the Atlas ones stay as aliases). The UI: `KeyMeta`,
  `ProviderKeyPanel` (was AtlasKeyPanel), Costs › Keys in three sections, `useKeyBalances`, the Run popover and the Studio
  blocking per provider, Costs' per-provider split, "· your key" where it said "· app".
- MCP key tools: `provider` + `add_key.endpoint` (still 92 tools).
- Goldens: the new `keys:golden`. Repinned: the 10 fakes on `provider_keys`, nodes, parity, builtins (the Video sha: one
  word), routes, mcp:workflows, mcp:act / read / carousel, carousel:bulk, quote, trending:copy, brand, swap:prompt, catalog
  (+ the two checks from spendcap), and the UI goldens' "· app". `spendcap:golden` is retired.
- Docs: `PROVIDER_KEYS.md` (completed), `ATLAS_KEYS.md` now points to it, `BRAND.md` (env + "then phase-bs"),
  `WORKER.md`, `.env.local.example`, `CREDITS.md`, `WORKFLOWS.md` + `MCP_CHEATSHEET.md` (H2 retired), `MCP.md`,
  `MODELS.md` §3E, `WORKFLOWS_RAW.md`, `SWAP_QWEN21.md`, `SWAP_PROMPT.md`, `BULK_*.md`, `TO_IMPLEMENT.md` (the follow-ups).

**Gates.** tsc 0 · lint 0 errors · wan 7/7 · keys 108 · every golden green except `carousel:golden` and
`studio:ui-golden` (they need `design/` files this repository does not have) · build clean. Counts:
`opus5-changes/2026-10-30-provider-keys/NOTES.md`.

**Migration?** `supabase/phase-bs-provider-keys.sql` is APPLIED on staging and PENDING on production. It must run before
this deploys: the code reads `provider_keys`. Deploy both the app and the worker (`npm run trigger:deploy`). The view
keeps the old app and worker running in between. Then remove `OPENROUTER_API_KEY`, `RUNPOD_API_KEY` and
`RUNPOD_SWAP_ENDPOINT` from Vercel and Trigger.dev. Each user saves their own keys in Costs › Keys: the agency's RunPod key
and endpoint id, an OpenRouter key and an Atlas key. Later (PK1 F): phase-bt drops the view, and the alias routes go.
