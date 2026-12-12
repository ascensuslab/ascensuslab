# Wave 4 · A10 — the Voice engine's "her line" counts the voice cap for the person who pressed (2026-12-12)

**Found by:** the audit thread's read of e4e56fa..bcf60b2, finding 10 (LIKELY), reproduced here.
**Brief:** `/mnt/project-files/audit-1207/wave4-1212/brief.md` part A.10.

**What was true (VE1).** In a Voice engine run, her line is said by the app's signed step (`/api/webhooks/voice-step`
→ `voiceEngine/server.ts sayStep` → RealVoice's `sayForCharacter`). The step passed `actorId: o.userId`, the ACCOUNT.
The daily voice cap (`VOICE_DAILY_LINES`, 50 a day per person, OP5a) and the history's `by` were then the team
account's: Daniel and Adam acting on the team account shared one cap, and their lines were all filed as the account's.
Make her say, Adam's page, counts the session's person; only the engine didn't.

**Fix.** The run already records the person (`workflow_runs.started_by`, TM1; set on the live voice-engine run, checked
read-only). `ctxFor` hands it to every node as `NodeCtx.actorId` (absent when the account itself started the run). The
voice node's say op carries `actorId: ctx.actorId ?? ctx.userId`. The step route accepts it only as a uuid (the call is
signed by the worker), and `sayStep` passes `o.actorId ?? o.userId` to `sayForCharacter`. An older run with no person
counts for the account, as before.

**Pins (red on main: 3).** `workflows-worker-golden` VW (j): a run with `started_by` = a teammate → the say op names
them; a run without → the account. `voice-engine-golden` A10: sayStep passes `o.actorId ?? o.userId`; the route
accepts `actorId` only as a uuid.

**Files.** `lib/workflows/types.ts` (`WorkflowRunRow.started_by`, `NodeCtx.actorId`), `lib/workflows/rows.ts`
(ctxFor), `lib/workflows/nodes/voice.ts`, `lib/voiceEngine/stepCall.ts`, `app/api/webhooks/voice-step/route.ts`,
`lib/voiceEngine/server.ts`. Adam's Make her say / Her voice / Dubbing are not touched. **Migration?** None.
**Worker:** yes.
