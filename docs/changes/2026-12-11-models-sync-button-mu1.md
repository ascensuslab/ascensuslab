# MU1 — New models (the Playground): check and add new models (2026-12-11)

**Ask (Bartolic):** "a button that checks all the new models … and then add new models to the web".

**How models got in before:** the daily Action `models-sync.yml` (MS1) re-reads Atlas Cloud's public list, writes
`catalog.snapshot.json` + the curated schemas, runs the gates, commits and deploys. It had been **red every day since 11-30**:
goldens pinned to counts (the krea2 worker, a new curated chat model, the Seed Audio price, models the provider removed
still in `added.json`, AR2's ratio order, OP12's moov move). So no new model reached the app (38 waiting on 12-10, incl.
Nano Banana 3 and HappyWan). OpenRouter's list (`llm:sync`) was never automatic.

**What changed**
- The Playground's « New models » (owners; first built in Settings): "Check for new models" → `GET /api/models/updates` (both public lists vs this deploy's
  snapshots; free) lists new and gone per provider; "Add N new models" → `POST` dispatches `models-sync.yml`; the box
  re-checks every 20 s while it runs. `src/lib/models/updates.ts`, `src/components/playground/NewModels.tsx` (moved from Settings to the Playground the same day, his word).
- The Action also runs `llm:sync` and commits `llm.snapshot.json`.
- `models:sync` drops removed ids from `added.json`.
- Goldens fixed, not loosened: models:golden counts read from the files; page-golden freezes the LLM snapshot and runpod.json
  like it already froze the media snapshot; repins for K2 (nodes), AR2 (ratio), OP12 D2 (run mirrors); brand allowlist for
  the old storage host and `llm-models.ts`'s ids.

**Needs:** `GITHUB_SYNC_TOKEN` on Vercel (production) — fine-grained token, repo ascensuslab/ascensuslab, Actions read + write.
Without it the check works and Add says it needs the key.
