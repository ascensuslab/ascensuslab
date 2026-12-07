# 2026-12-07 · OP5a · A Krea 2 run is refused before anything is paid when the RunPod key has no Krea 2 endpoint (ST-5)

**Ask.** The 12-07 audit (ST-5), overnight brief section A2, on Bartolic's overnight word of 12-07. Nothing paid was
called to build or prove this.

**What was wrong.** The run route's pre-check (`missingProviderKey`) counted a RunPod key as usable when it had ANY
endpoint, while the gpu step (`getRunpodAuth`) needs `extra.endpoints[<worker>]`. A key set up before K2 (Qwen endpoint
only) passed the pre-check, the Krea 2 run was created, its OpenRouter describe step ran and was paid, and then every
swap answered 428.

**What it does now.**
- `gpuWorkersOfRun(steps, defaultWorker, inputs, items)` (`src/lib/providers.ts`, pure): the RunPod workers the run's
  `gpu` steps use — the steps that surely run (the same `surelyRuns` as `providersOfRun`), `with.worker` as a string,
  a `{ $literal }` or `$inputs.<key>` (per item), absent = the gpu node's default (`qwen21-bfs`); a worker that comes
  from another step's output is left out (its step's own 428 still says it).
- `missingProviderKey(db, user, providers, { workers })` (`src/lib/providerKeyStore.ts`): with `workers`, the active
  RunPod key needs an endpoint for EACH (getRunpodAuth's own test). Without the option (every other caller: the bulk
  carousel, the MCP, the run sheet's client copy) exactly as before.
- The run route (`src/app/api/workflows/_lib/handlers.ts`, the one call site) passes the workers: a Krea 2 run on a
  Qwen-only key answers **428 `no_runpod_key`, `missing: ["runpod"]` before any row exists**, so no LLM step runs. The
  Studio's `startSwap` already opens the RunPod key dialog on that 428.
- The Studio's Krea 2 Generate (`krea2Blocked` + `krea2MissingKey`, `src/lib/studio/krea2Engine.ts`;
  `useKrea2Press.ts`) applies the same test to the shell's key states (`useKeyMeta`): no OpenRouter key, no RunPod key,
  or a RunPod key without a `krea2` endpoint → Generate is disabled with words ("Your RunPod key has no Krea 2 endpoint —
  add it to the key in Settings › Keys"); an Again press runs the same test, opens the key dialog and sends nothing.
  OpenRouter is always required, as on the server (the describe step has no `when`, so the route always counts it).

**Production replay (read-only, 12-07 ≈ 17:00Z).** Accounts with an active RunPod key: their endpoint NAMES vs the
workers their completed RunPod rows used in the last 14 days:

| account | endpoint names | completed runs (mode → worker) |
| --- | --- | --- |
| 561c2781 | krea2, qwen21-bfs | krea2 × 26 (krea2), swap × 4 (qwen21-bfs) |

One account holds an active RunPod key; it has both endpoints, so the new check refuses nobody who ran a worker.

**Proof without paying.** `workflows-routes-golden` K2 (new): a fake key store whose RunPod key has a `qwen21-bfs`
endpoint only — a Qwen run is asked about `[qwen21-bfs]` and runs; a Krea 2 run answers 428 `no_runpod_key`, nothing
created or woken. **On main 3a6870c both checks fail** (no workers are passed; the Krea 2 run is created). Branch:
232/232. `keys:golden` C16 (new, 114/114): `missingProviderKey` with and without workers, `gpuWorkersOfRun` on the Krea 2
definition, the Image and Video built-ins and on edge cases, `krea2MissingKey` / `krea2Blocked`.
What could NOT be proven without a paid call: none of the path is paid before the refusal; nothing left.

**Gates.** tsc 0 · eslint 0 on the changed files · `wan:golden` 7/7 · all goldens vs a clean main worktree: last lines
identical except the two suites with added checks; the four red suites that grep a touched file (character-swap,
models-page, team, workflows-nodes) have identical failing lines · `next build` clean, no Turbopack warnings · local
logged-in walk (admin through a one-time sign-in link, `next start`): Studio → Krea 2 at 1440 and 390, Generate shows
"Add a photo to recreate" (the admin's key has both endpoints), 0 console errors (only POST/PUT aborted by the walk).

**Files.** `src/lib/providers.ts`, `src/lib/providerKeyStore.ts`, `src/app/api/workflows/_lib/handlers.ts`,
`src/lib/studio/krea2Engine.ts`, `src/components/studio/play/krea2/useKrea2Press.ts`, `scripts/provider-keys-golden.mts`,
`scripts/workflows-routes-golden.mts`.

**Migration?** None.
