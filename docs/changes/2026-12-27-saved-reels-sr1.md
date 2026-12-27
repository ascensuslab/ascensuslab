# SR1 · How many reels each character has left to remake in Saved — one read-only route for the agency's CRM (2026-12-27)

**Ask (Adam, 12-27):** the CRM's new "Daily videos" page follows the final videos made per model and per day (20 a day). It must
also say whether content to remake was added in Saved, and whether the managers do their part.

**Built:** `GET /api/agency/saved-reels` — a machine route, GET only, selects only. `src/app/api/agency/saved-reels/route.ts`; the
count `src/lib/saved/savedReels.ts`.

```json
{ "ok": true, "at": "…", "characters": [{ "id": "<characters.id>", "name": "Elena", "total": 182, "left": 97, "added_7d": 12,
  "last_at": "2026-12-26T20:11:04Z", "last_by": "James" }] }
```

- **Her reels are the Saved page's own**: the trees whose top folder is hers (`madeOutputs.herFolders`), the entries `groupSaves`
  makes of their saves (a reel in two of her folders is one), videos only (`entryKindOf`). Not in it: photo posts, our own outputs,
  uploads (UA1: Imported), free folders ("Fails"), the Trash.
- **`left` = not remade for her**, by the page's Remade filter: neither marked Done for her (`marks.doneForItems`) nor with a finished
  output made for her (the ✦ badge's count). A reel made for another character is still hers to remake.
- **`added_7d`, `last_at`, `last_by` go by the reel's first save** in her folders: the same reel saved again in a second folder was
  not added again. `last_by` = the member's display name (a removed one still named); null = nobody recorded.
- **Never a partial count**: a failed read of any table → 500. `madeServer.madeOf` answers "nothing made" on a failed read (right
  for a view, wrong here), so its body is now `readMadeOf`, which throws; `madeOf` wraps it and behaves as before.
- **It asks for no copy**: it does not go through `listSaved` (which asks the store to copy the reels it shows).
- **The key**: an `api_tokens` row whose name is EXACTLY `Machine: Saved reels (CRM)` (`machineKey.SAVED_TOKEN_NAME`), an owner's,
  switched on — CC1's rule under its own name. The costs' key does not open it, this one opens neither the costs, nor the raw-outfit
  intake, nor the MCP. Made by an owner with `POST /api/account/api-tokens { name }`; shown and revoked in Settings › Connections.
  Errors: CC1's, less `bad_range`.

**Files:** the two above (new), `src/lib/mcp/machineKey.ts`, `src/lib/mcp/auth.ts` (re-export), `src/lib/trending/madeServer.ts`
(`readMadeOf`), `src/app/api/agency/raw-outfits/route.ts` (the refusal), `src/middleware.ts` + `src/lib/crossSite.ts` (the machine
path), `scripts/saved-reels-golden.mts` (new, `npm run saved-reels:golden`), `scripts/hardening-golden.mts` (REPIN: the new machine
path), `package.json`, `docs/CODE_MAP.md`, `docs/CHANGELOG.md`.

**Migration?** No.

## Gates

- `tsc --noEmit`: 0 errors. `eslint` on the touched files: 0.
- `saved-reels:golden` 22/22, `character-costs:golden` 27/27, `raw-intake:golden` 37/37, `hardening:golden` 128/128, `saved:golden`
  437/437, `saved-rank:golden` 38/38, `saved-early`, `saved-upload`, `originals`, `originals-lookup`, `already-made`, `invites`, `wan`: green.
- `raw-done:golden`, `raw-sort:golden`, `team:golden` also fail without this change (checked at 0dbf9fab, the same lines).
- `npm run build`: green (placeholder settings), `/api/agency/saved-reels` listed as a dynamic route
