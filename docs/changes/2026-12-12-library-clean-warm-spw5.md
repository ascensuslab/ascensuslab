# SP-W5 1 · The Library's Clean outfits read sits in the warm function (2026-12-12)

Wave 4 part B 1 (`/mnt/project-files/audit-1207/wave4-1212/brief.md`). Walk 5: Library cold 2.67 → 2.95 s, its last data
`GET /api/wardrobe/clean-batch/active` (1 kB) taking 1.0–1.35 s every time.

## Why
Not the database: its two reads are ≈ 4 ms (the clean runs, `pg_stat_statements` mean 4.0 ms over 1,195 calls) and
≈ 2–4 ms (the trace steps), EXPLAIN ANALYZE through the Management API. On www (12-12) the route answers in 0.3–0.4 s
when warm, and in **1.33 s after 4 quiet minutes, 1.74 s after 7** (1.69 s again at 14:12Z), while the routes without
their own config answered warm at the same moments. Vercel builds one function per route config (the deployment has 7),
and this was the only GET the Library makes on arrival with `maxDuration = 60`: its function is warmed only by that
group's few callers (`POST /api/reconcile` — which the timed walks block —, posters, the zip export), so a Library visit
after a pause pays a cold start for it alone.

## What changed
The route sets no config of its own: it builds into the project's default function with the Library's list read
(`GET /api/wardrobe`), the characters and the shell's running-runs read, at the project's default limit (300 s —
`defaultResourceConfig.functionDefaultTimeout`). The save after the answer keeps its own 50 s budget. Nothing else
changes. `POST /api/wardrobe/clean-batch` keeps its 60 s.

## Pins
`npm run warm-routes:golden` (new, 2/2; red on main): the Library's arrival GETs set no route config; the panel reads the
route and the save keeps its budget. Also seen, not changed here: four GETs pages make sit in the 30 s function
(`/api/swap/status`, `/api/trending/account-types`, `/api/trending/profiles/feed`, `/api/workflows/runs/[id]`).

All outfits (0.74 → 1.4–1.5 s) is a different read: `GET /api/wardrobe/extracted-from?pairs=1`, 0.9 s when its 60 s
cache misses — 17 outfit copies of 12-08 07:37Z have `made_from_checked = false`, so every index build scans all the
account's generations. That needs a data write (asked separately).
