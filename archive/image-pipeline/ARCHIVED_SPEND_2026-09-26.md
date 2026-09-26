# Archived spend — the admin account, as of 2026-09-26 12:05 UTC

Daniel, 2026-09-26: "we only focus on Atlas Wan 3.0 now … since we archive everything, just record the
price of everything archived and write it somewhere separately — no need to show it in the app."
This is that record. Source: a read-only SQL sum over every row with `archived_at` set (the phase-ag
stamp = everything on `admin@clients.realstagram.ai` created before the cutoff). Nothing here is
shown in the app any more: the Costs page, the History tabs and the Studio feed skip archived rows.
The rows themselves and their R2 files are untouched.

## Generations (10,238 rows, 2026-07-07 → 2026-09-21)

| mode | rows | completed | credits charged | GPU seconds recorded | GPU $ at $0.00044/s | first → last |
|---|---:|---:|---:|---:|---:|---|
| i2i (Krea2 image-to-image) | 9,256 | 9,078 | 925,600 | 351,753 | $154.77 | 2026-07-12 → 2026-09-13 |
| video (SKY, retired 2026-09-24) | 487 | 443 | 487,000 | 518,531 | $228.15 | 2026-08-01 → 2026-09-21 |
| faceswap | 270 | 265 | 27,000 | 1,556 | $0.68 | 2026-07-28 → 2026-09-14 |
| t2i | 182 | 181 | 17,903 | 1,273 | $0.56 | 2026-07-07 → 2026-08-27 |
| grid | 38 | 38 | 3,800 | 0 (pre-capture) | — | 2026-07-08 → 2026-07-17 |
| video-wan (early trial) | 3 | 3 | 300 | 0 | — | 2026-07-28 |
| video-scail | 2 | 0 | 200 | 0 | — | 2026-07-28 |
| **total** | **10,238** | **10,008** | **1,461,803** | **873,113** | **$384.16** | |

- `credits charged` = Σ `params.creditCost` as frozen at submit (refunds on failure are applied to the
  balance, not to this field). At the credit anchor of $0.000264 (docs/CREDITS.md) 1,461,803 credits
  ≈ $385.92 of nominal credit value.
- `GPU $` = recorded `params.gpuSeconds` × $0.00044 (the RunPod list rate the Costs page used); rows
  from before the webhook captured `gpuSeconds` (grid, the July trials) have none — the Costs page
  estimated those at the per-mode average; they are small.
- Atlas spend on archived rows: $0 (`params.atlasUsd`), Prompt-enhance spend: $0 (`params.analysisUsd`)
  — the Wan 3.0 rows are all newer than the cutoff and stay live.

## Describes and batches
- describes: 86 rows archived, 401 credits charged (the Grok / Gemini describes; no USD recorded).
- bulk_batches: 196 archived (their generations are counted above).

## How to recompute
```sql
select coalesce(g.mode,'image') mode, count(*) rows, sum((g.params->>'creditCost')::numeric) credits,
       sum((g.params->>'gpuSeconds')::numeric) gpu_seconds
from public.generations g join auth.users u on u.id = g.user_id
where g.archived_at is not null group by 1 order by 1;
```
