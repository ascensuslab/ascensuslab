# CT2b · Send to Content Tracker on the Feed (All generations) (2026-12-05)

Adam, 2026-12-05: only content SAVED in a model's (character's) folder goes to the agency's Content Tracker; content not
saved for a model gets a clear message offering to save it for her first, then sends it. CT1 = the server rules
(`2026-12-05-ct1-export-rules.md`), CT2a = the shared module + Saved (`2026-12-05-ct2a-export-ui.md`). This slice only
wires the shared module on the Feed — no rule, no route, no dialog wording changed.

## The Feed (`src/components/feed/FeedNext.tsx`)
- `useCtTiles` over the FINAL outputs only (`selectableItem`: done, with its file, on a known row) — queued / running /
  failed cards get no mark and no button.
- `filesOf(row)` = the row's `image_urls`: a Feed Job does not carry them as stored (a swap row's `images` are its graded
  files only), so `useFeedRowFiles` reads `generations.id, image_urls` (RLS select-own, ≤ 100 ids a read, each row once
  per page life) — ONLY when `useCtGate().connected` (the gate's one read is shared; an account off the gate reads nothing).
  `media_index` stays the file's place in `image_urls` (`fileIndexOf`), never the shown order.
- `characterOf(row)` = the generation's character (`rowCharacterOf` over the Job's `characterId` / params) when she is one
  of the account's characters, else null — so the dialog can say "Save for {name} and send".
- The tiles wear `CtMark` (FeedGrid's `ctMarks`, unchanged); the set bar gets Send to Content Tracker for the selected
  outputs (desktop `SetBarFrame` and phone `PhoneSelBarFrame`, last tool); the lightbox gets it for the file shown
  (Lightbox `actions`); `ct.ui` (the dialogs) rendered once. Nothing renders off the gate.
- `(app)/feed/page.tsx` imports `ctExport.css` (components never import CSS).

## Activity words (`src/lib/activityWords.ts`)
`POST /api/ct-export` "Sent to the Content Tracker", `/status` "Checked the Content Tracker", `/model` "Picked a Content
Tracker model" — team golden (X) asked for words for CT1's routes. No logging rule changed (`NOT_LOGGED` untouched).

## Goldens
Repins (source regexes, the new props only): feed:ui (u) + (y) the FeedGrid line now ends with `ctMarks={…}`; saved (l)
the Feed's Lightbox line may carry `actions`. ct 92/92, saved 224/224, feed:ui 321/321, feed:finals 52/52, wan 7/7.
team:golden still red for things outside this slice (other routes without words, E, I, M — see the commit's log).
