# CA2 · Candid photos: "From Content Tracker" (2026-12-14)

**Ask** (Adam, 14/12): take a character's candid photos straight from the photos the agency holds of her in the
Content Tracker (CT), instead of downloading them there and uploading them here. Each person picks in the real CT, from
their own view (favorites, tags, filters), not in a list of ours.

**Decision**
- Character page › References › Candid photos gets a third dashed tile, **From Content Tracker**, shown only to a
  person whose Trend Hub is connected (the CT export's gate, `useCtGate` / `requireCtUser`).
- It opens the CT in its own window (at most 1280 × 860, centered; a tab on a phone). While that window is open for her,
  the tile brings it forward, so the selection there is kept. Blocked by the browser → a notice says to allow pop-ups.
- The photos sent back are added to the character the window was opened for, whatever tab of her page is open. If her page
  is not open, nothing is added and nothing is answered: the CT says so and keeps the selection; back on her page, sending
  again works (a reload of the app forgets the window: open it again from the tile).
- A tile waits for each photo (the CT's small picture, or an empty tile). 30 per request, one request after the other; the
  refused ones come in ONE notice. A photo she has already stays once.
- The original bytes, never converted: JPEG, PNG or WebP told from the BYTES, at least 240 × 240 (the candid rule).
  HEIC is refused in words.

**The window's contract** (`lib/ctExport/photoPick.ts`; the CT follows the same)
- Address: `https://app.ascensusagency.com/?labPick=<nonce>&from=<our origin>&for=<her name>&names=<JSON array>`; `names` =
  the CT models she may be (`ctNamesOf`: `settings.ct_model`, else her agency names).
- CT → Lab `{ type: "ascensus-ct-pick", v: 1, nonce, photos: [{ id, name, thumb }] }`, 1 to 100. Taken only from that exact
  origin, that window and that nonce, and only when well formed.
- Lab → CT `{ type: "ascensus-ct-pick-ok", v: 1, nonce }`. The same nonce again (a late answer, the
  selection changed meanwhile): only the photos not taken yet under it are added, then answered; nothing new, only answered.
- Only ids, names and small pictures travel; the server checks the person's rights and copies the originals itself.

**Server** (`POST /api/characters/ct-photos {character_id, ids}`, behind `requireCtUser` and the character's account)
- The CRM's signed links (`POST /api/trends/ct-photos` through `withHubToken`), read on the server only (exact host, https,
  no redirect, 25 MB, 20 s), never sent to the browser, never logged. Stored at
  `characters/{account}/{character}/candids/ct-<hash of the CT id>-<hash of the bytes>.<ext>`. If the row fails, the stored
  file stays (as a generation's copy).
- A CRM failure reaches the browser as 403, 428 or 502, never as a 401 of ours.

**Files**: `lib/ctExport/photoPick.ts` (the window), `photos.ts` (rules, words), `photosServer.ts`, `photosClient.ts`, the
route; `CandidPhotos`, `CharacterPage`, `candidsModel`, `lib/charactersServer.ts` (key + store), `lib/activityWords.ts`.

**Gates**: `npm run candid-ct:golden` (offline, fakes), `characters:ui-golden`, `slots:golden`, `ct:golden`, `hub:golden`,
`hardening:golden`, `team:golden`. **Migration**: none.

**Order**: the CRM's `/api/trends/ct-photos` and the CT's pick mode must be online BEFORE this. An address the CRM doesn't
know could answer 401, and a repeated 401 disconnects the person's Trend Hub.
