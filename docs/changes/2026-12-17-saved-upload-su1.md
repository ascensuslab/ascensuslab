# SU1 · Upload to Saved by drag and drop — 2026-12-17

**Asked (Daniel, 12-17 02:55Z):** "we need to be able to upload content directly to saved locally it should be as easy as
drag and drop" · "also multiple content" · "it should look nice and be fast".

## What it does

- **Drop files anywhere on the Saved page.** While files are dragged over the page, the open folder's grid gets a ring and
  a soft tint, and a chip at the bottom says « Drop to upload to Aria / Reels » (« Pictures and videos · several at
  once »). Over a **folder card** or a **folder in the pane**, that folder lights up instead and the chip names it. On
  « All saved » or the Trash (no folder to land in) the chip says « Drop to upload — then pick the folder » and a drop opens
  the Save picker in an « Upload to… / Upload here » mode.
- **Upload button** in the title row (Trending's add-button look), a 44 px icon on the phone's folder row: the file chooser,
  several files at once, same rules.
- **Many at once, fast.** Four files upload at the same time, straight from the browser to our bucket (the presign the
  Studio already uses; nothing re-encoded, the video poster made as for every upload). As files finish they are filed in
  one request at a time, batching whatever has finished (≤ 50 a request); the grid is told at most every 1.5 s. Up to 500
  files a drop. Leaving the page while it runs asks first.
- **Progress** = a row in the running-jobs tray (as DP1's downloads): « Aria · 12 files », « Uploading 7 of 12 · 34 of 98 MB »
  with a bar by the bytes, then « Uploaded · 12 files · 98 MB » (the size left out when the batch is tiny). Clicking the row
  opens the folder; files left out are named in red (« Not uploaded: a.heic, b.mov +2 », the reason on hover).
- **What it takes**: JPEG, PNG, WebP, GIF, AVIF pictures (≤ 32 MB) and MP4 / WebM videos (≤ 500 MB) — the presign's own caps,
  now one constant (`UPLOAD_MAX_BYTES`). HEIC (browsers can't show it) and MOV / M4V (the app recognises videos by
  .mp4 / .webm in ~20 places) are refused **with words**, as are other types and too-big files. Nothing taken → a toast.

## How (no migration)

An uploaded file becomes ONE completed `generations` row — the LE1 / CM1 precedent for a file that is ours but not a paid
run: `endpoint` / `mode` "edit", `model` "upload", `params.edit { kind, name, duration }` (so money readers count it $0),
`params.upload { name, bytes }`, its width / height, `image_urls = [url]`, `prompt` = the file name, no character. Then the
same `store.saveOutputs` the Studio's Save uses puts it in the folder. So it is an output in Saved (From « Our
generations »), and it also shows in All generations tagged **Upload** (as lightbox edits do).

- `src/lib/saved/upload.ts` (pure): the types, caps, words (`UPLOAD_COPY`), `isFileDrag` (a file drag, not one of our own
  tile drags), `sortUploads` (taken / refused with the reason), `readUploadBody` (the route's checks: folder id, 1–50 files,
  each URL under the user's own `uploads/<owner>/` prefix with an extension of its kind, deduped), `uploadRowOf`,
  `isUploadRow`.
- `POST /api/saved/uploads` (`src/app/api/saved/uploads/route.ts`): `requireActiveUser`, the body read, the folder checked
  as the user's BEFORE any insert (`store.folderOf`, now exported), the rows inserted, `saveOutputs`; answers the saved
  result + `rows`. Activity words « Uploaded files into Saved ».
- `src/components/saved/savedUpload.ts` `uploadToSaved(files, folder)`: the runner (4 at a time, the filing loop, the
  tray handle, `beforeunload`). Each picture's size is read in the browser first (`fileImageSize`; a video's from its
  metadata, 6 s at most).
- `src/components/saved/useSavedUpload.tsx`: the page-wide drag look (window capture listeners: enter / leave counter,
  `dragover` accepted everywhere for files, a drop not taken by a card or pane row goes to the open folder or the picker),
  the overlay, the hidden file input. Off in the Studio's embedded Saved; paused while the lightbox, a picker, Compare or
  a drop question is open.
- `FolderCards` / `SavedTree` take `files` (accept a file drag and light up); `SavePicker` mode `{ kind: "upload", n }`.
- The tray: `src/lib/uploads/{model,store}.ts` (pure / no React, like `lib/downloads/`), `components/runTray/useUploads.ts`,
  `UploadRow.tsx` (+ `UploadGlyph`), `RunTray` shows uploads first; `MODEL_NAMES.upload = "Upload"`.

## Choices made without asking (say the word to change)

- Uploads also appear in **All generations** (tagged Upload), like lightbox edits — they are rows of `generations`.
- From « Our generations » counts them; there is no separate « Uploads » filter.
- Not offered in Studio › Saved (the Studio has its own drop zones into the bar).
- MOV and HEIC refused with a reason rather than converted (converting = re-encoding the original).

## Gates

`tsc` 0 · eslint on the changed files 0 · `next build` clean (no Turbopack warnings block; `ƒ /api/saved/uploads`) ·
`wan:golden` 7/7 · new `npm run saved-upload:golden` 66/66 · `run-tray` 39/39, `saved-early` 106/106, `saved-rank` 38/38,
`save-guard` 30/30, `feed:ui` 349/349, `library:ui` 196/196, `trending:ui` 352/352, `studio-saved-seed` 76/76,
`character-swap` 434/434 · reds that are the same on main before this change: `media:ui-golden` 84/86, `feed:finals-golden`
70/71, `trending:copy` 62/65, `outfit` 62/63, `team:golden` 2. Walk on fake data, `scripts/saved-upload-walk.mts`
(the real SavedPage + RunTray + ToastHost bundled, synthetic file drags with real `File`s): 21/21, 0 page errors, 1440
dark + light and 390. No logged-in walk on www (no session for the walks' account here); no files were uploaded to the
real bucket.
