# Trending as the hub — the plan (round 9, 2026-10-14)

Daniel: "the trending page and the profile page are going to be our hub, basically, to go and scout what content we're
going to copy today." The designer's round 9 package: `design/handoff-trending-2026-10-14/` (README = the map, CHANGES =
the spec, 38 prototypes, screenshots 00–33 + q1/, reference-data/). Daniel on the canvas: "yeah this is so perfect".
The brief it answers: `design/brief-trending-hub-2026-10-14/BRIEF.md`. Under it: T1 (the feed stored at Realstagram,
commit 820da66, the read path behind `TRENDING_SOURCE=store`, flipped on Daniel's word).

## Decisions (Daniel, 2026-10-14 — recorded, not relitigated)
- D9 reversed: Trending gets Select and the Copy sheet; the feed stays read-only toward the agency (no Add / Follow /
  Remove / Scrap Stories).
- Q1 → direction A: the Details rail looks; one black `Copy this reel… ≈ $x` slides the Copy sheet over the rail.
- One character per copy (two would be two people in one video — not this round).
- Black = leads to spending (Copy…, Queue), with the dashed-frame glyph and the estimate; Download original is outline
  in the Trending lightbox. Only Queue spends; the outfit pick (Haiku 5.5, named, "under $0.01") is the one exception.
- No views (the agency's API has none). Everything through the designer; Hairline tokens.

## Fable's calls on the designer's open points (CHANGES §10) — Daniel's "go" confirms them
1. A selected reel a filter hides stays selected; the set bar reads `3 selected · 1 hidden`.
2. The outfit pick fails → the line `Couldn't pick an outfit.` + Try again; the row falls back to Pick…; Queue waits
   for that reel until something is picked.
3. A reel over the engine's 14 s clip cap is trimmed to its first 14 s (the existing `/api/video/trim` behaviour); the
   row shows `0:15 → 0:14` and is priced on 14 s.
4. The menus not drawn (Workflow, Tags, Added by, Character) use the existing Hairline popover menu.
5. ~~A copy that settles OK writes the Done mark itself~~ — REVERSED by Daniel the same evening: **Done is set by hand only, per character**; a settled copy shows `copied · run a41c` in Details and no tile mark; a failed one
   drops back to plain, with `failed · run a41c` in Details.
6. Shift-click range and ⌘A: not this round. Phone long-press: not this round (the Select toggle does it).

## The contract between the slices
- `TrendingItem` (the GET /api/trending answers, every library too) gains **`copies?: { character_id: string; run_id:
  string; status: "queued" | "done" | "failed" }[]`** — H2 fills it from `trending_copies`; H1 draws Queued / Done from
  it (Done also from the existing marks, as today).
- The Copy sheet is **one component**, `src/components/trending/copy/CopySheet.tsx` (H2), props as CHANGES §4
  (`mode one | set`, `reels`, `stage`, …) plus `onQueued(runIds)`; H2 mounts it in the lightbox (one reel), H3 mounts
  it from the set bar (a set).
- `POST /api/trending/copy-run` (H2) takes `reference-data/copy-request.json`'s shape and answers `{ run_id, items:
  [{ reel_id, run_id }] }` — one `builtin:video` batch run with `items` (clip = our copy of the reel, trimmed when over
  14 s; `characters: [{ characterId, outfitId }]` — own clothes = `outfitId: null`, none = no outfit input, auto / pick =
  the id; the note → the `extra` input; `concurrency` 8). The same spend guard and words as the Run popover.
- `POST /api/trending/outfit-pick` (H2): `{ reel_id, character_id, exclude?: string[] }` → `{ pick_id, outfit_id,
  outfit: { name, url }, reason, frames: [urls], cost_usd }` — 6 frames of our copy, the character's wardrobe, Haiku 5.5.

## Slices (Opus; ≤ 3 agents at once on the machine — H1 ∥ H2 first, H3 after both)
| Slice | What | CHANGES | Files (bounded) | Brief |
|---|---|---|---|---|
| **H1** | the mirror (filter row in the open, tiles, Queued / Done), Sound, Profiles as cards, a profile's library (Reels ∣ Posts ∣ Highlights), the phone versions, filters in the URL | §1, §3, §6, §7, §8 (those screens) | `src/components/trending/**` (not `copy/`), `trending.css`, `useTrending`, `trendingModel` | `opus5-changes/2026-10-14-trending-hub/h1/BRIEF.md` |
| **H2** | the Copy sheet (one reel + set, every state), the outfit pick, the queue route, `trending_copies` + `outfit_picks` (migration), the lightbox's making part (§5), the Costs line for picks, phone lightbox + sheet | §4, §5, §8 (lightbox + sheet), §10 | `src/components/trending/copy/**` (new), `src/components/lightbox/**`, `src/app/api/trending/{copy-run,outfit-pick}/`, `src/lib/trending/{copyRun,outfitPick}.ts`, `supabase/phase-ba-trending-hub.sql`, Costs | `…/h2/BRIEF.md` |
| **H3** | Select mode + the set bar (Trending and the library), the sheet from the bar, the toast, Select on the phone | §2, §7 (Select), §8 (Select + set) | `TrendingReels`, `TrendingPage`, the library view, the phone action bar | `…/h3/BRIEF.md` (written after H1 + H2 land) |

Gates per slice: CLAUDE.md's (tsc · lint · wan:golden 7/7 · build · the goldens named in each brief · a logged-in walk at
1440 and 390 with 0 console errors, never Queue). Fable's part: the migration (H2), the review of every diff, the walks,
commit + push on Daniel's word, then the T1 flag flip when he says so.

## Owed around it
- The characters' agency names are wrong on production (seeded with the characters' own names — "Isabelle",
  "Elena/Valentine" are not on the agency's list; only Aria matches). The For character on profile cards and the Done
  per character depend on them. Daniel fixes them on each character page (× the dotted chip, + pick from the list) or
  gives Fable the mapping.
