# SL1 · Saved: folders open like Finder, one Kind · From row, every girl's Generations folder (2026-12-16)

**Ask (the owner, 12-16 05:33Z):** "better saved logic cause rn its weird like we dont know whats where really and like
some models have saved when u click on the model folder it doesnt actually shwo subfolders it just shows outputs ig?
and idk the filtering doesnt really work well". Proposal + two mock-ups posted; **his word 05:47Z: "ok thats good ig lets
do it like this"** (= Build it all) and 05:54Z, on the Valentine outputs saved in Elena's folder: "yeah do whatever u
think is best".

**What was wrong (code + the team account's 2,765 saves):**
- A number in the tree counts the whole subtree, but a folder opened to its OWN saves only (unless "Include subfolders",
  off by default): Aria said 427 and opened to 19 outputs; her 408 reels sat in a subfolder that showed only in the pane.
  The Studio's Saved did the opposite (always the subtree).
- Character = the saves' own `character_id` tag, not where they are: Aria's 408 reels carried the retired Aria's id,
  1,037 pictures and 89 reels carried none — the filter hid them all.
- Photos / Videos, Content Tracker and Made by dropped every reel; Remade dropped every output; none looked into
  subfolders.
- No girl had a Generations folder (SS3's start folder; SP3's picker never makes one), so 148 outputs sat loose in the
  six top folders.

**Decision (built):**
- **A folder opens like Finder** — its subfolders first as cards (four previews, name, count — "5 from Trending",
  "6 outputs", or both; Generations in her folder tagged "Studio saves land here"), then what is saved in the folder itself
  ("In Elena itself"). The phone: two cards a row, the pictures 2 × 2. All saved shows no cards (the pane holds the top
  folders). A card opens the folder;
  on the desktop a drag onto a card moves there. "Include subfolders" is gone. `components/saved/FolderCards.tsx` (each
  card reads its 4 previews once per tree version: `readSavedList(id, true, { limit: 4 })`, `savedView.previewStillsOf`).
- **One filter row for both kinds**: **Kind** (All · Videos · Photos — reels/carousels AND outputs, by the item's own
  media: `model.entryKindOf`) and **From** (All · Trending · Our generations, URL `from=trending|ours`). The popover keeps
  Saved by / Content Tracker / Remade / When; Remade sets From = Trending, Content Tracker and a "Made" person set From =
  Our generations (`savedView.withFromOf`) — no filter silently empties the other kind any more; that filter turned off
  again (Everyone, Any, the popover's Clear) gives From back to All. Old links: `type=reel`
  → Videos + Trending, `type=carousel` → Photos + Trending, `type=output` → Our generations (`savedView.pageUrlOf`).
- **A filter or a search looks through everything inside the open folder**, one flat grid, each tile tagged with the
  folder it sits in (the Feed's tag: first path · +N; `wheresOf` / `whereTagOf`), with a line "Everything inside Elena"
  and Clear.
- **The item's girl = its folder**: the Character dropdown left Saved (the pane already picks her); Done per character
  reads her folder (`herOfFolder`).
- **Studio › Saved, same rules**: a folder shows its subfolders as compact cards, then its own reels and outputs; the
  count = the folder's whole total.
- **Every girl gets a Generations folder**: a character's folder made or linked now also makes `<her>/Generations`
  (`store.ensureGenerations`), and `supabase/saved-folders-2026-12/02-generations-folders.sql` made the missing six and
  moved the 148 loose outputs into the Generations folder **of the girl each was made for** (the generation's
  character): 19 Valentine outputs leave Elena for Valentine, 1 Aria output leaves Valentine for Aria. Two were the same
  Valentine output saved a second time into Elena — those 2 pointers went to the Trash. Pointer moves only. Ids + undo:
  `docs/changes/2026-12-16-sl1-generations-records.md`. Dry run (rolled back) → Anna 6 · Aria 20 · Elena 1 · Isa 1 ·
  Katzu 25 · Valentine 93, 0 loose.

**Files:** `lib/saved/model.ts` (`SavedFrom`, `from`, `entryKindOf`, `popoverCount`, the words), `lib/saved/store.ts`
(`ensureGenerations`), `components/saved/{SavedPage.tsx, savedView.ts, FolderCards.tsx, saved.css}`,
`components/studio/play/source/SourcePane.tsx`; goldens `saved-golden.mts` (REPIN notes: Type → From; her folder made
with Generations; Kind over both kinds; Remade's pair), `saved-rank-golden.mts` (the waiting branch draws the cards).

**Gates:** tsc 0 · lint 0 errors · `wan:golden` 7/7 · `saved:golden` 388/388 · `saved-rank:golden` 38/38 ·
`saved-early` 106 · `studio-saved-seed` 76/76 · browser walks on fake data: `saved-cards-walk` 19/19 (new: the cards,
  a card opens, Kind / From / search inside, the folder tags, a drop on a card, light, the phone, 0 page errors),
  `saved-filters-walk` 73/73 (REPIN: no Outputs section, Kind on the row, From set and released), `saved-drag-walk` 30/30 · `feed:ui` 349 · `library:ui` 196 · `trending:ui` 352 · `studio:source` 73
· `studio:keep` 49 · `unified-studio` 39 · `save-guard` 30 · build. Three goldens fail the same on main before this
change (`trending:copy` 3, `outfit` 1, `team` 2) — not touched here.

**Migration?** Data only (no DDL): the SQL above, applied with the deploy.
