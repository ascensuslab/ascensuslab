# 2026-11-05 · NV1 — the strip's tabs grouped: Feed · Create · Media · Trending Hub, with marks; the phone bar follows (Fable; one Opus agent)

**Ask.** Daniel, 2026-11-05 ~11:4xZ (spoken): "we have a lot of tabs on the top right now … group them together. So like library,
saved, characters … are like media, and even history could go there … generation would be like studio, playground, and workflows.
And then trending hub is its own hub. And maybe add icons for those … you hover, and then they display under them." Fable's shape
(told to Daniel, "go"): Feed and Trending Hub stay plain tabs; **Create** = Studio · Playground · Workflows; **Media** = Characters ·
Saved · Library · History; a group tab shows its current page in it ("Media · Library"), stays lit inside, opens on hover on the
desktop and on tap on the phone; one quiet mark per top tab, none on the items; the phone bar = Feed · Create · Media · Trending Hub.

**The slice.**
- **The model** (`src/components/shell/dest.ts`, pure — the contract sits at the top of the file): `STRIP_GROUPS` (the four top tabs;
  a group's `items` ARE the `STRIP_TABS` entries — the flat list of the nine pages stays, the palette and the goldens read it),
  `STRIP_MARKS` (four stroke paths in the phone bar's 24-unit box: the grid — the Feed icon since U0 —, a sparkle with a small plus,
  a picture stack, a rising line), `groupOf(dest)` → `feed · create · media · trending · null`, `groupTitleOf(dest)` → "Media ·
  Library" / "Feed" / "", `GROUP_HOVER` = 120 ms open / 200 ms close. `destOf` unchanged.
- **The desktop strip** (`Strip.tsx`, `hairline.css`): four top tabs, each with a 16 px mark (stroke 1.6, --m-mute → --m-ink when
  lit) before the word. Feed / Trending Hub = links (`data-tab`). Create / Media = `a.hl-tab.hl-group` (`data-group`,
  `aria-haspopup="menu"`, `aria-expanded`, `aria-controls` while open) reading "Create · Studio" inside (lit, the inset underline,
  linking to the page), "Create" outside (linking to its first page — a modified click opens it in a new tab). A mouse hover opens
  the menu after 120 ms, a leave closes it after 200 ms (the menu sits inside the tab's wrapper, so the pointer travels into it);
  a click / Enter / Space toggles it (never navigates), ↓ opens it on the first item, ↑ ↓ Home End move inside, Escape (focus back
  to the tab), a press outside, focus leaving, a navigation, the account menu or Search close it. The menu: `.hl-gmenu.hl-pop`
  (`role="menu"`) absolute at top 46 like the account menu (no layout shift), its items links (`role="menuitem"`, `data-tab`, the
  current one lit + `aria-current`). History's count (the reviews waiting) rides on the Media tab and on the menu's History item.
- **The phone** (`TabBar.tsx`, `PhoneStrip.tsx`): the bar = four columns Feed · Create · Media · Trending Hub with the same marks at
  22 px; `phoneTabOf` = `groupOf` (none on a pushed screen); a tap on Create / Media opens a bottom sheet (`Sheet.tsx`) with the
  group's pages as 48 px rows — the current one 600 + ticked; a tap navigates and closes. History's count moved to the Media label
  (and the sheet's History row). The root strip's default title is the page's own name: the Feed · Trending Hub · Saved and the
  Workflows · Models switches are retired. The Library is a tab root under Media (`pushedOf` no longer pushes `/library`); the
  account menu's Library row stays. `AppShell` hands the bar the page (`current`) for the sheet's tick.
- **Unchanged:** the palette (⌘K), `destOf`, the "{n} running" link, the account menu, a page's own `useStripSwitch`.

**Files.** NEW this file. EDIT `src/components/shell/{dest.ts,Strip.tsx,TabBar.tsx,PhoneStrip.tsx,phoneSlots.tsx,AccountMenu.tsx
(comment),AppShell.tsx (one prop)}`, `src/app/hairline.css`, `scripts/{shell-ui-golden,models-page-golden}.mts`, `docs/{STUDIO,SAVED}.md`
(the "where it sits" lines). Untouched: `src/components/library/**`, `src/lib/wardrobe*.ts`, `src/app/api/**`, `src/lib/wan/**`, the
pages, `.env*`, `supabase/**`.

**Open.** `src/components/playground/Catalog.tsx` still sets the Workflows | Models switch through `useStripSwitch` on the phone's
Playground (a page file — outside this slice's list; a ready one-hunk patch sits in the slice's notes). `docs/LIBRARY.md` and
`LibraryPage.tsx`'s comment still say the phone reaches the Library "from the account menu" (the Library agent's files).

**Gates (agent, 2026-11-05 ~11:5xZ — `date -u`).** tsc 0 · lint 0 errors (27 warnings, pre-existing) · shell 149 (was 128) ·
models:page 321 · studio:ui 343 · brand 52 · wan 7/7 · mcp:notes 48 (92 tools) · library:ui 76 · progress 39 · trending:ui 276 ·
saved 203 · team 211/212 (the one failure is the Library slice's new `api/wardrobe/links` route in the actor-file list — not NV1) ·
build clean (one build). Fable walks the strip at 1440 light + dark (hover, click,
keyboard) and the phone bar + the sheets at 390.

**Migration?** None — the shell's code, CSS and words only.

**Fable's part (12:5x–13:1xZ).** The agent's patch for `src/components/playground/Catalog.tsx` applied (the page's own Workflows | Models strip
switch retired — the phone's root strip reads "Playground"); tsc 0, shell 149, models:page 321, studio:ui 343, brand 52 re-run green.
**Walk (`design/showcase/nv1-walk.mjs`, untracked; the dev server; as daniel): 16/16, 0 console errors.** 1440 light: the four top tabs
Feed · Create · Media · Trending Hub each with its mark, "Media · Library" lit on /library (the reviews count as its badge); a mouse hover opens
the Create menu (Studio · Playground · Workflows), the pointer travels into it, leaving closes it; a click opens the Media menu with Library
marked current and the path unchanged, a second click closes it; Enter on the focused Create tab opens the menu with the focus on Studio,
ArrowDown moves to Playground, Escape closes and returns the focus to the tab; Workflows picked from the menu navigates (the editor opens
the last workflow), the tab reads "Create · Workflows" lit and the menu is closed; 1440 dark; at 1024 the strip does not overflow (the
rightmost element at 1012 of 1024). The phone (390): the bar's four columns with Media lit on /library (no pushed screen any more), the
root strip reading "Library" (the Feed · Trending Hub · Saved switch retired), tapping Media opens the sheet Characters · Saved · Library ·
History with Library ticked, a row navigates to /saved and the sheet closes.
**Pushed as b8a17bb (12:08Z) → run 42024630234 green (Vercel) → the /login etag flipped 12:10:41Z → LIVE:** prod-api-session-check 7/7; the walk against the live site 16/16, 0 console errors (12:13Z).
