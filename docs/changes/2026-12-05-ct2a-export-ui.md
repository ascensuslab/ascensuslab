# CT2a · Send to Content Tracker — the shared client module + the Saved page (2026-12-05)

Adam, 2026-12-05: only content SAVED in a model's (character's) folder goes to the agency's Content Tracker; content not
saved for a model gets a clear message that offers to save it first, then sends it. CT1 is the server side
(`docs/changes/2026-12-05-ct1-export-rules.md`); this slice is the UI on the Saved page and the module the Feed reuses.
Accounts off the agency gate (every route's 403 `not_connected`, or any failure of the one models read) see NOTHING.

## The shared module (`src/components/ctExport/`, pure rules in `src/lib/ctExport/ui.ts`)
- `useCtGate()` → `{ ready, connected, models }` — one `GET /api/ct-export/models` per page load (`api.ts readCtGate`).
- `useCtStatus(targets)` → `Map<labId, status>` — `POST /api/ct-export/status` in batches of 200; read again after any
  send on the page (`api.ts` bus); polled every 4 s, 2 min at most, while one is queued / running.
- `useCtSend({ characters })` → `{ send(targets, { characterId? }), busy, ui }` — the flow (render `ui` once):
  1. several files: a dry check first (`POST /api/ct-export { dry: true }`, CT2a — the rules and her model only, no
     import) so nothing goes before the questions; 2. which character (`character_ambiguous`) → her CT model
     (`model_not_found` / `model_ambiguous` → "Which Content Tracker model is {her}?", the CT's list, `POST
     /api/ct-export/model`, asked once) → "Not saved for a model yet" (`not_saved` / `saved_without_model`): Save for
     {her} and send (her `<folder>/Generations`, else her folder — `feed/useSavedMarks quickSaveHomeOf`, saved through
     `useSaved saveOutputsToFolder` = the Studio's Save path) · Choose a folder… (the Saved picker, started there) · Send
     the saved ones only (several, some eligible) · Cancel; her unknown → only Choose a folder… and "Pick the model's
     folder to save it in."; 3. the send (batches of 50), what comes back unresolved asked and sent again (3 rounds);
     4. the toast: one file "Sending to the Content Tracker · {model}" / "Already in the Content Tracker" / the error's
     words; several "12 sent · 2 already there · 1 failed"; the queued ones watched (`watchSent`) → "In the Content
     Tracker · {model}" / "Content Tracker: couldn't copy the file" with Retry. Trashed / not an output → said, never asked.
- `useCtTiles({ tiles, filesOf, characterOf, characters })` — the above over a page's FeedItem tiles: `connected`,
  `marks` (tile key → mark), `targetOfTile(key)`, `targetsOfRows(rowIds)`, `markOf(targets)`, + `send` / `busy` / `ui`.
- `CtMark({ state })` (a tile: the tray-and-tick square, "In Content Tracker" on hover; "Sending…"; nothing) and
  `CtSendButton({ onSend, state, busy, disabled, variant: "tool" | "quiet", phone })` ("In Content Tracker", inert, when done).
- `CtDialog` — the dialogs, on Dialog.tsx's `.rs-modal-ov` / `.rs-dialog` (never a native dialog).
- CSS `ctExport.css` is imported by the PAGE (`(app)/saved/page.tsx`), never by a component (tsx goldens load no CSS).

## What a target is
`media_index` = the file's place in the row's `image_urls` (a swap row SHOWS its graded files: `fileIndexOf`), never the
shown order. A saved output row (its pointer is -1) = every file it shows when sent from the selection; a tile / the
lightbox = the file shown. Agency reels (`item_id`) never get the feature.

## Saved page
The outputs' tiles wear `CtMark` (FeedGrid's new generic `ctMarks` prop, tile key → mark; under the saved tag); the
selection bar gets the "Send to Content Tracker" tool when outputs are picked (desktop and phone); the outputs' lightbox
gets the same action for the file shown (Lightbox's existing `actions` slot — no Lightbox change).

## Server additions (CT1 files, small)
`dry` on `POST /api/ct-export` (`readExportBody`, `exportOutputs`); `characterId` on `model_not_found` /
`model_ambiguous` answers (the picker names her, `POST /api/ct-export/model` needs her).

## Golden
`npm run ct:golden` 92 (+24: the dry check, the model answer's character, every pure UI rule — chunks, targets, marks,
triage, the dialog's words, the toasts, the refused call's error). Repins: ct (f) the two model answers now carry
`characterId`; saved (l) the outputs' Lightbox line may carry `actions`.
