# 2026-11-24 — BP1 · Blueprints test page

**Ask.** Bartolic and Adam find the Studio unusable and want it to run "blueprints": a saved recipe of steps, easy to
change, each step open to its own prompt and model. Bartolic doubted it could work and asked to be convinced; the
approved proof is a small working page tried on one real Anna reel, with the current Studio left untouched.

**Decision.** A new page `/blueprints` (Create › Blueprints, marked Test). A blueprint is plain data
(`src/lib/blueprints/annaWalking.ts`: Swap → Outfit (optional) → Video, the prompts of the 90 approved Anna walking
videos). The page is a familiar generator per step: settings left with one Generate, tries right with "Use this", the
next button top right; results first on the phone. Generation reuses the Playground's one-step run, so nothing new runs
on the worker. Frame pick is manual; Neon, auto-checks and batch are left out. `docs/BLUEPRINTS.md` is the contract.

**Files.** `src/lib/blueprints/{types,annaWalking,index,model,frameServer}.ts`, `src/app/api/blueprints/frame/route.ts`,
`src/app/(app)/blueprints/page.tsx`, `src/components/blueprints/*` (page, Reel tab, step panel, tries hook, CSS),
`src/components/shell/dest.ts` (the menu entry), `scripts/blueprints-golden.mts` (new, 20 checks),
`scripts/shell-ui-golden.mts` (repinned: nine tabs, Create has three items), `docs/BLUEPRINTS.md`, `docs/CODE_MAP.md`.

**Gates.** tsc 0 · lint 0 errors · `blueprints:golden` 20/20 · `shell:golden` 147/147 (repinned) · `wan:golden` 7/7
(untouched) · build. The walk is a harness render (no production login in a cloud thread); the first real run is
Bartolic's, on one Anna reel.

**Migration?** None.
