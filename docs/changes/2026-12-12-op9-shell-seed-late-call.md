# 2026-12-12 · OP9 (ii) follow-up 2 · A shell_seed call that fails after its deadline is caught where it is made

**What** (the audit's note on #365, before the apply). `readShellOne` (src/lib/shell/shellSeed.ts) races the call
against its 1.5 s deadline. After a timeout the call is left running. If it then fails, with an error or an answer
of another shape, its rejection is now caught where the call is made: `void call.catch(() => {})`.

**Measured first.** `Promise.race` already subscribes to the call, so a late rejection was not unhandled before this
either. Checked in Node 22: a race that times out, then the call rejects → 0 `unhandledRejection` events. The line says so
explicitly instead of leaning on the race's own subscription, so a later rewrite of the race cannot bring it back.

**Pins** (`shell-seed-one` 64, was 61):
- a call that answers after the deadline with a 500, and one with another shape: null at the deadline, 0 unhandled
  rejections (a process listener counts them), only the timeout logged;
- the catch line itself.

Planted: removing the line turns the text pin red. The behaviour pin stays green then, because of the race's own
subscription above.

`within()` (the reads' bound) has the same shape: it uses `p.then(onValue, onError)`, so the rejection is always
handled. The studio_open path (OP9 (i), next PR) gets the same catch line.
