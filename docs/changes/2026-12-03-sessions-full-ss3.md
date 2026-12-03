# SS3 · Output or Sessions in full, the tries in the site's look, Save to Generations (2026-12-03)

**Asked (the owner, 12-03 00:24–00:29Z):** "something … that lets us switch to the sessions … shows the current session
generations in full, so we don't have to compromise with screen" (in the title row's free space, not another tab) ·
"Output is like fully visible then" · "polish the design … more unified to the design of the whole website" · how to
delete and rename sessions · the template pills ("all character swap prompt, no template … looks weird") · "a way to put
[good outputs] into the saved … each model should have … a generations folder … we just put the outputs in there".

**Built**
- **Sessions button** (`session/SessionView.tsx`) in the title row after the Claude badge, right-aligned: `Sessions ·
  <open session> · <n>`, black when on. Desktop (≥ 701): off = the output alone fills the right side (the strip under it
  is gone); on = the open session alone — its header and every try in a grid that scrolls (170 px minimum, 3:4 in the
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
  slides, the Cut-out / Depth tools; not Keyframe / Draw, which are browser files) and `Save {n}` in the set bar. The
  outputs go into **`<her folder>/Generations`** in Saved (made when missing): her top-level folder by full name, else by
  first name ("Anna Lush" → "Anna"), else a new one with her name; no character → `Generations` at the top. Pointers only
  (SO1's generation pointers — nothing copied, no migration, no cost); a second save says "Already in …". The toast
  names the folder with **Open**. Files that are not the account's generations (a browser frame) are counted and named.

**Server** — `POST /api/saved/outputs { urls }` (1–200 https URLs): `model.readGenerationsSaveBody`,
`store.saveToGenerations` (URL → the account's generation row through `rowIdsOfUrls`: `image_urls` overlap, archived
rows left out, then `ownRows` / `characterNames` / `resolveFolderRef(…, create)` / `saveOutputs` per folder),
`model.generationsPathOf`. docs/SAVED.md "Generations (SS3)".

**Preview** — before merge, on the live Image Studio in a browser (the new play.css block swapped in, the new markup
built over the page's own, nothing saved or sent), 1440 light + dark and 390: `/mnt/project-files/tries-redesign/ss3-*.jpg`.
It caught the squeezed grid rows and the set bar crowding the session chips (both fixed above).

**Gates** — tsc 0 · eslint 0 errors (the 2 StudioPlay warnings are older) · `npm run build` clean · `wan:golden` 7/7 ·
`studio:play-golden` 102/102 · `saved:golden` 208/208 (new section (o): the path rule, the body reader, a memory
scenario — Aria's outputs, "Anna Lush" into "Anna", no character into Generations, archived / other / browser files
missing, a second save `already`, each pointer carrying its row's character). `studio:ui-golden` needs the untracked
`design/` folder (not in the cloud clone).
