# RI1 · The agency's raw-outfit intake — a machine files raws into All outfits › Raw (2026-12-07)

**Ask (Adam, 12-07):** in his Telegram group he posts an Instagram Reels / TikTok link; a machine on the VPS extracts the
best still frame(s) showing the outfit, and each one must land AUTOMATICALLY in Library › All outfits, tab **Raw**, as
**Unassigned** (given to a model later with Assign to). Until now the only way in was the signed-in Library UI (presign →
PUT → `POST /api/wardrobe` → links), and a plain picture with no model link did not show in All outfits at all (RD1l).

**Built:**
- **`POST /api/agency/raw-outfits`** (`src/app/api/agency/raw-outfits/route.ts`; the logic, pure + memory-deps core:
  `src/lib/wardrobeRawIntake.ts`). A machine route: `Authorization: Bearer rs_<32>` = a row of the existing `api_tokens`
  table (the MCP connector's token, made in Settings › Connectors), resolved by `mcp/auth.checkToken` exactly as
  `/api/mcp/<token>`: sha256 of the token → the live row → the person active → their ACCOUNT (`profiles.account_id`; a
  seat's token needs its membership live). The data are the account's; `uploaded_by` = the token's person. It never stamps
  `last_used_at` (the Studio's "Claude connected" badge reads it). Listed as a machine path in `middleware.ts` and
  `crossSite.isMachineApiPath` (exact path; served on the legacy host too).
  - Body: `{ image: "<base64 JPEG/PNG/WebP>", name?: ≤ 120, source_url?: http(s) ≤ 2048, note?: ≤ 500, character?: a model's
    name }` (base64 standard or url-safe, a `data:` prefix allowed). ≤ 15 MB decoded — **but Vercel caps a function body at
    ≈ 4.5 MB**, so ≈ 3.3 MB of picture in practice (a still frame is far smaller).
  - The pre-flight is the Library's (`picturePreflight` `sniffPicture` + `pictureProblem`, on the bytes): JPEG / PNG / WebP,
    ≥ 240 × 240; the size stored is the file's.
  - Stored as sent (no re-encode, no downscale) at `wardrobe/<account>/outfit/raw-<first 16 hex of sha256>.<ext>`
    (`putBytesToR2`); the row as `POST /api/wardrobe` records an outfit — kind `outfit`, folder `outfits`, last there, the
    name — plus `made_by: "agent"` and `labels.source = { via: "raw-intake", url?, note? }` (a key outside the labelling
    shape, so no label row, derived line or search reads it; the old agent label tools that could overwrite labels were
    removed by MC1).
  - Dedup: the same bytes → the same url → the existing row, `already: true`, nothing written twice; a file stored without
    its row is not put again; the insert is conflict-safe on the unique `(user_id, url)` index.
  - `character`: exactly one of the account's characters (retired ones left out) with that name, case and spaces aside →
    linked at `raw` (`writeCharacterLinks`, as `POST /api/wardrobe/links`), unless she already holds it in any folder
    (RD1o). Unknown / ambiguous / a failing link → no link, `warning`; the picture is filed all the same.
  - Answer `{ ok: true, id, url, width, height, already, linked: null | { character_id, name }, warning? }`; errors
    `{ ok: false, error, code }`: 401 `bad_token` · 403 `account_inactive` · 400 `bad_body` / `bad_image` · 413 `too_big`
    · 503 `not_set_up` · 500 `server_error`.
- **All outfits** (`src/lib/wardrobeAllOutfits.ts`): `isRawIntakeUrl` (`…/outfit/raw-<16 hex>.<ext>`); `isOutfitItem` takes
  an unlinked intake raw (rule 2b, beside the Studio copies); its status is **Raw · Unassigned** (a Studio copy stays Clean).

**Files:** `src/lib/wardrobeRawIntake.ts` (new), `src/app/api/agency/raw-outfits/route.ts` (new), `src/lib/wardrobeAllOutfits.ts`,
`src/middleware.ts`, `src/lib/crossSite.ts`, `scripts/raw-intake-golden.mts` (new, `npm run raw-intake:golden`),
`scripts/raw-done-golden.mts` (section O), `scripts/hardening-golden.mts` (REPIN: the new machine path in C's lists and
E's machine exemption), `package.json`, `docs/LIBRARY.md`.

**Gates:** raw-intake 33/33 · raw-done 142/142 · wardrobe:links 55/55 · handoff 29/29 · wan 7/7 · hardening 123/125 (the two
fails — E ct-export / voice routes ungated, J trash delete fake — are on origin/main as well) · eslint on the files 0 ·
tsc: none in these files. Not run: `npm run build`, a live call (no token made, no production write).

**Migration?** No — no table, no column (labels jsonb, made_by, uploaded_by and the `(user_id, url)` index exist).
