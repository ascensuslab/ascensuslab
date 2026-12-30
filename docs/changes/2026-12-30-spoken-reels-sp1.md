# SP1 · A model's spoken reel arrives in her Saved folder — one machine route for the agency's CRM (2026-12-30)

**Ask (Adam, 12-30):** the reels a real model films speaking her language (Anna, in Spanish) arrive from the CRM's app in the Lab,
Saved, in her folder, as Imported. The team then runs Dubbing + Lip-sync and sends the result to the Content Tracker with Native
Export: both exist, neither is touched.

**Built:** `POST /api/agency/spoken-reels` (`src/app/api/agency/spoken-reels/route.ts`; the rules `src/lib/saved/spokenReels.ts`; ffmpeg
`src/lib/saved/spokenVideo.ts`). JSON only, the video never goes through a function.

| action | body | answer |
|---|---|---|
| `start` | `source_id, model, name, type, bytes` | `{ state: "upload", put_url, key, headers }`, or `{ state: "done", id }` when it is already here |
| `done` | `source_id, model, key, name, title?` | `{ state: "done", id, already }` |
| `remove` | `source_id` | `{ state: "removed" \| "used" \| "absent" }` |

- **The PUT** (`put_url`, to start within 30 minutes) must send exactly `headers` and exactly `bytes` bytes: both are signed. MP4 / WebM up
  to 500 MB, MOV / M4V up to 400 MB. `done` may take minutes on a big MOV: the caller waits up to 300 s, or calls again.
- **MOV / M4V → MP4, copied** (`-c copy`, faststart; HEVC keeps Apple's `hvc1` tag): Saved takes MP4 / WebM only. The MOV stays on the
  storage, its address in `params.upload.sent`. What an MP4 can't hold as it is (ProRes, PCM sound) → `bad_body`.
- **One row per `source_id`, no migration**: the row's id is made from the account and the `source_id`, so two calls at once meet the primary
  key. A call cut short is finished by the next one. The row is `uploadRowOf`'s (Imported, $0, no character), saved in her top folder.
- **`model`** = the Content Tracker's name for her (her picked `ct_model`, else her agency names), or her own name, case aside. Unknown, retired, or two of that name → `character_not_found`.
- **`remove`** = the Lab's Trash (reversible, no file deleted). `used`, nothing changed: counted as Generated / Original, moved or saved in
  another folder, a run or an output that names the file, or the Content Tracker holds it. A read that fails → 500, never "not used".
  Sent again after its own `remove` → back from the Trash; one a person put in the Trash stays there.
- **The key**: the `api_tokens` row named EXACTLY `Machine: Spoken reels (Content Tracker)` (`machineKey.SPOKEN_TOKEN_NAME`), an owner's,
  switched on; it opens nothing else, no other key opens this. Made by an owner with `POST /api/account/api-tokens { name }`, shown once.
- **Errors** `{ ok: false, error, code }`: `bad_token` 401 · `wrong_key` 403 (also a manager's key, or one switched off) · `account_inactive` 403 ·
  `bad_body` 400 · `character_not_found` / `not_found` 404 · `too_big` 413 · `not_set_up` 503 · `server_error` 500 (try again).

**Room:** a 312 MB MOV measured on a Mac with a local storage: node 177 MB, ffmpeg 76 MB, `/tmp` 312 MB (Vercel gives 500: one copy at a
time per instance), 1.3 s. Not measured on Vercel.

**Files:** the three above (new), `src/lib/mcp/machineKey.ts`, `src/lib/mcp/auth.ts`, `src/app/api/agency/raw-outfits/route.ts` (the refusal),
`src/middleware.ts` + `src/lib/crossSite.ts`, `next.config.ts` (ffmpeg shipped with the route), `scripts/spoken-reels-golden.mts` (new),
`scripts/hardening-golden.mts` (REPIN: the new machine path), `package.json`, `docs/CODE_MAP.md`, `docs/CHANGELOG.md`.

**Migration?** No.

## Gates

- `tsc --noEmit` 0 · `lint` 0 errors · `npm run build` green (placeholder settings), ffmpeg traced into the route.
- `spoken-reels:golden` 59/59 (real route, S3 client and ffmpeg on a local storage) · `saved-reels` 22/22 · `character-costs` 27/27 · `raw-intake`
  37/37 · `hardening` 128/128 · `saved` 437/437 · `saved-upload` 72 · `mw-hops` 24/24 · `wan`, `ct-export`: green.
- Not proven: a real iPhone file, the real storage and database, a dub made from one of these reels.
