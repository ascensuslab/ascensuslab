# 2026-11-01 · Trend Hub both ways — edits from Ascensus Lab go to Trend Hub (agency agent; for Fable)

**Ask.** Adam, 2026-11-01 (supersedes "Ascensus Lab only reads", 2026-10-31): "trends, accounts, account types… we must be able to
do it from the CRM and see it in Ascensus Lab, AND from Ascensus Lab and see it in the CRM — modify one, the other shows exactly the
same." **Decision:** Trend Hub stays the single source. An edit made in Ascensus Lab is sent to Trend Hub's own routes, **as the
person who made it**; the change comes back by the mirror (webhook within seconds, `/api/v1/sync` hourly). Ascensus Lab never edits
its copy directly (or only optimistically, the webhook being the truth). Live on the agency CRM: **315b05f** (checked: no session → CRM sign-in; a foreign callback → refused page; scope `editor` → `invalid_scope`; a bad token → 401).

## 1. Each person connects their CRM account once (OAuth 2.1, PKCE S256, public client)
- `GET https://ascensusagency.com/oauth/authorize?response_type=code&client_id=ascensuslab&redirect_uri=https%3A%2F%2Fwww.ascensuslab.com%2Fapi%2Fagency%2Foauth%2Fcallback&code_challenge=<S256>&code_challenge_method=S256&scope=trends&resource=https%3A%2F%2Fascensusagency.com%2Fapi%2Ftrends&state=<state>`
  → CRM sign-in (their usual e-mail + password) → a consent screen "Ascensus Lab wants to use your Trend Hub" → back to the callback
  with `code`, `state`, `iss=https://ascensusagency.com`.
- **The callback is fixed and exact**: `https://www.ascensuslab.com/api/agency/oauth/callback` (ask for another one if needed).
- `POST https://ascensusagency.com/api/mcp/oauth/token` (form): `grant_type=authorization_code`, `code`, `code_verifier`,
  `redirect_uri`, `client_id=ascensuslab` → `{ access_token: "asc_at.…", refresh_token: "asc_rt.…", expires_in: 3600, scope: "trends" }`.
  Refresh: `grant_type=refresh_token`, `refresh_token`, `client_id=ascensuslab` → a NEW pair; the old refresh token dies (rotation;
  reusing an old one revokes the connection). Refresh idle limit 30 days, connection 180 days. Revoke: `POST /api/mcp/oauth/revoke`.
- Store the tokens server-side per user (encrypted, like provider keys). Never in the browser. If the person has no CRM account or
  no Trends access, the consent screen says so and returns `error=access_denied`.
- **Who can connect** (Adam, 2026-11-01): a per-member « Ascensus Lab » switch in the CRM's Team › access panel — on by default
  for Adam and the Managers, off for everyone else, changeable person by person. Without it the consent screen says so and
  returns `error=access_denied`; switched off later, the next call is refused (401) and the connection must be made again.
  (Daniel's CRM account is a Specialist: Adam switches it on if Daniel should edit Trend Hub from Ascensus Lab.)
- A token is **only** valid on Trend Hub (audience `https://ascensusagency.com/api/trends`), never on the CRM's other routes or the
  Claude connector. The person is rechecked on every call (active, Trends section, same staff record): deactivating them in the CRM
  cuts Ascensus Lab off at once.

## 2. Calls — the same routes and bodies as the CRM's own screens
`Authorization: Bearer <access_token>`, JSON body, `POST` unless noted. Each call is checked with the person's CRM rights (market
scope, admin-only actions) exactly as in the CRM; answers are the CRM's (`{ ok, … }` or `{ error }` with 400 / 401 / 403 / 404).
- **`/api/trends`** (catalogue): `PUT { links, team?, note? }` add by link(s) · `{ action: "done" | "undone", id | ids }` ·
  `{ action: "doneModel", id, model, done }` · `{ action: "tag", ids, add?, remove?, set? }` · `{ action: "assign", ids, add?, remove?,
  set? }` (models) · `{ action: "delete", id }` (admins) · `{ action: "detectModels", ids? }` · tag catalogue (admins):
  `createTag { name, color? }`, `renameTag { name, newName }`, `recolorTag { name, color }`, `deleteTag { name }`.
- **`/api/trends/profiles`** (followed profiles): `{ action: "add", input, team?, platform? }` · `{ action: "delete", id }` ·
  `{ action: "note", id, note }` · `{ action: "assignModels", id, models }` · `{ action: "watch", id, watch }` · `{ action: "retry", id }` ·
  `{ action: "doneModel", id, reel, model, done }` (a library Reels) · `{ action: "scrapeHighlight", id, highlight }`. (`list: "track"` =
  Others To Track: never from Ascensus Lab.)
- **`/api/trends/account-types`**: `createType { team, name }` · `renameType { typeId, name }` · `addAccount { typeId, input, platform? }` ·
  `removeMember { typeId, profileId }` · `assign { profileId, typeIds }` · `setModels { typeId, models }` · `setOrder { team, ids, model? }` ·
  `createPersonal { team, model, name }` · `deletePersonal { typeId }` · `follow { typeId, profileId }` · `setNote { team, model, typeId,
  memberId, note }`.
- **`/api/trends/model-briefs`**: `{ market, model, action: "brief", text }` · `{ …, action: "star" | "typeNote" | "example" | "type",
  typeId, url?, on?, note?, label? }` · `{ …, action: "addOther", group?, newGroup?, url, note? }` · `{ …, action: "editOther", blockId,
  url?, note?, remove? }`.
`id` of a trend = the API item id; of a profile = `<network>:<handle>`; `typeId` = the account type id of `/api/v1/account-types`.

## 3. What comes back
Every successful call triggers the mirror: the changed objects arrive as `item.*` / `profile.*` / `account_type.*` / `model_brief.*` /
`meta.updated` webhooks within seconds, under the person's name where the CRM records one (done by, note by…). Apply them as usual;
your UI then shows the same as Trend Hub.

**Asks to Fable.** A "Connect my CRM account" step per user (+ the callback route), the token store, and routing the Trending screens'
edits to the calls above. **Migration?** On your side, a table for the per-user tokens (your call). On the agency side, none.
