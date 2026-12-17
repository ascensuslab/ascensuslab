# CX1 · The right-click menu on content — 2026-12-17

**Asked (Daniel, 12-17 03:39Z):** "a very good right-click feature on the whole Ascensus app … it should be able to save
everything, it should be able to add to Candid Photo if it detects for that model … copy that file and have it stored in
some sort of a clip … then you just go to the studio … paste that video in the studio … copy ID … open lightbox … in the
app theme, not the regular browser shit … only when clicking on content … content everywhere, exactly like we have
lightbox everywhere"; then (03:44Z) "also edit" — Edit opens the existing editor (the editors themselves are another
thread's work).

## What it does

- **Right-click on a picture or a video anywhere** (a tile of Trending, Saved, All generations, her page, History, the
  Studio's output, an open Lightbox's stage) opens the app's own menu (the popup glass of `ui/ContextMenu.tsx`, the
  Library's menu) with the file's still, its name and Picture / Video on top. Anywhere else the browser's menu stays.
- **Rows** (only those that apply): **Open** (the Lightbox; left out on its own open stage) · **Edit** (the Lightbox opens
  in its editor — our generations, as the Lightbox's own Edit) · **Put in the bar** (in the Studio) · **Copy** (to the
  clip) · **Save to…** (the folder picker: a Trending post or its slide, or our generation) · **Add to Aria's candid
  photos** (her = the character the row that made it was for, HC1's read) + **another character's candid photos…** (a list
  of the account's characters) · **Download original** · **Copy ID** (MI1's id) · **Copy link** · **Open in a new tab** ·
  **Open the original post** (Trending) or **Open its run** · **Open in the Studio** (when the row maps).
- **Select mode**: a right-click while tiles are selected leads with **Copy N selected** (and **Put N selected in the bar**
  in the Studio); Open and Edit are left out.
- **The clip**: Copy keeps what the Studio's bar takes (our file as a picture / video, a Trending post's slide or reel as
  the Studio's Trending brings it over — never the agency's file) in the browser (localStorage, every tab, 3 days,
  ≤ 40 items), replacing the clip before. The toast says « Copied 1 picture » with **Open the Studio**. In the Studio,
  **⌘V / Ctrl+V** (outside a field, no layer open) or the **Paste** button in the title row (thumbs + « 2 pictures », ×
  clears) lands the clip in the bar where each fits, as a drag would (`useBar().landAll`).
- **Never**: Shift + right-click (the browser's menu: Save image as, Inspect), a page that has its own right-click (the
  Library's picture menu, the Studio strip's select — they `preventDefault`), fields, words, avatars and icons
  (< 48 px), files on another site, a touch hold. Copy does not touch the system clipboard (Copy ID / Copy link do).

## How

- `src/components/contentMenu/contentModel.ts` (pure, `npm run content-menu:golden` 57/57): the file key of a shown
  address (no host, query, `cdn-cgi/image/<opts>/` prefix; a still → its video, a `_p.mp4` preview → its original), the
  Lightbox item's keys, the content of an item / of a lone file, the clip's shape and checks, the rows (`menuPlanOf`), the
  words (`CM_WORDS`).
- `registry.ts`: **every Lightbox registers its items** (open or not — pages keep theirs mounted) through
  `useContentSource` in `Lightbox.tsx`; a page adds its bar items (`content.barOf`: Trending's and Saved's posts → their
  TrendingDrop) and Select mode's picks (`content.picked`) — Trending, Saved and All generations do. No Lightbox holds the
  file → the file alone (our storage only; Open = the tile's own click).
- `ContentMenu.tsx` (mounted once in `shell/AppShell.tsx`): the window's `contextmenu` (bubble phase, so a page's own
  handler wins), the largest picture / video under the pointer within 6 parents, the rows' actions. Candid = `POST
  /api/characters/assets {role:"candid", copyFrom}` (CA1's route: a byte-for-byte copy into her folder, own files only).
  Save = SavePicker (Trending ids / slide, or `POST /api/saved/outputs` for our generation's row).
- `clip.ts` (the clip + the paste target), `ClipPaste.tsx` (the Studio's title row, ⌘V), `editAsk.ts` +
  `EditAskTaker.tsx` (Edit across an open: the Lightbox that opens on the file starts its editor; nobody within 2.5 s →
  « Edit is not offered on this one »).
- The bar items moved out of the Studio's sources into `studio/play/source/trending/model.ts` (`barOfItem`,
  `barOfEntry`, `barOfOutput`) so the menu shares them; `readHerFacts` exported from `useHerFacts.ts`.
- `contentMenu.css` is global (`app/(app)/layout.tsx`): the menu is on every page; the Library's `.lib-menu` styles are
  per-page and not loaded elsewhere, so the menu carries its own (`.cm-menu.ctx-menu`). The picker's `saved.css` is
  loaded on demand.

## Checks

`npx tsc --noEmit` 0 · `npm run lint` 0 errors · `wan:golden` 7/7 · `content-menu:golden` 57/57 (new) · 45 goldens the
slice touches green or with main's own reds (team 2, handoff 1, raw-done 3, draw 1, outfit 1, trending:copy 3, media:ui 2 —
the same on main) · `saved:golden` repinned twice (the Feed's Lightbox carries `content`; Saved's bar item lives in
trending/model.ts) · `npm run build` clean · walk `scripts/content-menu-walk.mts` 42/42 at 1440 dark + light and 390, 0
console errors (fake data: the real ContentMenu, Lightbox, ClipPaste and BarProvider). No migration.
