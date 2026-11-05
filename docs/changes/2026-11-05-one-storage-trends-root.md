# 2026-11-05 · OS1b — the own-storage rule learns `trends/…` (a One-storage regression; Fable — BACKEND, no agent)

**Found (the features session, 16:0xZ, from Daniel's test):** since One storage (OS1, 2026-11-01) a Trending reel's media lives at
`storage.ascensuslab.com/trends/media/<id>.mp4` or `trends/profiles/<handle>/posts/<id>.mp4`; `trending/copy.ts` passes an own-host URL
through unchanged, so the Studio's clip IS that URL — and `lib/storagePath.isOwnStorageFile` accepted only `<own root>/<user id>/…` or
`trending/…` (≥ 4 segments). So `POST /api/studio/prepare` answered 400 "The clip must be one of your files on our storage" for every
Trending reel (Daniel's Prepare all: two 400s), and the measure node, trimServer and the llm node refused the same URL on a Run.

**The fix.** `SHARED_STORAGE_ROOT_2 = "trends"` beside `trending`: `trends/<…>` with ≥ 3 segments is everyone's input; every caller goes
through `isOwnStorageFile`, so Prepare, the nodes and trimServer follow. `scripts/hardening-golden.mts` pins `trends/media/abc.mp4` and
`trends/profiles/<handle>/posts/<id>.mp4` as ours and a bare `trends/<file>` as not. The worker bundles `storagePath.ts` (the measure
node), so `.github/workflows/deploy.yml`'s worker-change pattern gains `src/lib/storagePath.ts` — this push redeploys the worker.

**Gates.** tsc 0 · hardening 121 · build clean. Live check after the deploy: a Trending reel's Prepare answers 200 (Daniel's click; Fable
reads the generation / run rows).
