# CT1 · Export to Content Tracker — the server side (2026-12-05)

Adam, 2026-12-05: content generated in the Lab can be sent to the agency's Content Tracker (CT), **but only content saved in
Saved for a model**. Unsaved content is refused with a reason; the UI (a later slice) offers "save it for her, then send".
No migration (`characters.settings.ct_model` lives in the jsonb the characters already have). No UI here.

## The rule (`src/lib/ctExport/model.ts` `eligibilityOf`, pure)
An output = generation G, file i (`labId` = `<G>:<i>`, 0 for a single file). It may go to the CT only if:
1. G is the account's own row, not archived, and i is one of its `image_urls` — else `not_an_output` (a saved agency
   reel / post — an `item_id` pointer — is never an output);
2. G is not in the Trash (`generations.trashed_at`) — else `trashed`;
3. a pointer of the account names it — `saved_items.generation_id = G` with `media_index` -1 (the whole row: every
   output pointer is -1, SO1 / PI1, so it covers every file) or exactly i — in a folder that is not the system Trash — else
   `not_saved`;
4. that folder's top-level ancestor is a character's folder (`saved_folders.character_id`, CF1 "her folder"), the
   character still one of the account's — else `saved_without_model`.
Saved under several characters' folders → all of them (`characterIds`); the request must then name `character_id`.

## Her model
`settings.ct_model` (an exact CT name, picked once in the UI) → sent as `model`; else her `agency_names` → sent as `names`
(the CRM matches). Neither → `model_not_found` with the CT's list (no import call). `charactersServer.updateCharacter`
now keeps `ct_model` like `body` / `look`, so no other settings writer wipes it.

## Routes (session auth, owner and managers; the ACCOUNT's rows only)
- `POST /api/ct-export { items: [{ generation_id, media_index }] (≤ 50; an `{ item_id }` is answered not_an_output), character_id? }`
  → `{ items: [{ labId, ok, state?, model?, already?, fileId?, error?, reason?, models?, characterIds? }] }` in order.
  Every item re-checked on the server; only our storage's URLs are sent; `by` = the person's name, else email.
- `POST /api/ct-export/status { items (≤ 200) }` → `{ items: [{ labId, ok, state?, model?, fileId?, duplicate?, error?, at?, reason? }] }`
  (no `state` = never seen; not ours → `not_an_output`, never asked); the CRM down → 502 `{ error: "ct_unreachable" }`.
- `GET /api/ct-export/models` → `{ models }` (502 when the CRM can't be read).
- `POST /api/ct-export/model { character_id, ct_model | null }` → `{ ok, ct_model }` (the CT's spelling; 400
  `model_not_found` + `models` when not on its list; 404 not the account's character).
- **The gate** (`ctExport/route.ts requireCtUser` → `server.ts ctAllowed`): the Trending Hub's own agency gate — the
  agency API configured on this deploy (`TRENDING_API_URL` + `TRENDING_API_KEY`, `trending/source.ts getSource`) — and,
  as for the agency's voices, never a client account (`@clients.ascensuslab.com` / the brand's client domain). Else 403
  `{ error: "not_connected" }`.

## The CRM contract (`src/lib/ctExport/crm.ts`)
`POST ${TRENDING_API_URL}/api/v1/content-tracker`, `Bearer TRENDING_API_KEY`, 20 s, no retries, no secret logged.
`{action:"models"}` → `{ok, models}` · `{action:"import", labId, url, kind, filename, model? | names?, by?}` → 202 / 200
`{ok, state, model, already?, fileId?}` · 404 `model_not_found` + models · 409 `model_ambiguous` + models · 400
`bad_url` / `bad_request` · 502 `ct_unreachable` · `{action:"status", labIds}` → `{ok, items: {labId: {state, model, fileId?, duplicate?, error?, at}}}`.
Mapping (`importResultOf`): no answer / 502–504 → `ct_unreachable`, 401 / 403 → `ct_refused` (both stop the remaining
calls of that request), anything else → `ct_error`.

## Golden
`npm run ct:golden` (68): labId / filename / kind, every eligibility case, the character and model choices, each CRM
answer, export / status / model end to end over a memory database and a fake fetch, the bodies, the gate. Nothing
called the real CRM.
