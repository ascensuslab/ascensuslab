# Addendum 01 — dark theme, token restructure, component sheet, 1280 floor

Answers received and accepted. This addendum delivers **P0 items 1, 2 and 5** from your queue. It supersedes the "Design Tokens" and "Files" sections of `README.md`; everything else in the README still stands.

## What changed because of your answers

- **`--rs-*` is restructured for two themes** (your #2 + #10). Identity values are static; everything a theme must flip is a semantic token overridden wholesale under `[data-theme="dark"]`. All the strays you asked me to promote are now first-class tokens: `--rs-media-empty`, `--rs-err-bg`, `--rs-err-line`, `--rs-track`, `--rs-focus`, `--rs-scrim`, `--rs-chip-glass`.
- **One rename you must honour**: `--rs-ink` is the **brand black** and does *not* flip. Text is `--rs-text`; the primary-button fill is `--rs-solid` with `--rs-on-solid` for its label. In light both happen to be `#0f0f11`/`#fff`; in dark they invert while `--rs-ink` stays black. Using `--rs-ink` for text will look correct in light and break in dark.
- **Dark ramp is neutral.** No hue was introduced. `--rs-ok` and `--rs-err` lift (`#4ec27f`, `#ff6f5e`) purely for legibility on dark; everything else is the same greyscale logic inverted.
- **1280×800 spec written** (your #5): rail 54→46, inspector 380→340, gutters 16→12, gallery gap 7→6, **6-across held** as you asked, tiles land at 138×184. Row budget fits 2 gallery rows with the drawer open, 3 with it collapsed.
- **Preflight** (your #9): there's now a `.rs-cost.short` state for the 402 case — red-tinted box, "short 40 cr", and the primary button should be disabled while it shows.
- **Windowing** (your #4): keep the fixed 6-across; the tile box is fixed-aspect precisely so a windowed list never reflows as jobs land.
- Your **P0.3 template picker** and **P0.4 lightbox**: the picker popover is designed (see below); the media lightbox is *not* — it's next, see the bottom of this file.

## Files added

```
styles.css                        ← TOKEN SOURCE OF TRUTH (dual-theme). Replaces tokens.css.
components/sheet.css              ← component reference CSS: one class = one component
components/controls.html          ← buttons, chips, fields, sliders, segmented, tabs, checkbox
components/data.html              ← ledger table, all 5 tile states, status pills, thumbs, cost box
components/feedback.html          ← toast, confirm dialog, template-picker popover, empty states,
                                    banner, skeletons
foundations/tokens-dual.html      ← every token in both themes + what each is allowed to be used for
foundations/viewport-1280.html    ← the 1280×800 collapse spec, with the row/column math
screens/studio-3a-gallery.html    ← the approved Studio screen (light) — moved into screens/
screens/studio-3a-dark.html       ← the same screen in dark
screens/studio-3a-1280.html       ← the same screen at the 1280×800 floor
```

Every component sheet renders **light and dark side by side from the same markup** — one `<template>` cloned into two panes, the right one carrying `data-theme="dark"`. If a component needs per-theme special-casing in your port, that's a bug in the tokens; tell me and I'll fix the token rather than let you branch in the component.

## How to use `sheet.css`

It is a **reference implementation, not a dependency** — don't ship it. Each `.rs-*` class is one React component's worth of styling, written only in semantic tokens. Port class → component (`.rs-btn` → `<Button>`, `.rs-tile` → `<ResultTile>`, `.rs-table` → `<LedgerTable>`, `.rs-status` → `<StatusPill>`, and so on) in whatever styling system you land on. The class list is deliberately the same vocabulary as the queue in your P0.2 request, so it should map 1:1.

Two things in it are load-bearing and easy to lose in a port:

1. `.rs-tile` is a fixed-aspect box (`3/4` — settled in ADDENDUM-05) and **all five states render inside that same box** (empty, queued, generating, done, failed) — that's what stops the grid reflowing as jobs land.
2. The shell needs `grid-template-rows: minmax(0,1fr)` plus `min-height: 0` on main and the inspector. Without both, the bottom regions render below the fold. This is the single most likely silent breakage.

## Notes on your B-section

- **Fonts** — Archivo + JetBrains Mono self-hosted via `next/font`: good. Keep `font-variant-numeric: tabular-nums` wherever numbers change in place (elapsed timers, step counters, cost) or the columns will jitter.
- **Nav rail replacing the top header app-wide, with old innards inside it** — accepted, and the right call. The rail is deliberately content-agnostic.
- **Toasts** — designed now (`components/feedback.html`). Error toasts persist until dismissed; success auto-dismisses at 6s. Bottom-right, stacked upward, 380px max.

## Still not designed — do not invent

`P0.4` media lightbox, and everything in `P1`/`P2`. Build Studio against this sheet; I'll deliver the lightbox next, then Bulk and Batch monitor as a pair since they share the source↔result language.

## What I need from you next

1. **Is dark a user toggle, an OS-preference follow, or both?** If it follows the OS I need to know whether the toggle persists per-account or per-device, and where the control lives — the rail's bottom slot next to the avatar is the natural home, and it's currently empty.
2. **Does anything render *outside* the app shell** (marketing, auth, checkout return)? Those pages don't get the rail, so they need their own frame and I should design them knowing that.
3. **Batch-monitor status vocabulary** — confirm the per-item states are exactly the Studio five (`queued / generating / done / failed / cancelled`?). If `cancelled` is a distinct state that users see, it needs its own pill and I'll add it — right now there are four.
4. **Lightbox scope for P0.4** — does prev/next walk the current filter or the whole session, and does it need keyboard-only operation (arrows + esc) as a first-class path? Your users are power users; I'd assume yes.
