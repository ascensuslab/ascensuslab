# TR2 · Hide unrecoverable 404 items & fix carousel lightbox Download original

**Date:** 2026-12-06
**Reported by:** Daniel (blank tiles on `@natalielevinx` posts from `2026-10-29` onward + `"Not downloaded: every entry needs an item id and media: 'all' or 1–20 file indexes"` on carousel lightbox Download original).
**No SQL migration needed.**

## Fixes

1. **Carousel lightbox Download original (`src/components/trending/TrendingPage.tsx`):**
   - `onDownload` previously passed `it.key` directly to `download(it.key)`. For carousel slides 2+, `it.key` is `"<itemId>#<slideIndex>"` (0-based), which failed `ITEM_ID_RE` on `POST /api/trending/copy` with HTTP 400.
   - Updated `onDownload` to parse `const k = keyParts(it.key); return download(k.id, k.slide);` (matching `lbActions` and tile download).

2. **Hide permanently unrecoverable items from Trending & Profile galleries (`src/lib/trending/stored.ts`, `src/lib/trending/storeCopy.ts`):**
   - Added `VISIBLE_FILTER` (`copy_status.neq.failed,copy_attempts.lt.3,files.not.is.null`) to `trendFilters`, `library` (Profile Reels & Posts), and `meta` fallback queries.
   - Items whose upstream files permanently failed to copy (`copy_status = 'failed'`, `copy_attempts >= 3`) AND have no stored copy on our R2 (`files IS NULL`) are hidden from galleries so blank/black tiles don't clutter the feed.
   - Database rows remain untouched (`deleted_at` stays `null`, direct `get(id)` still resolves for Saved/History links); if the agency ever re-sends fresh working URLs, `planItem` resets `copy_status` to `pending`/`lazy` and `copy_attempts` to `0`, so the item reappears automatically.
   - In `storeCopy.ts`, HTTP `404` / `410` failures fast-fail straight to `copy_attempts = MAX_COPY_ATTEMPTS` (3) so permanently gone upstream files hide immediately after the first copy attempt (transient 403/429/5xx errors still retry 3 times).

## Verification

- `npm run trending:store-golden` — PASS (including TR2 section `m`)
- `npm run trending:ui-golden` — PASS (including TR2 `onDownload` check)
- `npx tsc --noEmit` — 0 errors
- `npm run lint` — 0 errors on touched files
- `npm run build` — clean production build
