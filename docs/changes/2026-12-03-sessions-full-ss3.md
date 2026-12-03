# SS3 · Output or Sessions in full, the tries in the site's look, Save to Generations (2026-12-03)

**Asked (the owner, 12-03 00:24–00:29Z):** "something … that lets us switch to the sessions … shows the current session
generations in full, so we don't have to compromise with screen" (in the title row's free space, not another tab) ·
"Output is like fully visible then" · "polish the design … more unified to the design of the whole website" · how to
delete and rename sessions · the template pills ("all character swap prompt, no template … looks weird") · "a way to put
[good outputs] into the saved … each model should have … a generations folder … we just put the outputs in there".

**Built**
- **Sessions button** (`session/SessionView.tsx`) in the title row after the Claude badge, right-aligned: `Sessions ·
  <open session> · <n>`, black when on. Desktop (≥ 701): off = the output alone fills the right side (the strip under it
  is gone — SS4, the same day, put it back: `2026-12-03-strip-back-ss4.md`); on = the open session alone — its header and every try in a grid that scrolls (170 px minimum, 3:4 in the
  Image Studio, 9:16 in the Video Studio). A tap on a try puts it on show and goes back to the output; the Source switch
  (Output · Trending · Saved …) shows nothing pressed while the session is on, and Output turns it off. Kept per Studio
  in the browser (`studio-sessview:v1:<studio>`). The phone has no title row: the strip stays under the output (150 high).
  This replaces SS2's `clamp(260px, 36vh, 340px)` strip on desktop. The grid's rows are `max-content` and a tile's
  height is a padding box (a scrolling grid of a set height squeezes `auto` rows — the tiles clip their pictures, so
  their minimum is 0; BP5c's Safari rule); its previews load at 400 (`shared.tsx ThumbWidthContext` around the strip —
  previews only).
- **The session header** (`session/SessionTabs.tsx`): "Your tries" is gone; the sessions are filter chips (28, the ring,
  the open one black — DESIGN "Filter chip"), `+` = a new session, `⋯` = the open one's **Rename** and **Delete** (Delete
  asks: "Delete “Session 3”? Only the grouping goes. Its tries stay in History and All generations."; the last session
  can't be deleted). A double-click on a chip renames it too. Sessions are the account's: everyone on it sees, renames
  and deletes the same ones (unchanged from SS1).
- **The template filter** is one menu (`bp-mbtn`, the site's dropdown): All templates · each template · No template, each
  with its count — instead of the row of pills.
- **Tiles in the Feed's look** (`session/TileMarks.tsx`): the black number badge is gone; the white tag bottom-left
  (`Try 9`, `Try 9 · daniel` in team mode — the Feed's `.tr-sv`), the Feed's tick box top-left on hover (a click on it
  starts picking with that try). While picking: a tap picks, the picked one gets the black ring, and the header is the
  open session's chip alone (a switch would end the picking), the template menu and the Feed's set bar — `{n} selected ·
  Select all · Clear · Download {n} · Save {n} · Done`; unpicking the last one ends it. The phone: the set bar wraps on a
  line of its own, a tile's tag is `Try 9` (who made it is in its tooltip).
- **Save** — a quiet `Save` beside Download in every try's header (a plain try, Character swap, its video, a Carousel's
  slides, the Cut-out / Depth tools; not Keyframe / Draw, which are browser files) and `Save {n}` in the set bar. It opens
  **the Feed's folder picker** (the owner, 01:07–01:08Z: "Does it give me an option to save it in a specific folder? Can I
  make like a new folder from here?" · "you should be able to save wherever you want to"): Find a folder, the tree, New
  folder…, Cancel / Save — starting on **`<her folder>/Generations`** (her top-level folder by full name, else by first
  name "Anna Lush" → "Anna", else a new one with her name; no character → `Generations` at the top), picked with its
  branch open; when it is not there yet it shows where it would go, marked **New**, and is made on Save. Pointers only
  (SO1's generation pointers — nothing copied, no migration, no cost); a folder already holding them says "Already here".
  The toast names the folder with **Open**; files that are not the account's generations (a browser frame) are counted.

**Server** — `POST /api/saved/outputs { urls }` (1–200 https URLs) reads only: `model.readGenerationsSaveBody`,
`store.findOutputs` (URL → the account's generation row through `rowIdsOfUrls`: `image_urls` overlap, archived rows left
out, then `ownRows` / `characterNames` / `model.generationsPathOf`) → `{ rows, missing, home }`; the picker saves through
the existing `POST /api/saved/items`. The picker's start folder is generic (`PickerMode` save `home`, a path;
`savedView.homeAtOf` / `homeOpenOf` / `withHomeRow`) — the Feed and Saved pass none and are unchanged. docs/SAVED.md
"Generations (SS3)".

**Preview** — before merge, on the live Image Studio in a browser (the new play.css block swapped in, the new markup
built over the page's own, nothing saved or sent), 1440 light + dark and 390: `/mnt/project-files/tries-redesign/ss3-*.jpg`.
It caught the squeezed grid rows and the set bar crowding the session chips (both fixed above). The picker: the real
`SavePicker` rendered in a page of its own (esbuild, Playwright) with the account's folder tree as read from the live
`GET /api/saved/folders`, over the Studio shot — `ss3-save-picker.jpg`.

**Gates** — tsc 0 · eslint 0 errors (the 2 StudioPlay warnings are older) · `npm run build` clean · `wan:golden` 7/7 ·
`studio:play-golden` 109/109 (TG1's 7 — `docs/changes/2026-12-03-tags-tg1.md`) · `saved:golden` 213/213 (section (o):
the path rule, the body reader, `findOutputs` in a memory store — the rows in the files' order, archived / other / browser
files missing, the start folder by most rows (a tie → the first file's), reads only; the picker's `homeAtOf` /
`homeOpenOf` / `withHomeRow`; the Studio's wiring to THE picker). `studio:ui-golden` needs the untracked
`design/` folder (not in the cloud clone).
