# Handoff: Realstagram Studio — direction 3a "Gallery"

## Overview
Realstagram is an AI image & video generation studio for people who train their own character LoRAs. This package covers the **Studio screen** — the main working surface: generation controls, a results area where images and videos stream in as they finish, a run ledger, and the pinboard.

The founder rejected the previous design outright. This is the replacement direction, chosen after four rounds of exploration. Its governing rules, in priority order:

1. **Media is the hero.** Generated renders take the most space on every screen; chrome recedes.
2. **The user is competent.** Never hide numbers to seem friendly. Steps, cfg, sampler, scheduler, denoise, seeds are a feature, not clutter.
3. **Progressive disclosure, not dumbing down.** Every parameter stays reachable in ≤1 click.
4. **No brand hue.** The renders are the only saturated thing on screen. Green and red appear *only* as job state. The primary button is ink black, never coloured.
5. **Vibe: clean, enterprise, pro.** Not playful, not glossy, not cute.

## About the design files
The files in this bundle are **design references created in HTML** — prototypes showing intended look and behaviour, **not production code to copy directly**. The task is to recreate them in the target codebase using its established patterns and libraries (React/Vue/Svelte/etc.). If no frontend environment exists yet, pick the most appropriate framework for the project and implement there.

Two specifics about the prototype that must NOT be carried into production:
- `image-slot.js` is a **mockup-only** component: a drag-and-drop placeholder so the designer/founder can drop real renders into the mock. In production these are just `<img>` elements fed by the results API. Ignore the component; keep the box geometry (aspect ratio, radius, background) it occupies.
- All copy, ids (`0412`), seeds, and timings are **realistic sample data**, not fixtures to hardcode.

## Fidelity
**High-fidelity.** Final colours, typography, spacing, radii and states. Recreate pixel-accurately using the codebase's existing libraries, then substitute real data. The design was authored at a **1440×900** viewport with `overflow:hidden` on the body — it is a fixed-height app shell where each region scrolls independently, not a scrolling page.

---

## Layout

Body is a 3-column CSS grid, full viewport height:

```
grid-template-columns: 54px | 1fr | 380px
grid-template-rows: minmax(0,1fr)
```

`minmax(0,1fr)` and `min-height:0` on the grid children are load-bearing — without them the implicit row auto-sizes to content and the bottom regions render below the fold.

### Column 1 — Nav rail (54px)
- `border-right: 1px solid var(--line)`, `padding: 11px 0`, `gap: 3px`, centred column.
- Brand mark: 26×26, radius 5, `background: var(--ink)`, white 9.5px/600 text "RS", `margin-bottom: 13px`.
- Nav items: 34×28, radius 4, mono 10px, `color: var(--faint)`. Two-letter labels: `ST` Studio, `BK` Bulk, `BT` Batch monitor, `DS` Describe, `HS` History.
  - hover: `background: var(--sunk)`, `color: var(--dim)`
  - active: `background: var(--ink)`, `color: #fff`
- Spacer (`flex:1`), then avatar 26×26 circle, `background: var(--sunk)`, `inset 0 0 0 1px var(--line)`.

### Column 2 — Main (`1fr`), a 5-row flex column
Rows top to bottom: top bar 48px · section header 34px · gallery `flex:1` · ledger drawer 214px · pinboard tray 98px.

**Top bar (48px, `padding: 0 16px`, bottom border)**
- Breadcrumb: 13px, `var(--faint)`, with the character name in `var(--ink)`/600 — "Studio **/ aria**".
- Template chip: `background: var(--sunk)`, `1px solid var(--line)`, radius 4, `padding: 4px 8px`, 12px. Contains "Template · aria v2", the trigger word in mono 10.5px `var(--dim)`, and a `▾`. Opens the template picker (quick-fill LoRA, strength, trigger, features; save/load/delete).
- Spacer, then credits "1,240 **credits**" (11.5px, value in ink/600) and a "Buy more" link.

**Section header (34px, `padding: 0 16px`)**
- `h2` 10px/600, `letter-spacing: .14em`, uppercase, `var(--faint)` — "SESSION".
- Count line, mono 10.5px `var(--faint)` — "14 results · 2 running · 3 queued".
- Right-aligned filter chips 10.5px radius 3 `padding: 3px 8px`: All / Images / Video / Failed. hover `background: var(--sunk)`; active `background: var(--ink)`, `color:#fff`.

**Gallery (`flex:1`, `padding: 0 16px 12px`)**
- `display:grid; grid-template-columns: repeat(6,1fr); gap:7px; grid-auto-rows:min-content; align-content:start`.
- **Every tile is identical** — `aspect-ratio: 3/4`, radius 4, `overflow:hidden`, `background:#ececee`. No hero tile, no masonry. This uniformity was an explicit founder requirement. 3:4 matches the 1288×1712 render default and is settled — see ADDENDUM-05.
- At 1440 this yields 6 tiles/row × 2 visible rows ≈ 155×207 each. The grid should scroll (or paginate/infinite-scroll) with newest first.
- **Hover overlay**: `linear-gradient(0deg, rgba(8,8,10,.8) 0 36%, transparent 66%)`, `opacity 0 → 1` over `.12s`, `pointer-events:none` on the scrim.
  - Meta line, mono 8.5px `rgba(255,255,255,.78)`: `0412 · 1288×1712 · 9.4s`
  - Action chips 8.5px uppercase `letter-spacing:.08em`, `background: rgba(255,255,255,.18)`, `backdrop-filter: blur(6px)`, radius 3, `padding: 3px 5px`; hover `rgba(255,255,255,.32)`. Actions: **Open · Pin · Reuse · Del**.
- **Selected tile**: `outline: 2px solid var(--ink); outline-offset: -2px`.
- **Job states rendered in the tile box** (same 3:4 geometry, so the grid never reflows as jobs land). *Note: the determinate progress bar and `17/28` step counter below were designed before we knew RunPod streams no step counts — ship the elapsed timer with the indeterminate sweep from ADDENDUM-04 instead:
  - *generating*: `background: var(--sunk)`, `inset 0 0 0 1px var(--line)`; centred mono 12px elapsed `00:08` over an 8.5px uppercase `var(--faint)` label; 2px progress bar inset 6px from left/right/bottom, track `#e2e2e6`, fill `var(--run)` (= ink).
  - *queued*: same, label "queued", no bar.
  - *failed*: `background: #fdf3f2`, `inset 0 0 0 1px #f3dcd9`; 10px `var(--err)` "failed" + 8.5px "refunded" label.

**Run ledger drawer (214px, top border, collapsible)**
- Header 32px, `padding: 0 16px`, `border-bottom: 1px solid var(--line2)`: uppercase 10px/600 `var(--faint)` "RUN LEDGER"; mono 10.5px "selected 0412"; right-side chips (bordered, radius 3, `padding: 2px 7px`) Session / All history / Reuse exact inputs; and a mono 10px "collapse ▾" button.
- Table: `border-collapse: collapse`, mono 10.5px, `font-variant-numeric: tabular-nums`.
  - `thead th`: **sticky** `top:0`, `background: var(--bg)`, 8.5px uppercase `letter-spacing:.13em` `var(--faint)`, `padding: 6px 9px`, `border-bottom: 1px solid var(--line)`. First/last cells get 16px outer padding. Numeric columns right-aligned.
  - Columns: id · prompt · size · model · sampler · steps · cfg · denoise · seed · time · cost · status · actions.
  - `tbody td`: `padding: 6px 9px`, `border-bottom: 1px solid var(--line2)`, `color: var(--dim)`, `white-space: nowrap`. Key cells (id, prompt) in `var(--ink)`. Prompt cell `max-width: 250px` + ellipsis.
  - Row hover `background: var(--sunk)`. Selected row `background: var(--sunk)` + `box-shadow: inset 2px 0 0 var(--ink)` — bound to the selected tile, both directions.
  - Status pill: 9.5px uppercase `letter-spacing:.06em` with a 5px dot of `currentColor`. done → `var(--ok)`; generating → `var(--ink)` showing `17/28`; queued → `var(--faint)`; failed → `var(--err)` "filter · refunded".
  - Actions per row, right-aligned, `gap: 7px`, `var(--faint)` → `var(--ink)` on hover: done rows `pin reuse del`; running/queued `cancel`; failed `retry del`.

**Pinboard tray (98px, top border, `background: var(--sunk)`, `padding: 0 16px`)**
- Label block 100px: uppercase 10px/600 "PINBOARD" + mono 10.5px "6 · 4 pairs".
- Horizontal strip of thumbs, `gap: 6px`, each **62×82** radius 3 with `box-shadow: 0 0 0 1px var(--line)`.
  - Paired image+video thumbs carry a bottom badge: 7px uppercase centred, `background: rgba(15,15,17,.72)`, white — "i+v". **Only render the badge when the thumb actually has an image**, otherwise it collides with the empty state.
  - Trailing dashed upload target, same 62×82, `1px dashed #d4d4d9`.
- Right side: mono 10.5px "4 pairs · 48 cr" over a button "Queue all pairs as video" (`background: var(--bg)`, `1px solid var(--line)`, radius 4, 12px, `padding: 7px 11px`; hover `border-color: #b9b9c0`).
- Behaviour: results drag *into* the tray; pins drag *out* onto any dropzone; upload-from-PC; pair a video with an image; queue all pairs at once.

### Column 3 — Inspector (380px, left border, flex column)
- **Tabs** (`padding: 0 12px`, bottom border): Compose · Engine · Detailer · Faceswap · Video. 11.5px `var(--dim)`, `padding: 14px 8px 11px`, `border-bottom: 2px solid transparent`, `margin-bottom: -1px`. Active: `var(--ink)`, weight 500, `border-color: var(--ink)`.
- **Body** scrolls (`overflow:auto`, `padding: 13px 14px`). Groups have `margin-bottom: 15px`.
  - Group header: 9.5px/600 uppercase `letter-spacing:.14em` `var(--faint)` + a `1px` `var(--line2)` rule filling the row + optional state tag (9px uppercase, `var(--ok)` on `#eef7f1`, radius 3).
  - Fields: `background: var(--field)`, `1px solid var(--line)`, radius 4, 12.5px, `padding: 6px 8px`. Focus: `border-color: var(--ink)` + `box-shadow: 0 0 0 3px #eaeaec`. Labels 11px `var(--dim)`, 4px below.
  - Prompt is a 58px non-resizable textarea; under it a mono 10.5px hint showing the template's trigger prefix and features text.
  - Segmented controls: bordered row, radius 4, cells split by 1px borders; active cell `background: var(--ink)`, `color:#fff`. Used for Mode (t2i/i2i/grid) and Model (turbo/raw).
  - Size: select of presets + two mono inputs for custom w×h.
  - **Engine** is a 3-column table — label (11.5px `var(--dim)`, 78px) · slider · numeric input (52px, mono 11px, right-aligned). Slider: 3px track `#e6e6ea`, ink fill, 10px white knob with `0 0 0 1px var(--ink)`. Rows: Steps 28, CFG 3.5, Denoise 0.55, Turbo LoRA 0.65, Char LoRA 0.85. Then Sampler + Scheduler selects (dpmpp_2m / karras) and Seed (`−1`) with a "↻ Randomize" button.
  - **Face detailer** repeats the same table nested in a `1px var(--line2)` sub-panel on `var(--field)` — its own denoise 0.40, steps 20, LoRA strength 0.70 and its own LoRA select. It must be able to differ from the main pass.
  - **Custom LoRA**: mono URL input (Hugging Face URL) with a validation hint — `✓ validated` in `var(--ok)` — and a count of active LoRAs. Multiple LoRAs supported.
- **Footer** (`padding: 11px 14px`, top border), always visible:
  - Cost preflight box: `1px solid var(--line)`, radius 4, mono 11px, two rows — "4 × 1288×1712 · turbo" / "16 cr" in ink, then "balance 1,240" / "→ 1,224" in `var(--faint)`.
  - Primary CTA: full width, `background: var(--ink)`, white, radius 4, 13.5px/600, `padding: 10px`; hover `#000`. Label "Generate 4" with a mono `⌘⏎` hint at 60% opacity. **Never coloured.**

---

## Interactions & behaviour
- **Tile ↔ ledger row selection is bidirectional**; one selection model, two views of it.
- **Studio ↔ Bulk switch instantly** — both surfaces stay mounted, no unmount/refetch.
- **Results stream in** as jobs finish: a tile is inserted at the front in its `queued` state and mutates in place through `generating` (elapsed timer + step counter) → `done` / `failed`. The box never changes size, so the grid must not reflow.
- **Job lifecycle**: queued → generating (elapsed, step n/total) → done | failed (reason + refund note). Failed refunds credits and says so.
- **Drag & drop**: results → pinboard; pinboard → any dropzone (i2i source, faceswap target, video pair); files from the OS → pinboard and → i2i source.
- **Reuse exact inputs** repopulates every generation control from a past run, including seed.
- **Cost preflight** recalculates on any change to batch size / resolution / model and blocks with a clear message when the balance is short.
- **Drawer collapse** hides the ledger and gives the height to the gallery.
- Transitions are minimal and functional: the hover overlay is `opacity .12s`. No decorative animation.

## State
- `selectedResultId` (drives tile outline + ledger row + inspector context)
- `filter` (all | images | video | failed), `ledgerScope` (session | all history)
- `drawerCollapsed`
- `jobs[]` — id, kind (image|video), prompt, template, size, model, sampler, scheduler, steps, cfg, denoise, seed, loras[], detailer{}, status, elapsed, stepCurrent/stepTotal, cost, failureReason, refunded
- `params{}` — the full generation-control set, plus `template` and the derived trigger prefix/features
- `pins[]` with pair links (image ↔ video), `credits`, `costPreflight{units, cost, balanceAfter}`
- Data needs: results stream (websocket/SSE preferred — this UI is built around live status), job submit, cancel, retry, template CRUD, LoRA URL validation, credits balance, history query.

## Design tokens
`tokens.css` in this folder is the source of truth. Values:

| Token | Value | Use |
|---|---|---|
| `--rs-bg` | `#ffffff` | page / panel surface |
| `--rs-sunk` | `#f7f7f8` | tray, hover rows, empty tiles |
| `--rs-field` | `#fcfcfd` | input fill |
| `--rs-line` | `#e4e4e7` | structural borders |
| `--rs-line-soft` | `#f0f0f2` | row dividers, group rules |
| `--rs-ink` | `#0f0f11` | text, primary button, selection |
| `--rs-dim` | `#5c5c63` | secondary text |
| `--rs-faint` | `#95959d` | labels, meta |
| `--rs-ok` | `#15733f` | done state only |
| `--rs-err` | `#bb2f26` | failed state only |
| `--rs-radius` | `4px` | everything except pills |

Also in use, worth naming as tokens when you land this: tile placeholder `#ececee`, failed tile `#fdf3f2` / border `#f3dcd9`, progress track `#e2e2e6`, focus ring `#eaeaec`, hover-scrim gradient `rgba(8,8,10,.8) → transparent`.

**Type.** Archivo (400/500/600) for UI; JetBrains Mono (400/500) with `font-variant-numeric: tabular-nums` for **every number, id, seed, dimension and status** — that mono/sans split is a core part of the look. Body 13px. Scale in use: 8.5 · 9 · 9.5 · 10 · 10.5 · 11 · 11.5 · 12 · 12.5 · 13 · 13.5px. Section headers are 10px/600 uppercase at `letter-spacing:.14em`.

**Spacing.** 3 · 4 · 6 · 7 · 8 · 9 · 10 · 11 · 13 · 14 · 16px. Gallery gap 7, page gutter 16, inspector padding 14.

**Radii.** 3 (chips, thumbs) · 4 (default) · 5 (brand mark) · 99px (avatar).

**Shadows.** Almost none — `inset 0 0 0 1px` rings and `0 0 0 1px` outlines do the work. Deliberate.

## Assets
No image or icon assets. Nav labels are two-letter monospace text, not icons — if you swap in an icon set, keep the 34×28 hit area and the mono fallback. `image-slot.js` is mockup-only (see above). Fonts come from Google Fonts; self-host in production.

## Files in this bundle
**Read `ADDENDUM-01-dark-and-components.md` after this file** — it adds the dual-theme token set, the component sheet and the 1280×800 spec, and supersedes the token/file lists below.

- `screens/studio-3a-gallery.html` — **the design**. Open in a browser at 1440×900.
- `screens/studio-3a-dark.html` · `screens/studio-3a-1280.html` — dark theme, and the 1280×800 floor.
- `styles.css` — the token set (dual-theme). Source of truth.
- `components/sheet.css` + `components/*.html` — component reference CSS and the light/dark sheets.
- `foundations/*.html` — token reference and the viewport collapse spec.
- `image-slot.js` — mockup-only dependency of the HTML; do not port.
- `reference/functional-inventory.html` — every surface and control the full app must cover. **Read this to understand scope beyond the Studio screen.**
- `reference/rejected-3b-tilemeta.html`, `reference/rejected-3c-rowledger.html` — near-miss variants, included only to show what was considered and rejected. Do not implement.

---

## Not yet designed
Studio is the only high-fidelity screen. These exist in the inventory but have no design yet — **do not invent them**; build Studio first, then ask for designs:
Bulk (up to 500 source images), Batch monitor, History, Describe, Login/signup, buy-credits flow, and empty / migration-warning / error-toast states.

## What I need back from you before you start
Answer these and I'll confirm or adjust the design — several have real design consequences:

1. **Target stack** — framework, styling approach (CSS modules / Tailwind / styled-components), and any component library already in use? If a library exists, which of its primitives should I design against (table, tabs, slider, drawer)?
2. **Is there an existing token layer** I should map onto instead of shipping `--rs-*`?
3. **Results transport** — websocket, SSE, or polling? The tile-mutates-in-place behaviour assumes push; polling changes the interaction design.
4. **Realistic batch sizes** in the gallery — tens, hundreds, thousands? Beyond a few hundred this needs virtualisation and the 6-across grid may need to become responsive.
5. **Minimum viewport** you must support. The design is authored at 1440×900 as a fixed shell; tell me the floor and I'll define how the 54/1fr/380 columns collapse.
6. **Does the ledger drawer need to be resizable** (drag the divider), or is collapse-only enough?
7. **Are seeds/params editable inline in the ledger**, or read-only with "reuse exact inputs" as the only path back? Currently designed read-only.
8. **Video pairing rules** — can any image pair with any video, or only within the same run? Affects the pinboard affordance.
9. **Credit costs** — where do the numbers come from, and can the preflight be computed client-side or does it need a server round trip per change?
10. **Dark mode** — needed now, later, or never? The palette is deliberately light-only; a dark ramp is a separate design pass, and knowing now changes how the tokens are structured.
