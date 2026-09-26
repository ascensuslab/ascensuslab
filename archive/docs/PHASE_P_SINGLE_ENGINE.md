# Phase P — One engine: raw + turbo-LoRA on the basic sampler

Daniel, 2026-07-28 (after testing enough to settle it): turbo is removed for real (not
frozen), ClownsharK/dual is removed, grid is removed. The studio has exactly three tabs —
**Text → Img | Img → Img | Faceswap** — and no engine picker at all: raw + turbo-LoRA on
the basic KSampler IS the generation path, invisibly.

## What changed

### Studio (`src/app/page.tsx`) — net ~-600 lines
- Engine block (Model / Sampler / Passes rows) deleted; `model`/`samplerBackend` are now
  typed constants (`"raw"`/`"basic"`) so the submit + Reuse plumbing stays typed.
- Grid: tab, builder UI, preview canvas, cell handlers, layout math, types, state — all
  deleted. Mode union is `"t2i" | "i2i" | "faceswap"`.
- Dual-pass UI (stage-2 sampler/scheduler/CFG, steps split) and its state deleted;
  SigmaChart renders the single-pass curve.
- Sampler/scheduler dropdowns remain (KSampler lists only), as do steps/cfg/denoise/
  seed/resolution/LoRAs/turbo-LoRA-strength — those are the raw engine's own dials.
- Reuse of an old turbo/clown/grid row restores what transfers (prompt, seed, sampler
  settings if they exist in the KSampler lists, LoRAs, sources) onto the standard
  engine with a notice; grid rows land on t2i.

### Server
- `/api/generate`: permanent guard (replaces the Phase-N freeze flag; `src/lib/frozen.ts`
  deleted) — anything but raw + basic + t2i/i2i gets a clean 400 **before any deduct**.
  `?dryRun=1` stays open for parity tooling. The grid params-assembly branch is gone.
- `src/lib/templates.ts`: templates are basic-backend only (clown/dual values rejected
  on save and at batch create); dual fields dropped from the type.
- `/api/bulk/generate`: always submits `samplerBackend: "basic"`.

### Deliberately untouched
- `src/lib/workflow.ts` — the validated builder keeps its turbo/clown/dual/grid branches.
  They are unreachable from the product (guards above) but proven code; ripping them out
  risks the raw path for zero user-facing gain. Same for the turbo/grid workflow JSONs,
  `SAMPLER`/`CLOWN` option lists (options.ts), and dead CSS (.engine, grid styles) —
  cosmetic debt, not behavior.
- History rows from removed engines still render; only *re-arming* them is impossible.

## Verified
- Guards: turbo → 400, clown → 400, grid → 400 (exact message), raw+basic passes to auth.
- tsc 0 errors; page.tsx lint now 7 errors (all the pre-existing baseline class — one
  FEWER than before); production build clean.
- UI smoke on the test account: exactly 3 tabs, zero engine blocks / ClownsharK / Turbo
  references, and a real raw t2i through the simplified page → completed image card.
