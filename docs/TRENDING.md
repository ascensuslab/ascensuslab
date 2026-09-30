# Trending — the Ascensus feed inside Realstagram (as built, 2026-09-30)

`/trending` shows the agency app's (Ascensus, Adam) "trending reels" queue and the profiles it follows, in the Stone
look, with one-click hand-offs into Bulk and the Studio. Plan, slice notes, patches and screenshots:
`opus5-changes/2026-09-30-trending/` (untracked). Walk: `design/showcase/trending-walk.mjs`.

## The agency API (server-to-server, `Authorization: Bearer TRENDING_API_KEY`)
Base `TRENDING_API_URL` (prod `https://ascensusagency.com`). Read-only key, one for Realstagram, revocable.
- `GET /api/v1/trending?type=reel|carousel&status=todo|done|all&country&network&tag&model&added_by&since&cursor&limit`
  → `{ items, next_cursor, total }` — the **"Trending reels" tab only** (Telegram picks; profile back-catalogues are NOT in
  it since Adam's fix). `model=X` filters by **assignment**. `not_done_by=` is accepted but does not filter yet.
- `GET /api/v1/trending/meta` → `{ countries, networks, tags, models, added_by }`.
- `GET /api/v1/trending/{id}` → `{ item }` | 404 (ids contain `:` — URL-encode; Telegram ids `-1004…:3098`, profile ids
  `profile:instagram:CODE`).
- `PATCH /api/v1/trending/{id}` `{ status: "todo" | "done" }` or `{ models_done: string[] }` (the latter assumed to replace
  the list — confirmation pending from Adam).
- `GET /api/v1/profiles` → `{ profiles: [{ handle, name, avatar_url, network, country, reel_count, last_check_at, status:
  "ready" | "downloading" }] }`; `GET /api/v1/profiles/{handle}/reels?network&cursor&limit` → `{ profile, items, next_cursor,
  total }` (404 = not followed).
- Item: `{ id, type, network ("instagram" | "tiktok" | "telegram" | …), country, status, source: "telegram" | "profile",
  profile: { handle } | null, author_handle (no "@"), original_url, caption | null, notes[], tags[], models: string[]
  (ASSIGNED to), models_done: string[] (DONE for), added_by: string, created_at, updated_at, media[], unavailable_reason }`;
  media `{ kind, url (direct public file on ascensus-storage.…workers.dev — no CORS), poster_url, width/height/bytes (null),
  duration_seconds, content_type }`. Items with `media: []` are skipped.
- Webhook (theirs → us): `POST https://www.realstagram.ai/api/trending/webhook`, `Authorization: Bearer
  TRENDING_WEBHOOK_SECRET`, `{ event: "item.created" | "item.updated" | "item.deleted", item }`. We ack `{ ok: true }` and
  store nothing — the page's `since` poll (focus + every 3 min) is the source of truth.

## Ours
- Env (never values): `TRENDING_API_URL`, `TRENDING_API_KEY`, `TRENDING_WEBHOOK_SECRET` — `.env.local` and Vercel prod +
  preview. With URL or key unset the source is the **mock** (`src/lib/trending/mock.ts`, built from the user's own storage;
  the head chip says "stand-in").
- `src/lib/trending/`: `types.ts`, `shape.ts` (defensive reader + query whitelist; `ITEM_ID_RE`), `source.ts`
  (`TrendingSource`: list · meta · get · getMany · profiles · profileReels · setStatus · setModelsDone; `getSource`), `agency.ts`
  (15 s timeout, `{error}` passthrough, one skip-summary log line per list), `copy.ts` (stream to
  `uploads/{user}/trending/{item}/{n}.{ext}`, HEAD-and-reuse, own-storage pass-through, `TRENDING_MAX_COPY_BYTES` 512 MB,
  DNS private-range check on every redirect hop ≤ 3), `errors.ts`, `format.ts`.
- Routes (session auth via `apiRoute.ts`): `GET /api/trending`, `GET /api/trending/meta`, `PATCH /api/trending/[id]`
  (`{status}` | `{models_done}`), `POST /api/trending/copy` (`{id, media}` or `{items:[{id, media}]}` ≤ 50 items / 60 files),
  `GET /api/trending/profiles`, `GET /api/trending/profiles/[handle]/reels`, `POST /api/trending/webhook` (no session;
  `src/middleware.ts` lets it through).
- Page `src/components/trending/` (+ `trending.css`, stone.css untouched): `TrendingPage` (scopes Trending · Profiles in
  the URL, the Model chip = the primary control, market seg on Profiles), `TrendingGrid` (4 per row, 3 on phone, day groups,
  done-by pill), `TrendingRail` (panel: media, Assigned / Done by rows, caption, tags, KV, the foot), `TrendingSelbar`
  (multi-select verbs), `TrendingDoneBy` (picker), `TrendingFilters`, `TrendingProfiles`, `useTrending` (fetch, cursor,
  poll, marks, the client-side Todo/Done split under a model), `icons.tsx` (network glyphs, the Ascensus Λ).
- Semantics (Daniel + Adam, 2026-09-30): "done" is per model. Model X selected → Todo = X ∉ `models_done`, Done = X ∈
  `models_done` or retired; "Done for X". All models → the agency's status; **Retire** = done for every model; "Done by…"
  picks several. A Send marks the sent items done for the chosen model only (nothing under All models); Copy caption marks
  nothing. Download n = ONE zip (copy to our storage first, then `zipFiles` + manifest.json).
- Hand-offs (existing helpers): `sendBulkSeed({ wan: { clips } })`, `sendBulkSeed({ swap: { photos } })`,
  `sendStudioCanvas(...)` — always our storage URLs (the copy route first). Bulk's seed replaces what is staged.
- Dock: item "Trending" with the Ascensus Λ tag (`Dock.tsx`), `AppShell.destOf` `/trending`.

## Open
Adam: confirm the `models_done` PATCH contract; make `not_done_by` filter (ours is behind `NOT_DONE_BY_FILTER = false`);
CORS on the media host (then zips go direct, no copy); who/when a mark was made; profiles "mark as posted" per model.
Ours: storing webhook pushes (needs a table) so the page updates instantly; a Studio › Video single-clip hand-off.
