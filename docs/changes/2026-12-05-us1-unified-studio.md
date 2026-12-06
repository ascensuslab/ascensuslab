# US1 · Unified Studio (Image + Video merged)

**Date:** 2026-12-05
**Asked by:** Daniel ("i wanna merge video and image studio can we do that?")
**Decisions:**
1. Switch between Image and Video engines via **Image | Video tabs inside the Engine picker menu** (no extra toggle in the left bar).
2. **Unified Sessions & Tries** on the right side — one shared session list and tries strip showing both Image and Video tries together.
3. Top navigation becomes a **single plain "Studio" tab → `/studio`** (no Image/Video dropdown; `/studio/images` and `/studio/videos` redirect cleanly to `/studio` with all query parameters preserved).

**No SQL migration needed.**

## What changed

- **Navigation (`src/components/shell/dest.ts`):**
  - Replaced `Image Studio` (`/studio/images`) + `Video Studio` (`/studio/videos`) in `STRIP_TABS` with a single `Studio` (`/studio`).
  - Turned `Studio` in `STRIP_GROUPS` into a plain tab (desktop strip and phone tab bar navigate straight to `/studio`, no dropdown/sheet).
  - `destOf` maps `/studio`, `/studio/images`, `/studio/videos`, and `/studio/*` to `"studio"`.
- **Routing (`src/app/(app)/studio/page.tsx`, `images/page.tsx`, `videos/page.tsx`):**
  - `/studio` is now the Server Component rendering `<StudioPlay videoModels={videoModels} />` with all Image + Video Studio CSS imports, while still forwarding true legacy `/studio?mode=...` links via `legacyStudioHref`.
  - `/studio/images` and `/studio/videos` are instant Server Component redirects to `/studio` preserving every query param (`?open=`, `?from=`, `?engine=`, `?reels=`, `?carousel=`, `?tool=`, `?template=`, `?for=`, `?photo=`, `?model=`) and adding a `kind=image|video` hint when not already present.
- **Engine picker (`src/components/studio/play/EnginePicker.tsx`, `enginePicker.css`):**
  - Added `allowSwitch` prop (enabled by `StudioPlay`, off by default for `modelsOnly` sub-pickers like Describe & generate).
  - Renders an `Image | Video` segmented tablist at the top of the picker popup, pre-fetches both model lists & specs (cached 10m / 60m), keeps the trigger label showing `"Image engine"` / `"Video engine"`, and makes Tools directly pickable from either tab.
- **Unified Studio, Sessions & Tries (`StudioPlay.tsx`, `session.ts`, `sessions.ts`, `/api/studio/sessions`, `useSessions.ts`, `useStudioRuns.ts`):**
  - `StudioPlay` derives active `engineKind` dynamically from `draft.model` (`studioKindOf(draft.model, vids)`), keeps a single unified draft (`studio-play:v1:unified`, migrating from whichever split Studio was used last), and handles all URL hand-offs and `makeVideo` in place with zero cross-studio page redirects.
  - Switching from a video engine to an image engine drops stray video clips from `draft.pictures`; switching image → video keeps your pictures ready.
  - `/api/studio/sessions` and `listSessions` support `studio=all` (default), folding duplicate untouched earlier `"Session 1"` rows (one from old Image Studio, one from old Video Studio) into one `"Session 1"` with `mergedIds` so all prior tries from both studios appear together while preserving every renamed/custom session.
  - Removed the per-studio filter from `StudioPlay`'s tries strip so image, video, swap, carousel, describe, and tool tries all show together in the open session.

## Verification

- `npx tsc --noEmit` — 0 errors
- `npm run lint` — 0 errors
- `npm run unified-studio:golden` — PASS
- `npm run shell:golden` — PASS
- `npm run studio:keep-golden` — PASS
- `npm run character-swap:golden` — PASS
- `npm run draw:golden` — PASS
- `npm run describe:golden` — PASS
- `npm run feed:ui-golden` — PASS
- `npm run system-runs:golden` — PASS
- `npm run wan:golden` — 7/7 byte-identical
- `npm run build` — clean production build
