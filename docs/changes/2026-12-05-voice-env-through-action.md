# 2026-12-05 — RV1 · The four voice values reach production through the deploy Action

**What.** `.github/workflows/deploy.yml`, step "Deploy (Vercel builds …)": four repository secrets of the same names —
`ELEVENLABS_API_KEY`, `CLAUDE_GATEWAY_URL`, `CLAUDE_GATEWAY_TOKEN`, `RV_PREVIEW_EMAILS` — are handed to `vercel deploy` as
`--env NAME=value`, i.e. runtime environment variables of each production deployment. A secret that is missing or empty adds
no flag: with none set, the command is exactly the one before this change. Values are never echoed.

**Why.** RV1 / RV1c (RealVoice, Her voice) are on `main` but invisible in production until these four exist on the server.
The agency agent (Adam) has no seat on the Vercel team, so it cannot set project env; Adam is a repo admin, so he stores them
as repository secrets himself. RealVoice stays gated: only the emails in `RV_PREVIEW_EMAILS` see it, client accounts never.

**Runtime only, no `--build-env`.** All four are read on the server at request time (`src/lib/voice/gate.ts` via the
`(app)` layout, which reads cookies and is dynamic; `routeGate.ts`; `sayServer.ts`; `voice-engine/*` via `voiceEnv()`);
none is read in `next.config.ts` or during static generation. Vercel's CLI docs (https://vercel.com/docs/cli/deploy):
`--env` provides environment variables "at runtime", `--build-env` to the build step.

**Precedence.** The deploy doc does not say how a deployment `--env` ranks against a project variable of the same name.
Today the project has none of the four, so there is no conflict; whoever sets them in Vercel should delete these flags.

**How to undo / the cleaner home.** Daniel / Fable set the four in the Vercel project (Production), redeploy, then delete the
step's `env:` block and the `rv` loop (and `"${rv[@]}"`); Adam may then delete the four repository secrets. Deleting the
secrets alone also turns the flags off on the next deploy.

No migration, no code change.
