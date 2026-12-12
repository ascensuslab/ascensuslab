# MU2 — a number range with named values reads as a select; a default the field cannot hold is dropped (2026-12-11)

_Written 2026-12-12 by the wave 4 bug read (finding 14: PR 300 shipped without its change note). The code is PR 300,
commit 783a99e, unchanged here._

**The ask (Bartolic, 12-11):** running HappyWan Prime failed with "The workflow is not valid … inputs[5].default: the
default -1 is outside 2–45".

**Cause.** Atlas' schema gives HappyWan Prime's `duration` as an integer slider 2–45 whose default is -1, named "Smart" in
`x-special-values` (`{ "-1": "Smart" }`). `normalizeSchema` kept the slider and the default -1, which the workflow check
refuses (a default outside the field's range).

**Decision.**
- `specialSelect` (`src/lib/models/schema.ts`): a stepped number range with named values outside it becomes a select,
  the named values first (Smart = -1), then every step of the range, as its sister models show it. A range of more than
  `SPECIAL_RANGE_MAX` (100) steps stays a slider without its special values.
- `defaultFits`: a number default the field cannot hold (not one of its options, or outside its range, a `oneOf` range
  included) is dropped. The form starts on its own fallback and a run that leaves the field out gets the provider's
  default, never a default the workflow refuses. An in-range default stays (Tencent's 4–15 with default 5).

**Files.** `src/lib/models/schema.ts`; pins in `scripts/models-golden.mts` (section A, three "MU2" checks);
`scripts/workflows-builtins-golden.mts` repinned: the Seedance 720p rate is read from the snapshot (the daily sync moves
it; it was pinned at $0.300456).

**Gates (PR 300).** tsc, lint, models + builtins goldens green. **Migration?** None.
