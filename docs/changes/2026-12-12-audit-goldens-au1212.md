# AU1212 · Stale goldens repinned after the 12-12 audit (2026-12-12, agency agent)

**Asked (Adam, audit of 12-12 on origin/main 0c5eff25).** (A) The Models catalog sync Action has been red since 12-11
22:02Z: its gate `models:page-golden` (PG1) still wanted `.pg-main{…overflow:auto…}`, which OV1 (f2a2f34d, 12-11) made
`overflow-y:auto;overflow-x:hidden` on purpose — so new provider models stopped reaching the Playground. (B) Eight goldens
red on main because they did not follow changes made on purpose. (C) REPORT.md's head said LIVE = d44e724 (11-13) and the
RD1 line still waited on « apply » for `phase-rd1l`, found applied by OP7 on 12-07.

**Decision.** Only the TESTS were stale: each red assertion was checked against the commit and the `docs/changes/` note that
changed the code; the assertion now pins the code as it is, with a REPIN comment naming the slice. No product code changed.
One assertion shows a real (small) defect and stays red (below).

**Files.**
- `scripts/models-page-golden.mts` — PG1 `.pg-main` (OV1). 1 assertion. The sync's other gates were green (models,
  models:run, quote, search, brand, blueprints, workflows:catalog, workflows:nodes, wan).
- `scripts/hardening-golden.mts` — E: ct-export (CT1) and voice (RV) routes are gated by one area helper that opens with
  requireActiveUser (`requireCtUser` / `exportRoute`, `requireVoiceUser`), checked in the helper's own file; J: the fake
  database answers `rpc/trash_delete` (TR1's Trash) and the reply carries `trash`. 2 assertions.
- `scripts/studio-source-golden.mts` — the Library tab (SL1), TrendingSource's `character` / `active` (OP3), no drag while
  selecting (DS1), an aimed place lands anywhere (DG4). 4.
- `scripts/runs-ui-golden.mts` — the carousel's 2×2 grid branch (CB4) in the chip line and the cells. 2.
- `scripts/feed-finals-golden.mts` — Krea 2 i2i (K2, 12-06): its outline beside its recipe; it came after the FG1
  backfill (stamped from `Recipe.finals` when made, like OC1 / RS1). 2.
- `scripts/feed-ui-golden.mts` — the swap kind's shape includes `krea2` (K2). 1.
- `scripts/size-class-golden.mts` — the 12-11 catalog sync: Atlas added a 4K size per shape to Seedream 5.5 Edit
  (24 → 32 options, still billed per image; the Studio's start shape, the largest 3:4, is now 2448×3264). 5.
- `scripts/trending-ui-golden.mts` — `.tr-scroll` (OV1), the paint in the Studio while Select is on (DS1 / OP3), the tile's
  400 px preview (perf 31cda4ac). 3.
- `scripts/library-ui-golden.mts` — All outfits row (RD1k), Location path numbered + per-row × (RD4 / RD5a), Compare
  (CP1), « Delete n pictures » (DN3), Use in Studio (RD1j), no stale selection / Esc yields / All outfits' tab bar (RD1q,
  OP7, RD1k), the ghost's own CSS rules only, the window's renders (RD4 moved « Characters » above the scrolling list,
  Pictures below). 14.
- `REPORT.md` — the head's LIVE line; the RD1 line (phase-rd1l applied).

**Left red on purpose.** `trending:ui` TB2: `.tr-o-p.big.v-normal` (src/components/trending/trending.css) is still
`rgba(0,0,0,.45)` while the stats' glass `.tr-o-p` became `rgba(0,0,0,.62)` with no blur (perf 31cda4ac, 12-06): the
« Normal » multiplier badge is lighter than the views / likes badges beside it. Not changed here (product code).

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · the sync's ten gates green · the eight goldens above green except
trending:ui TB2 (350/351). Migration? No.
