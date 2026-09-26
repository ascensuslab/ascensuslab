# Redesign 2026-09 — "Stone", video-first (the agents' contract)

**Source of truth for the look:** `design/design_handoff_realstagram_2026-25sep/` — `README.md`
(tokens, geometry, per-screen spec, copy, interaction rules — read it whole before coding),
`tokens.css`, `Studio Photo Stack.dc.html` (Studio › Video; props `people` 1|2, `view`
wardrobe|prompt, `wardrobe` = **d**), `App Screens.dc.html` (`screen` = characters · character ·
wardrobe · bulk · monitor · lightbox · history · costs · describe · board · account · login; `theme`
dark|light), `media/` samples. Open a prototype in Chrome (`file://…`, `support.js` beside it) to
see it move. The HTML is a reference, never shipped: recreate it with the codebase's components.
Fidelity is **final**: colours, type, radii, spacing, copy, interactions. Sample data is not.

**Source of truth for behaviour:** the existing code. Nothing about what a job is, how the prompt
is composed, what the server accepts, or how money is counted changes here — `src/lib/wan/**`
wording stays byte-identical (`npm run wan:golden` 7/7), routes keep their bodies (small additions
listed below). Read `docs/CHARACTERS_BULK_WAN.md` (incl. the Wardrobe and Props addenda) and
`design/redesign-refs/PROMPT_CONTEXT.md` for the mechanism the UI shows.

Plan of record: `/Users/daniel/.claude/plans/joyful-nibbling-kahan.md` (Fable). Decisions Daniel took
on 2026-09-25 are in §0.

## 0. Decisions (final)
1. **Clips: the limit is 14 s.** `CLIP_MAX_SECONDS = 14`. A longer clip is **auto-trimmed to its
   first 14 s** on the server (Studio on drop, Bulk at ingest) and flagged "over 14 s · trimmed";
   Studio's "Trim" re-cuts from a chosen start. The user never sees a refusal for length.
2. **Prompt editing is per job**, on the **composed** prompt: the built `promptOverride` path
   (`checkPromptOverride` in `src/lib/wan/compose.ts`, `WanPostBody.promptOverride`,
   `params.promptEdited / composedPrompt`). A hand-edited prompt ships verbatim; Gemini does **not**
   run over it; "Reset" returns to the composed prompt. The design's header copy is kept as written
   ("Prompt template · click to edit · slots fill in when you generate"), with the tooltip/hint
   "Edits apply to this video only".
3. **Describe › Send to Studio → Notes for Gemini** (`sendNotesToStudio` / `takeNotesHandoff`);
   Send to Bulk → the batch's shared notes (seed `wan.notes`).
4. **Props in Bulk**: the same `PropsGrid` as Studio, after Background in the Bulk bar; batch-wide
   (`WanBatchParams.props`, body `props` of `/api/bulk/batch-wan`).
5. Fable's inline specs: **Atlas key** lives in the Account popover ("Atlas key · saved ····1234 ·
   Change" → `AtlasKeyPanel` in a dialog); the blocked Generate/Queue reason "Save your Atlas key
   first" opens that dialog. **"Advanced"** in the run column = a `.st-pop` with Ratio (seg of
   `WAN_RATIOS`) + Seed (number, empty = random). **"Problems"** is a row of Last analysis (red).
   **Dev-mode-only screens** (Image tab body, Carousels, templates/LoRA, Bulk images/frames, signup,
   `/credits` credits mode) are not redesigned: they keep their layout and inherit Stone through the
   `--rs-*` remap. **Bulk cap** stays `MAX_WAN_CLIPS = 50`: the UI prints the real cap ("12 / 50").
   **Theme:** dark is the design target; the light values in `tokens.css` are **provisional** (the
   designer is doing light next) — keep them in ONE block (`[data-theme="light"]`) so they can be
   swapped without touching components.

## 1. Tokens and files
- **`src/app/stone.css`** (new, imported after `rs.css` in `src/app/layout.tsx`):
  1. `:root` = the identity + scale values of `tokens.css` `:root` (fonts, `--t-*`, `--lh-*`,
     `--r-*`, `--s-*`, motion) **with Stone's overrides** (`--font-ui: var(--font-figtree),
     "Figtree", system-ui, sans-serif`, `--font-num: var(--font-jbmono), "JetBrains Mono",
     ui-monospace, monospace`, `--r-xs 6 --r-sm 8 --r-md 12 --r-lg 16`, `--r-pill 999px`) and the
     **Stone dark** semantic values (`[data-skin="stone"]` block: ground/surface/…/shadow-pop), plus
     the dark job-state values (`--ok`, `--ok-soft`, `--bad`, `--bad-soft`, `--bad-tint`, `--scrim`,
     `--glass`, `--shimmer-a/b`) from the `:root, [data-theme="dark"]` block.
  2. `[data-theme="light"]` = `[data-skin="stone"][data-theme="light"]` values + the light job-state
     values. One block, provisional (§0.5).
  3. No `data-skin`, no `data-accent`, no console/contrast, no `[data-font="alt"]`.
  4. Then the `st-` layout classes (§2). Components read semantic tokens only; never a hex.
- **`src/app/rs.css`** keeps the primitives. Its two `--rs-*` semantic blocks (light `:root` and
  `[data-theme="dark"]`, plus the explicit `[data-theme="light"]` copy) are **replaced by ONE
  remap** in `:root` (theme-agnostic, since the Stone tokens already flip):
  `--rs-surface: var(--surface)` · `--rs-surface-sunk: var(--surface-2)` · `--rs-field:
  var(--surface-2)` · `--rs-line: var(--line)` · `--rs-line-soft: var(--line)` · `--rs-text:
  var(--text)` · `--rs-text-dim: var(--text-2)` · `--rs-text-faint: var(--text-3)` · `--rs-solid:
  var(--primary)` · `--rs-solid-hover: var(--primary)` · `--rs-on-solid: var(--on-primary)` ·
  `--rs-select: var(--select)` · `--rs-media-empty: var(--surface-3)` · `--rs-track:
  var(--surface-3)` · `--rs-focus: var(--focus)` · `--rs-scrim: var(--scrim)` · `--rs-ok: var(--ok)`
  · `--rs-ok-bg: var(--ok-soft)` · `--rs-err: var(--bad)` · `--rs-err-hover: var(--bad)` ·
  `--rs-on-err: #fff` · `--rs-err-bg: var(--bad-soft)` · `--rs-err-line: var(--bad-soft)` ·
  `--rs-link-underline: var(--line-strong)` · `--rs-chip-glass: var(--glass)` · `--rs-font:
  var(--font-ui)` · `--rs-font-mono: var(--font-num)` · `--rs-radius: var(--r-md)` ·
  `--rs-radius-sm: var(--r-sm)` · `--rs-radius-pill: var(--r-pill)` · `--rs-ink: var(--ink)` ·
  `--rs-paper: var(--on-ink)`; `--rs-on-scrim` stays `#f4f4f6`; the type scale `--rs-t-*` maps onto
  `--t-*` (`--rs-t-body: var(--t-md)`, `--rs-t-small`/`--rs-t-chip`: `--t-sm`, `--rs-t-cap`/
  `--rs-t-meta`/`--rs-t-tag`/`--rs-t-label`: `--t-xs`, `--rs-t-h1: var(--t-xl)`, `--rs-t-cta:
  var(--t-md)`; the micro sizes stay). The **primitives are restyled** to the design: `.rs-btn`
  = pill (46 px primary / 34 px secondary, `--primary`/`--on-primary`, ghost = `--surface-2`),
  inputs/textarea = radius 12 on `--surface-3`, 13 px, no border, focus = inset 1.5 px `--focus`;
  `.rs-seg` = pill segmented (`--surface-2` track, active `--surface-3` or `--text` on
  `--ground` for filters); chips = pills; `.rs-dialog` radius 24 on `--raised` + `--shadow-pop`;
  toasts = `--raised` radius 16; `.rs-group`/`.rs-grouphead` (used by the paused screens) = 12 px
  labels `--text-2`, no rules between groups.
- **Fonts** (`src/app/layout.tsx`): `Figtree` (400/500/600/700, variable `--font-figtree`) +
  `JetBrains_Mono` (400/500, `--font-jbmono`). Archivo and Geist are removed; `globals.css` body
  uses `var(--font-ui)`; `--font-sans`/`--font-mono` there point at the same two.
- **Theme** (`src/lib/theme.ts` + `THEME_BOOT` in layout.tsx): tri-state stays; the fallback when
  nothing is stored and `matchMedia` is unavailable becomes **dark**; `resolveTheme("system")`
  follows the OS as today. `<html>` keeps `data-theme`.

## 2. Shell and the `st-` classes (`stone.css`)
Geometry from the README "App shell": dock 60 px (inset 8, radius 20, `--surface`), main panel
`--surface` radius 20 margin 8, header 64 px, expanded dock 212 px. Fixed viewport; the page never
scrolls; each region scrolls on its own (`min-height:0` everywhere it matters).
- `.st-app` — `position:fixed; inset:0; display:flex; background:var(--ground); color:var(--text);
  font: var(--t-md)/var(--lh-body) var(--font-ui)`; `color-scheme` follows the theme.
- `.st-dock` (+ `.st-dock.open` 212 px with labels), `.st-dock-item` 40×40 radius 14, `.on` =
  `--surface-3`; `.st-logo` (the four-corner lens mark, "RS" 9 px 700; hover shows the expand icon);
  `.st-avatar` 32 px circle at the bottom.
- `.st-panel` — `flex:1; min-width:0; display:flex; flex-direction:column; position:relative;
  background:var(--surface); border-radius:20px; margin:8px; overflow:hidden`.
- `.st-head` — 64 px, padding 0 24, gap 12–14, nowrap: `.st-title` (20/700), `.st-sub` (13,
  `--text-2`, numbers in `--font-num`), `.st-crumb` (a `--text-3` link + "/"), `.st-spacer`,
  filter pills, the spend chip (`.st-spend`: **$2.05** mono 500 · "this week ·" `--text-2` · Costs
  link).
- `.st-body` — `flex:1; min-height:0; overflow:auto; padding:0 24px 24px` (Studio/Bulk use
  `padding-bottom:360px` so no tile hides under the bar; screens with a side panel use
  `padding-right:404px`).
- `.st-side` — `position:absolute; top:72px; right:16px; bottom:16px; width:360px; border-radius:22px;
  background:var(--raised); box-shadow:var(--shadow-pop); display:flex; flex-direction:column;
  overflow:hidden` (+ `.st-side-body` scrolls, `.st-side-foot` 12/18 with a top `--line`).
- `.st-bar` — `position:absolute; left:24px; right:24px; bottom:20px; height:300px; border-radius:26px;
  background:var(--raised); box-shadow:var(--shadow-pop); padding:16px 16px 16px 22px; display:flex;
  gap:20px; box-sizing:border-box`; `.st-bar-tabs` above it (pills: active `--raised` + shadow, the
  paused one `--glass` + blur, `--text-3`); `.st-bar-sep` = 1 px `--line` column; `.st-run` = 196 px
  (Bulk 210) column.
- `.st-sheet` — `position:absolute; left:24px; right:24px; top:16px; bottom:348px; border-radius:24px;
  background:var(--raised); box-shadow:var(--shadow-pop)`; header 52 px with a bottom `--line`.
- `.st-pop` — raised popover (radius 20, padding 12–14, `--raised`, `--shadow-pop`, z above the bar;
  the panels above the bar sit at `bottom:348px`).
- `.st-pill` (5/14, radius pill; `.on` = `--text` bg / `--ground` text 600; default `--surface-2`
  `--text-2`), `.st-seg` (pill track `--surface-2` padding 2, items 3/10 11 px; `.on` `--surface-3`
  600), `.st-chip` (avatar chip 2/10/2/2), `.st-tok` (token chip: `--font-num` 10 px, 0/4, radius 4,
  `--surface-3`; `.lit` = `--select`/`--on-primary`), `.st-toggle` (34×20 pill, knob 16, on =
  `--primary`), `.st-check` (14 px box radius 4, 1.5 px `--text-3`), `.st-count` (`--font-num`).
- Tiles: `.st-tile` (`position:relative; aspect-ratio:9/16; border-radius:10–12px; overflow:hidden;
  background:#000`), `.st-badge` (scrim pill 2/8, 10 px, `--font-num` for numbers), `.st-slot`
  (selected 9:16 slot, `box-shadow: inset 0 0 0 2.5px var(--select)` + the ✓ disc 18 px top-right),
  `.st-dash` (1.5 px dashed `--line-strong`, `--text-2`, centered), `.st-x` (scrim disc 22 px "✕").
- Motion: 120 ms fades; hover lift `translateY(-8px) scale(1.04)`; 1.8 s shimmer for "working"
  (`--shimmer-a/b`), 2 px progress bar. No spinners, no percentages: counts ("5 of 12").
- `.st-glass` = `background:var(--glass); backdrop-filter:blur(12px)`.
Numbers, ids, seeds, sizes, times and money are always `--font-num`.

## 3. Shell components (R0)
- `src/app/(app)/layout.tsx`: `<DevModeProvider><div class="st-app"><Dock active=…/>
  <main class="st-panel"><DevModeGate>{children}</DevModeGate></main></div></DevModeProvider>`.
  Pages no longer render `<main class="rs-main">` / `<aside class="rs-inspector">`; until a page is
  rebuilt (R1–R4) it renders its old body inside the panel and its old aside through
  `<SidePanel>` (R0 does that mechanical change on every page so the tree keeps working).
- `src/components/rail/Dock.tsx` (replaces `RailShell.tsx`; `destOf()` in the layout stays): order
  **Studio · Characters · Bulk · Batch monitor · Board · Describe · History** (+ Carousels after
  Board, dev mode only); icons = the README's SVG paths (19 px, stroke 1.7) — keep the existing
  `batchHref` logic for "Batch monitor"; the logo swaps to an expand icon on hover, click toggles
  `.open` (label next to each icon, a collapse button next to "Realstagram"), persisted in
  `localStorage["rs.dock"]`; avatar (initial) opens `AccountPopover`.
- `src/components/rail/AccountPopover.tsx` (`.st-pop`, left 78 bottom 18, width 280): name, email,
  "This week $x" (`useSpend`), theme seg System/Light/Dark (`useTheme`), **Dev mode** switch
  (`useDevMode`, only when allow-listed), **Atlas key** row ("Atlas key · saved ····1234 · Change" /
  "Atlas key · not saved · Add") → `AtlasKeyPanel` in a `.rs-dialog`; `--line`; Costs; Sign out.
  Export `openAtlasKeyDialog()` (a tiny event bus like `shell-tabs.ts`) so a blocked Generate can
  open it. `KeyMeta` is fetched once here and shared through a small context so Studio/Bulk read
  it (they currently each fetch `/api/carousels/key`; keep their fetch as fallback).
- `src/components/ui/SidePanel.tsx`: `.st-side` with optional `title`/`foot`.
- `src/components/costs/SpendChip.tsx`: Stone markup (`.st-spend`).
- Login/signup (`src/app/login/page.tsx`, `signup/page.tsx`, `components/auth/AuthChrome.tsx`,
  `.rs-auth*` rules): the design's login — grayscale wall (`flex:1.6`, `filter:grayscale(1)`,
  ≈62 % of the width; the colour spot is gone), 340 px form column centred in the rest: lens mark
  44 px, "Log in" 28/700, "Welcome back." `--text-2`, labels 12 px `--text-2`, inputs 44 px radius
  14 `--surface-2`, Log in pill 46 px `--primary`, "Invite-only. Accounts are set up by your admin."
  12 px `--text-3` centred. Signup gets the same chrome.
- `/next/stone` (`src/app/next/stone/page.tsx`, dev page, replaces `/next/sheet`): the bar kit and
  every primitive with sample data (the handoff's `media/` files may be referenced by absolute
  `file://`? no — copy nothing into `public/`; use solid placeholders) — **removed 2026-09-26**
  (cleanup); the kit's components stay under src/components.

## 4. Shared bar kit (`src/components/bar/`, R0; used by R1 Studio and R2 Bulk)
Pure, props-driven, no fetches, no store imports. Sizes from `Studio Photo Stack.dc.html` layout d.
- `RunColumn` — `{ resolution, onResolution, length: {mode:"auto"|"custom", auto:number,
  value:number, onChange}, cost: string, costNote: string, advanced?: ReactNode, gearOn?, onGear?,
  primary: {label, shortcut:"⌘⏎", onClick, blocked?: string} }`. Resolution = 3 cells radius 10
  (`.on` `--select`/`--on-primary` 700); Length = "Auto · 0:09" cell + "Custom" cell (custom shows a
  number input 2–30 in place); "Advanced" underlined link (opens the popover the parent passes);
  cost: 20 px `--font-num` 500 + 11 px `--text-2` note; gear disc 46 px (on = `--select`) and the
  primary pill 46 px. **Blocked = the verb stays, the reason under it** (11 px `--text-2`), the pill
  dimmed (`opacity:.45`), no `disabled` attribute swallowing the tooltip.
- `PropsGrid` — `{ props: {url, label, token, uploading?}[], max: 6, onAdd(files), onRemove(i),
  onHover(i|null) }`: "Props" 13/700 + "n of 6" mono `--text-3`; 3×2 grid gap 5 radius 10; each tile
  = picture (cover, white bg) + `.st-tok` bottom-left + `.st-x` top-right + `title=label`; dashed
  "+" tile (18 px) when n < 6; hint "Mention it in your notes to use it." (10 px `--text-3`). The
  **label dialog** (`PropLabelDialog`): on add, one dialog per file — thumbnail, "Give the reference
  a short label, e.g. 'the red Porsche'" input (1–120 chars, one line, no `@`; error text exactly
  that), Add / Cancel; the token is shown only once the upload finished.
- `OutfitRow` — `{ who?: {name, avatar}[] + active + onWho (2+ people), slot: item|null,
  onClear, folders: {path, n}[], folder, onFolder, items: WardrobeItem[], selectedId, defaultId,
  onPick, onSearch(q), onAll, onHover }`: 96 px selected slot (radius 14, ring; dashed "Use the
  clip's outfit" when null with the play-in-frame icon) · `FolderChip` (24 px pill `--surface-3`,
  folder icon, name 600, ▾; opens a searchable list of every folder with counts + "Recent" first
  (localStorage `rs.wardrobe.recent`, last 5); must scale to 100+ — a plain scrolled list with a
  search input, no virtualization) · search disc (24 px; toggles an input that filters items across
  ALL folders by name/folder) · "All" link · one row, `grid-auto-flow:column`, 3 visible
  (`calc((100% - 10px)/3)`), 9:16, scroll-snap, ✓ ring on the selected, "★ default" scrim badge.
- `BackgroundRow` — 88 px slot + a 2-cell column ("Keep clip's" `--surface-3`, ring when none;
  "+ Upload" dashed) + hover peek; `{ slot, onPick, onClear, onUpload, onHover }`.
- `GeminiToggle` — the Bulk card variant (title, sub with "≈ $0.01 a clip", `.st-toggle`) and the
  sheet variant (row "Gemini" · "≈ $0.01 · app" · toggle + the explanation sentence from the
  README).
- `Peek` — the hover preview above the bar (`.st-pop`, `pointer-events:none`, title + sub + the
  picture contain-on-white at the given w/h; x from the hovered element's left).
- `TokenChip`, `PromptText` — `PromptText({ text, marks: {gemini: string[], user: string},
  litTokens: string[], editable, onChange, onReset, onCopy, count })`: reading mode renders the
  text with `@Video1`/`@ImageN` as `.st-tok` (lit ones `.lit`), every string in `marks.gemini`
  underlined dotted (`border-bottom:1.5px dotted var(--text-2)`, `--text`), the user's extra
  instruction tinted (`--primary-soft`), section heads ("Task:", "References:", …, the lines that
  end with ":" at a paragraph start) 600 `--text`; click → a `<textarea>` with the same text
  (13 px, lh 1.65–1.7, `--surface-2`, radius 12–14, no border, focus ring); the header shows the
  count "4,812 / 20,000" (mono 11 `--text-3`), "Reset", "Copy" links; when `text !== composed`
  a "hand-edited · this video only" marker (11 px `--text-2`). Marks are cosmetic (substring
  search on the composed text; a hand-edited text renders plain).
- `ClipCard`, `PersonCard` (stack cards with the gradient, role badge, name ▾) and `StackLayout`
  (positions for 1/2/3 people from the prototype: solo `{x:128,y:40,r:3}` 150×200; duo `{134,6,4}`
  and `{200,112,-3}` 112×150; three = duo + `{60,150,2}` 112×150; add-card at `{286,44}` /
  `{258,10}`).

## 5. Per-screen ownership and behaviour (R1–R4)
Each slice follows the README section for its screen + the prototype, and the plan's per-screen
paragraph. Behaviour hooks to reuse (never re-implement): `useWanVideo` (Studio state),
`useStudioState` (`queueVideo`, `applyReuse`, jobs feed), `useBulkStaging` + `wanStagingIssues` +
`wanBatchBody`, `useBatchEngine` / `EngineCore` (`retryLoop`, cancel, zip), `useJobsFeed`,
`useGenHistory`/`useBatchHistory`/`useDescHistory`, `useSpend`/`useSpendLedger`, `useWardrobe`,
`characters.ts` fetchers, `MediaLightbox`, `confirm()`, `toast()`, `uploadFile()`, `thumb.ts`.
- **R1 Studio** owns `src/components/studio/**` (+ reads `handoff.ts`). Adds to `useWanVideo`:
  `props` (`SlotPath {kind:"prop", i}`, in `inputSig`, `cleanJob` carries `props`, draft
  `DRAFT_VERSION` 3 with a tolerant read of 2, Reuse restores from `params.job.props`),
  `promptOverride`/`promptBase` (draft; `queue()` sends it; Reuse of `params.promptEdited` restores
  it; live `checkPromptOverride` → `promptIssue` + blocker "fix the prompt's @ tokens"),
  `geminiEnabled` (default true, draft), `generate()` = Gemini on ∧ no override ∧ (no analysis ∨
  stale) → `analyze()` then `queueVideo()`, one click; Gemini off ∧ 2+ people → blocker "Turn
  Gemini on: N people need it"; ref drops on a character's slot upload with `scope {kind:"refs",
  characterId}` → `makeDefault(i, role)` = `addCharacterAsset({characterId, role, url, name,
  makeDefault:true})` + `refreshCharacters()`; "Undo" restores the character's default picture.
  Clip probe > 14 s → `POST /api/video/trim` → the slot becomes the trimmed URL (card label "▶ 0:14
  · trimmed"); the clip panel's "Trim" opens `VideoScrubber` to pick a start → the route with
  `start`. `takeNotesHandoff()` on mount → `goal`. The gallery shows video jobs (all jobs with dev
  mode + the Image tab); filter pills = All · each character name seen in the feed
  (`params.job.characters[0].name`) · Failed. The Image tab (dev mode) mounts the existing
  Compose/Engine/Faceswap tabs + `InspectorFooter` inside `<SidePanel>`.
- **R2 Bulk + monitor** owns `src/components/bulk/**`. Wan mode = the design; images/frames modes
  keep `BulkInspector`/`BulkInspectorFooter` inside `<SidePanel>`. Queue → `router.push`
  (`/bulk/{batchId}`); `/bulk` with `activeBatchId` of a **Wan** batch redirects there (image
  batches keep `BulkLive`). Ingest trims > 14 s clips through `/api/video/trim` (3 in parallel,
  the tile shimmers "trimming"), keeps `{url: trimmed, originalUrl, seconds: 14}` and the flag.
  Monitor ETA: `about N min left` = mean elapsed of done items × ⌈remaining ÷
  `WAN_SUBMIT_PARALLEL`⌉, "—" until one is done; "you can leave" always.
- **R3 Characters** owns `src/components/characters/**` and `src/components/ui/WardrobeFinder.tsx`
  (props unchanged: `WardrobeFinderProps`, `WardrobePickRowProps`). Autosave = debounced 600 ms
  `updateCharacter` with "Saved · hh:mm" / "Saving…" / the error text in the footer.
- **R4** owns `src/components/history/**`, `costs/**`, `describe/**`, `board/**` (chrome only:
  `motionboard.css` colours/radii, the toolbar pill), `src/components/ui/MediaLightbox.tsx`
  (+ `.rs-lb-*` rules → Stone glass), `src/app/(app)/credits/page.tsx` header.

## 6. Server additions (R0b) — no migration
- `src/lib/trimServer.ts`: extract the ffmpeg core of `src/app/api/board/trim/route.ts`
  (same command, same `DEMUXER_BY_EXT` allow-list, same caps) into `trimClip({ userId, url, start,
  seconds }) → { url, seconds, width, height }`, output `uploads/{userId}/trim-{ts}-{rand}.mp4`
  on R2; the Board route calls it (behaviour identical).
- `POST /api/video/trim { url, start?: number, seconds?: number }` → `{ url, seconds }`; `url` must be
  own storage (`isOwnStorageUrl`), `seconds` defaults to `CLIP_MAX_SECONDS`, max 30; `start ≥ 0`;
  401/400 as usual; `maxDuration = 120`.
- `CLIP_MAX_SECONDS = 14` in `src/lib/wan/compose.ts`; every consumer's copy says 14 s
  (`request.ts`, `wanStart.ts` `clipIsTooLong`/`clipTooLong`, `useWanVideo`, `VideoTab`,
  `useBulkStaging`, `VideoSourceList`, `IngestTray`, `motionboard.ts`). `TOTAL_MAX_SECONDS` stays 30.
- `src/lib/handoff.ts`: `NOTES_KEY = "realstagram.describe.notes"`, `sendNotesToStudio(text)`,
  `takeNotesHandoff()` (same pattern as the prompt handoff, which stays for dev mode).
- Copy: `WAN_NO_KEY_NOTICE` → "Save your Atlas key first — Account menu"; blocker suffixes
  "(Video · …)" → the bar's words ("add the clip first", "pick a character or add a face picture",
  "Notes for Gemini is in the gear sheet" …), decided per slice, listed in its NOTES.

## 7. Keyboard, rules, copy
README "Interaction & product rules" applies verbatim: originals never downscaled (thumbs via
`thumb.ts`); fixed-aspect tiles, every state inside the same box, grids never reflow; no autoplay in
grids, hover plays muted, sound only in the lightbox; money in real dollars where it happens (Wan on
the Atlas key, never in the app total; Gemini ≈ $0.01 on the app); blocked primaries keep the verb
and state the reason; ⌘⏎ generate/queue, esc closes, ← → in the lightbox, `i` toggles the rail, ⌘A
select all; analysis goes stale when clip/people/outfit/background/props/notes change; upload order
`@ImageN` per Subject face → body → sheet → outfit, then background, then props; `@Video1` the clip;
max 10 pictures. All copy strings come from the README / prototypes verbatim (curly apostrophes as
written: "Keep clip’s", "Use the clip’s outfit").

## 8. Gates (every slice) and logging
`npx tsc --noEmit` 0 · `npm run lint` 0 errors · `npm run wan:golden` 7/7 · `npm run build` with no
"Turbopack build encountered … warnings" block · Playwright (`design/showcase/node_modules`,
`chromium.launch({ channel: "chrome" })`, dev server `npx next dev -p 3005`, account `daniel`,
password from `WAN_PASS` env) walks listed in the plan, screenshots at 1440×900 and 1280×800 in dark
and light to the scratchpad; **no console errors**; **never** start a paid generation (Generate /
Queue are never clicked; one real `analyze` ≈ $0.01 is allowed where the plan says so). Notes +
patch per slice in `opus5-changes/2026-09-26-redesign/<slice>/NOTES.md` (untracked; no `.mts`
copies there — lint scans it; harness copies as `.txt`). Never stage `.claude/`, `design/`,
`opus5-changes/`, `workflows/MODELS.md`, `workflows/krea2_faceswap_raw.json`,
`workflows/krea2_raw_i2i_simple.json`; never commit; never print env values.

## As built (2026-09-26)
Built by six slices + a sweep (R0 foundation · R0b 14 s clips + server trim · R1 Studio · R2 Bulk +
monitor · R3 Characters + wardrobe · R4 History / Costs / Describe / Board / Lightbox · R5 sweep,
cleanup, docs), each gated by Fable. Local, uncommitted, not pushed. Where the build departs from the
README / prototypes, and why:

**Shell and tokens**
- `--rs-chip-glass` is `var(--scrim)`, not `var(--glass)` (§1): the old on-media controls carry white
  text, and `--glass` is near-white in light — light-on-light (R0's flag, resolved in review).
- **Light theme is provisional** (§0.5): the designer's light values sit in ONE `[data-theme="light"]`
  block of `stone.css`; dark is the target the build was checked against.
- **Dev-mode screens keep their old layout** (§0.5): Studio › Image (`Inspector` + `tabs/*` +
  `InspectorFooter`), Carousels, templates / LoRA, Bulk's Images and Video frames modes
  (`BulkInspector` / `BulkInspectorFooter`), the image-batch monitor (`MonitorRows` / `MonitorRail`)
  and `/credits` in credits mode render their old bodies inside the Stone panel, their old aside in
  `<SidePanel bare>`; they inherit Stone only through the `--rs-*` remap.
- Fable's inline specs (not in the README): the **Atlas key row** in the Account popover (+ the
  `AtlasKeyPanel` dialog it opens, also opened by a blocked "Save your Atlas key first"), the
  **Advanced** popover of the run column (Ratio seg + Seed), and **Problems** as a red row of Last
  analysis in the gear sheet.

**Studio (R1)**
- The **third person card sits at y 118** (`{60,118,2}`), not y 150: at 150 it poked ~32 px below the bar.
- **Gemini is reachable only through Generate**: Generate = Gemini first when it is on, nothing is
  hand-edited and the analysis is missing or stale, then the video, in one click. There is no
  separate Analyze button (the design has none).
- **Reuse of an old row re-trims its clip to 14 s**: every clip over `CLIP_MAX_SECONDS` is cut on the
  server whatever way it arrived (file, link, Reuse, draft) — a row made before the 14 s limit gets a
  new 14 s file (the old one could not be sent any more).
- **Character filter pills need `params.job.characters[0].name`** (or `params.characterId`): Daniel's
  older Wan rows carry neither, so his header shows All · Failed only until new rows land.
- The character picker keeps a Woman / Man seg (a person without a character still needs a gender);
  a pinned refs panel also takes a click → file picker; toasts sit above the bar in Studio (bottom
  right covered Generate); the Advanced pop opens above the bar at the run column's right.

**Studio bar fixes (R6, Daniel 2026-09-26)**
- **A hand-edited prompt is the user's call**: `checkPromptOverride(text)` only refuses an empty or
  over-20 000 text (server and client). Unmentioned / unknown `@` tokens are a non-blocking 11 px
  hint under the text; the "fix the prompt’s @ tokens" blocker is gone. An emptied prompt keeps its
  editor (the user can clear it and type their own); "" stays an edit — only text equal to the
  composed prompt resets it.
- **Outfit and Background are one component** (`src/components/bar/WardrobeRow.tsx`, `kind`): the
  9:16 slot (picked + ✕, or "Use the clip’s outfit" / "Keep the clip’s background"), the folder chip,
  search and "All" (the finder on that kind) on the heading line, one row of that kind's pictures
  ending in "+ Upload" (into the wardrobe of that kind, in the folder shown, and picked —
  `uploadOutfit` / `uploadBackground`). `OutfitRow` and `BackgroundRow` are gone. With 2+ people the
  outfit's avatars sit on the slot.
- **Proportions**: the two wardrobe groups split the width equally, Props keeps 176 px, the three
  headings share one line; slot and tiles are as tall as the group (9:16, ≈114 px wide), rows scroll
  sideways with no visible scrollbar. To fit the slot + one whole tile per group at 1440 the stack is
  zoomed .93 and the bar/wardrobe gaps are 16/12 up to 1500 px wide; the 1280 floor keeps R0's .86
  stack and 150 px Props (a group then shows the slot + part of a tile and scrolls).

**Run column, naming, hover panels (R7, Daniel 2026-09-26)**
- **Run column** (`RunColumn`, Studio + Bulk), top → bottom: Resolution · Length ("Auto · 0:09" |
  "Custom" → a slider 2 … the source clip's whole seconds — a custom length never runs past the clip;
  the hook caps a stored custom length at the clip too) · **one Ratio cell** (the ratio's tiny outlined
  shape + its label; a click cycles adaptive → 9:16 → 16:9 → 1:1 → 4:3 → 3:4; Bulk has it too) · the
  cost (14 px mono + a 10.5 px note) · the gear + Generate / Queue (46 px) with the blocked reason
  under it. **No "Advanced"**: the seed is a "Seed" field in the Prompting sheet ("empty = random").
- **"Gemini" is never shown**: the step is **"Prompt enhance"** in every user-facing string (toggle,
  notes "Notes · read by prompt enhance", costs, monitor, history, describe, character page, blockers
  "Turn prompt enhance on: N people need it", "enhancing the prompt…"). Code identifiers, comments,
  docs, API error texts and `src/lib/wan/**` wording keep "Gemini".
- The Studio gallery tiles carry no tooltip (aria-label "Open"); without dev mode the tab row shows
  only "Video · Wan 3.0" (no "Image · paused").
- **Hover panels hug their media**: `ClipPanel` (name truncates, "0:11 · ≤ 14 s" on a second line,
  "muted · sound in the lightbox" as the caption under the player), `RefsPanel` (as wide as its
  pictures) and `Peek` (title/sub truncate to the picture) use `contain: inline-size` on their text
  rows, so the media sets the width.

**Bulk + monitor (R2)**
- **⌘⏎ queues in Bulk** (README "⌘⏎ generate/queue"; the old footer had disabled it for Wan). It only
  fires when nothing blocks and no dialog is open.
- A **"Clear all" pill** in the Bulk header (not in the design, `confirm()` first): removing 50 clips
  one by one was the only way otherwise.
- The monitor's **"Resume"** state: "Retry n failed" becomes "Resume" (`runLoop`) when the batch is
  unsettled, the loop idle, nothing failed and clips are still queued (e.g. after a no-key stop).
- Row status for a failed Wan clip is **"failed · nothing charged"** (the prototype's "failed ·
  refunded" is wrong for the Atlas key — nothing was billed; R5). "Analyzing" is its own status word.
- There is no per-item retry: "Retry" re-sends every failed clip (`retryLoop`; the title says so).
- No batch-wide custom length any more (each clip's own, or its override); the Describe checkbox is
  not in the Bulk bar (the value still comes from the character / a seed).

**Bulk per-clip outfit / background (R8, Daniel 2026-09-26)**
- **Clips are selectable** (click = that clip, ring `--select`; ⌘/ctrl-click toggles; shift-click a
  range; ⌘A all; esc or a click on the empty grid clears). **No new panel**: the Bulk bar's Outfit and
  Background slots edit the selection — a line under each heading says "for c-002" / "for 4 selected
  clips" / "every clip"; pick = the selection's own, ✕ / None = none for them, "Batch’s" = back to the
  batch's; inherited pictures show at 55 % with a "batch’s" badge, a disagreeing selection reads
  "Mixed · pick to set all". With nothing selected they are the batch defaults ("N clips use their own").
- ONE selected clip keeps the R2 sheet beside its tile (notes / extra instruction / length only). Holding
  ⇧ or ⌘ fades it (pointer-events off) so the tile it covers can still join a range; a click outside
  hides it without dropping the selection (so the bar can then edit that clip).
- **Tile overlays**: the outfit and background each clip will use, 26 px 1:1 thumbs bottom-right (own =
  full opacity, the batch's = 55 %, none = nothing); "own notes" moves up when both show. Monitor rows
  show the item's own pair in a fixed 22 px column beside the source (rows stay aligned).
- **No "over 14 s · trimmed" badge** any more: a trimmed clip reads 0:14; "trimming" and "trim failed ·
  retry" stay.
- Server: `clips[i].overrides` → one wardrobe read → item snapshot (`WanItemParams.outfit/background`);
  `wanItemJob` swaps them in (docs/CHARACTERS_BULK_WAN.md "Per-clip outfit / background in Bulk").

**Characters + wardrobe (R3)**
- An **"All outfits" row** heads the folder list (pictures filed at the library's top are otherwise
  unreachable; a picker opened without a folder lands there).
- **"+ New folder" creates at the top level** (a name or a path such as `anna/gowns`), not inside the
  current folder: the design's list reads flat.
- Rename / Delete folder / Move to… / ✕ also work in picker mode; removing a non-default reference has
  no confirm (the default one does); the Atlas total sums completed rows only.

**History · Costs · Describe · Board · Lightbox (R4 + R5)**
- **History: a click selects** (the side panel), a second click / double-click / Enter / the panel's
  result opens the lightbox — before, every click opened it. History's lightbox has no "Send to Board"
  (there is no single-item board send yet).
- **Board: "drag to pan · ⌘ scroll to zoom"** instead of "space-drag to pan" (the module pans on a
  plain drag; `motionboard.ts` is unchanged by contract), and the send button keeps the module's
  words **"Send to Bulk · Wan clips"** (not "Send 2 pairs to Bulk"). `−`/`+` zoom buttons stay in the
  DOM (the module binds them) but are not drawn; "+ Add media" is new (a synthetic drop).
- **Describe presets** are the design's five names — "Character features", "Outfit", "Scene", "Pose",
  "Full caption" — with the old instruction texts kept (History and the recents find a preset by its
  text): "Character features" carries the old general i2i instruction, "Full caption" the one-sentence
  caption. The prototype's sample instruction ("Describe her face, hair and build…") was not adopted.
- Costs cards print whole cents (the SpendChip keeps sub-cent precision: same number).

**Copy** (§6): `WAN_NO_KEY_NOTICE` = "Save your Atlas key first — Account menu"; blockers speak the
bar's words (each slice's NOTES lists them); no user-facing "Video tab", "inspector" or "15 s" is left
outside the dev-mode screens (R5's grep).

**Per-slice notes** (decisions, flags, gates, walks): `opus5-changes/2026-09-26-redesign/{R0,R0b,R1,R2,R3,R4,R5,R6,R7,R8}/NOTES.md`
+ a patch each (+ R6, R7). Drivers: `design/showcase/{r0-shots,r1-walk,r2-walk,r3-walk,r4-walk,r5-devmode,stone-final}.mjs`.

## Round 2 — the bar (2026-09-26), as built
Source: `design/design_handoff_realstagram_2026-25sep/handoff-2026-09-26/CHANGES.md` ("4b") + Daniel's overrides.
Notes: `opus5-changes/2026-09-26-bar-round2/NOTES.md`; walk `design/showcase/bar-round2-walk.mjs`.
- **Bar** 236 px (was 300), padding 14 14 14 18, gap 18 — Studio AND Bulk. Body reserve 296; `.st-sheet`,
  `.above-bar` panels, the Peek and Studio's toasts at bottom 306; Bulk's clip sheet stops at 306.
- **Stack** 262 × 208: clip 118×206 r16 −2°; one person 120×166 `{104,40,3°}` + "+ person 1/3" 48×60
  `{210,0}`; two 100×134 `{104,0,4°}` `{152,76,−3°}` + "+ 2/3" 44×54 `{214,0}`; three adds `{46,72,2°}`.
- **Selection** (2+ people): hover a card = the transient RefsPanel; click = select (3 px `--select` border,
  on top) + pin; Esc / ✕ unpins, the selection stays; default person 1 (an added person is selected).
  One person: no ring, no pill — the slot shows the `@ImageN` badge.
- **Middle** = Outfit 102 · Background 102 · Props 94 · 1 px line · the pane (fills; 400 px at 1440,
  283 at 1280). `WardrobeRow` is slot-only: heading + 22 px folder button ("Open finder") → the finder;
  the slot (click → finder, drop a picture → upload + pick, ✕); the Outfit slot = the selected person's,
  its avatar pill cycles the selection (the ring and a pinned RefsPanel follow).
- **Pane**: seg "Notes | Prompt" (default Notes, `localStorage["rs.bar.pane"]`). Notes = the describe
  checkbox on the heading line + the Notes textarea. Prompt = "click to edit" · count · Reset · Copy +
  `PromptText` 12/1.7 on `--surface-2`; a blocked Generate for a bad edit switches to Prompt.
- **Props** 94 px, 2 cols × 3 rows, gap 5, r8, "0/6"; the "+" tooltip "Add a prop. Mention it in your notes to use it."
- **Run column** 196 (Bulk 210): 28 px cells, gap 6, no labels — Resolution · Length "Auto · 0:09" | "Custom"
  (Custom = a narrow "Auto" + the slider inside the on cell, same row) · **Ratio | Sound** half cells · cost
  16 px + note (2 lines max) · gear 44 + pill 44. Blocked: the reason REPLACES the note; pill title = reason.
- **Bulk matched**: the same bar, stack (2×2 minis 57×101 = the clip card, "N clips · 0:00 total" top-right,
  character 120×166 `{104,40,3°}`), the same slot-only groups + the scope line / "Batch’s" / "Mixed" /
  inherited 55 %, Props 94, line, Prompt-enhance card + notes + extra instruction.
- **Peeks**: clip player 220×390 (190×338 under 860 px tall); outfit / background 200×356 "Outfit" · "for
  Aria · dress-03" + token (the clip's frame when the clip's own is kept); prop 240×240 "Prop" · label.
- **1280 floor**: same structure; the pane gives first, then the stack zooms .86; run column and slots fixed.

**Departures from CHANGES.md** (and why): Notes is the pane's default, Prompt a seg away (Daniel A) ·
Ratio + Sound as two half cells, not one labelled Ratio row (Daniel B) · the blocked reason sits in the cost
note (no room under the pill) · "read by prompt enhance" sits in the Notes box's bottom-right corner, not
on the heading line (≈ 400 px holds only the seg + the checkbox) · Bulk re-laid (Daniel C) · prop tiles show
no token chip (44 px tiles; the token is in the tooltip and the Peek) · the clip card's label is the length
only (the file name is the ClipPanel's title) · a third person's position (not drawn) is ours · RefsPanel
keeps its per-picture widths at 210 tall (the designer's 150×210) · Bulk's run column stays 210 (the
"Queue 12 clips" / "Uploading 3 of 12…" pills need it) · the old ≤ 1500 px stack zoom .93 is gone.

## Round 2 — the generation card (5a, 2026-09-26), as built
Source: `design/handoff-2026-09-26 2/CARD.md` ("5a · quiet palette", render `5a-generation-card.png`) +
Daniel's calls. Notes: `opus5-changes/2026-09-26-card-5a/NOTES.md`; walk `design/showcase/card-5a-walk.mjs`.
Code: `studio/VideoGallery.tsx` (the tile), `studio/GenTint.tsx` (the tint), `studio/cardTint.ts` (palette +
motion maths + the shared loop), `studio/StudioHeader.tsx` (the pill), `stone.css` (`.st-vtint`, `.st-vkeep`,
`.st-vnew`, `.st-sendpill`, the failed restyle).
- **No stage words, no elapsed clock on the card** (Daniel: "I want them gone"); the stage order and meaning
  are unchanged in code (`GENERATION_STAGES.md`). `.st-vstate` is gone; `.st-shimmer` stays in the kit.
- **Tile** 9:16 r10 on `#161412` (the design's literal, both themes); chip bottom-left as before.
- **The tint** (enhancing → sending → queued → generating → loading = row done, frame not drawn): 4 circles
  `(120 + 24·i)·scale` px in a layer inset −60 px, `blur(48px) saturate(.64)`, drifting
  `x = 50 + 28·amp·sin(t·(.27 + .06i)·1.4 + 1.7i)`, `y = 48 + 30·amp·cos(t·(.21 + .05i)·1.4 + 2.3i)` (% of the
  layer); per stage amp `.5/.9/.2/1/.6`, scale `.8/.95/.7/1.1/1`, opacity `.30/.32/.22/.38/.32 × 1.05`, a
  stage change blends over 0.4 s (ease-out cubic); static `feTurbulence` grain .18 overlay. One rAF loop for
  every working card, paused on a hidden tab, stopped when none works; reduced motion = frozen circles.
- **Palette** = the source clip's first frame: 8×14 canvas, 112 pixels sorted by luminance (Rec. 601), 4
  equal groups averaged, HSL `s = min(1, s·1.5 + .08)`, `l` 30–76 %. Read once at the Generate click from the
  snapshot's clip (the blob preview, else our R2 URL with `crossOrigin` + the cache-buster) and stored on the
  card (`StudioJob.palette`); a row heard without it (reload mid-generation) reads `params.job.clip`;
  unreadable → four stone tones (the dark `--surface-3 · --raised · --text-3 · --text-2`, boosted). Until the
  frame is read (≈ 1 s) the neutral tones show, then the colours cross-fade (0.4 s).
- **Keep this tab open**: a 6 px `#a19b91` dot at 9/9 while enhancing / sending (title "Keep this tab open
  until the video is queued"), fading 1.2 s at queued; in the existing header, after "videos · running", the
  pill "**n** sending · keep this tab open" (`--surface-3`, 12 px `--text-2`, 5 px dot, n bold mono) while any
  card is enhancing / sending, fading 1.2 s when the last one is queued (or failed).
- **Loading → done**: the tint keeps drifting; the ▶ badge fades in (0.4 s); when the frame is drawn it comes
  into focus over 0.9 s (opacity 0→1, blur 12→0, scale 1.06→1, ease-out cubic) as the tint fades out, then
  the tint unmounts. A 6 px `--id-green-dark` "new" dot sits in the badge until the tile's first hover.
- **Failed**: the circles freeze and go 85 % toward `--bad` (0.4 s), the overlay
  `color-mix(in oklch, var(--bad) 34%, rgba(20,19,17,.5))` with `TileFail`'s content restyled: "failed" 14/700
  white · the reason verbatim 11 px · "NOTHING CHARGED" mono 9.5 px .1em; ✕ on hover for unsent cards.

**Departures from CARD.md**: the tint, the reveal and the "new" dot are for cards seen working in this
session — rows already finished at page load render exactly as before (no tint, no fade); failed rows from
before the session get the red tile over the neutral tones (no clip is read for them) · the badge no longer
shows while a card works (the design shows it from "loading" on) · the "new" dot is per tile (a filter switch
that remounts the tile forgets it) · under reduced motion the reveal is a plain fade (no blur / scale) ·
"luminance" = Rec. 601 luma (the prototype sorted by r+g+b). Bulk tile and monitor row: not designed yet.

## Mobile (phone layout, 2026-09-27) — as built

Designer's handoff: `design/handoff-mobile-2026-09-27/` (MOBILE_CHANGES.md, frames M1–M12). **One breakpoint,
`@media (max-width: 700px)`** — `stone.css` §8, the same components re-laid; above 700 px nothing changes
(before / after 1440 × 900 layout dumps identical). Markup that must differ renders only while
`useIsPhone()` (`src/lib/useIsPhone.ts`, matchMedia, SSR / hydration = false) is true.
- **Shell**: the document scrolls (the fixed no-scroll shell is desktop only); the dock → a bottom tab bar
  (`Dock.tsx` `TabBar`, 50 px + safe area: Studio · Characters · History · Costs · Account, 52×28 icon pills,
  12 px labels, the receipt icon for Costs); the panel edge to edge; headers wrap (sub under the title),
  SpendChip hidden; viewport `viewport-fit=cover` + `env(safe-area-inset-*)` padding.
- **Sheets**: `.st-pop`, `.st-side` (`SidePanel phone={{open,onClose}}` → `.ph-sheet`, 62 vh, ✕ + a tap-out
  scrim), `.st-sheet`, `.rs-popover`, `.rs-dialog` = one bottom-sheet treatment (radius 24, grabber visual
  only, scroll inside). `SidePanel phone` is otherwise "inline" (flows under the body), "hide" or "desktop".
- **Studio**: gallery 3 per row, no hover play (a tap opens the lightbox); the bar = collapsed summary (M1)
  above the tab bar → a tap expands it (M2, from top 40, one scrolling column, cost + gear + Generate pinned);
  clip / person tap → their panel as a sheet (Replace clip = the file input, a refs slot tap = the file
  picker); Peek off; the Prompting sheet full height; the Wardrobe finder in pick mode = a full sheet, folder
  chips instead of the tree. **Lightbox**: one column on black, chips on the video, rail below, pinned
  ✕ · Download · Reuse, swipe ← → / down.
- **History**: 3 per row, the side panel as a sheet on selection, "Images" off the seg (phone only).
  **Costs**: cards 2 per row, one column. **Monitor**: rows as cards, the rail after them, Download | Retry
  and Reuse pinned; a row's detail = a sheet. **Characters**: 2 per row, header buttons hidden; the character
  page read-only, its panel = the desktop-only line. **Login**: a 300 px band, 48 px / 16 px fields.
- **Desktop only** (`ui/DesktopOnly.tsx`): `/bulk`, `/board`, `/describe` (`PhoneGate`: title + "Open this on
  a desktop"), the wardrobe manager (`DesktopOnlySheet`), the character editing panel, multi-select,
  drag-and-drop, Send to Board.
