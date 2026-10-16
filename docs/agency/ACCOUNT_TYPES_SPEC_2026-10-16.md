# Ascensus — account types (the agency's spec, verbatim, received 2026-10-16)

Task: add an "Account types" section to Realstagram, fed by the Ascensus API
Context
Realstagram already reads the Ascensus CRM API (https://ascensusagency.com/api/v1/...) with a Bearer key, for trending reels and followed profiles. Reuse that same client and key. Ascensus has added a new concept: account types. An account type is a category of Instagram / TikTok accounts used as inspiration (e.g. "viral seedance reels", "real uni girl / girl next door", "Biker girl"). Each one contains a list of accounts and the models that use it. Every account in an account type is a followed profile on the Ascensus side, so its reels and posts are already available via /api/v1/profiles/{handle}/reels and /api/v1/profiles/{handle}/posts.
Endpoint 1 (new): GET https://ascensusagency.com/api/v1/account-types
Auth: Authorization: Bearer <same Ascensus API key>. Without it, the endpoint returns 401.
Optional query params: country=US|FR, model=<model name> (case-insensitive), since=<ISO date> (only account types updated after it).
Response:
{
  "account_types": [
    {
      "id": "c131c122-3267-450e-8d13-91f4542378a6",
      "name": "viral seedance reels",
      "country": "US",
      "position": 0,
      "models": ["Aria", "Elena", "Katzu"],
      "notion_url": "https://www.notion.so/...",
      "profiles": [
        {
          "handle": "aiko.afterparty",
          "network": "instagram",
          "status": "ready",
          "in_notion": true,
          "added_at": "2026-10-16T01:00:01.263Z",
          "name": "aikoto min kimmy",
          "avatar_url": "https://.../_avatar.jpg",
          "reel_count": 120,
          "post_count": 30
        }
      ],
      "links_not_imported": [],
      "created_at": "2026-10-16T01:00:01.263Z",
      "updated_at": "2026-10-16T02:00:01.384Z"
    }
  ],
  "synced_at": { "US": "2026-10-16T04:20:00.000Z", "FR": "2026-10-16T04:20:00.000Z" }
}
Field semantics:
id: stable identifier, unchanged when an account type is renamed. Use it as the primary key.
position: display order within a country (ascending).
models: model names, the same strings as models on trending items and profiles.
profiles[].status: one of ready (history fully downloaded); downloading (in progress); not_followed (not downloaded yet: show it, but there is no reel or post history to open).
profiles[].in_notion: false: the account was removed from the source page but is kept in the account type. Show it with a muted "removed" tag.
links_not_imported: informational links that are not profiles. Optional to display.
An account type missing from a full response has been deleted, so remove it locally.
Endpoint 2 (changed): GET https://ascensusagency.com/api/v1/profiles
Each profile now has account_types: [{ "id": string, "name": string }]. New optional filter: account_type=<id>.
Sync rules
There is no webhook for account types. Poll the full list (no since) every 10 minutes, then replace the local copy, upserting by id and deleting the ids that are absent. The list is small (about 20 items). Also refresh it when the user opens the Account types section. Profile counts and statuses keep coming from /api/v1/profiles, as today.
UI to build
A new "Account types" section in the navigation, next to the existing trending and profiles sections.
Each account type is a collapsible block (closed by default), ordered by position and grouped or filterable by country.
Header: name, number of accounts, total reels, and model chips.
Body: one card per account, with avatar, @handle, network icon, reel and post counts, and a status badge (ready, downloading or not_followed).
Filters: country (US / FR), model (built from the models values), and a text search on account type name or @handle.
Clicking an account opens the existing Realstagram profile view (reels and posts), unless its status is not_followed.
On existing profile cards and profile pages, show the profile's account_types as tags, and add an "account type" filter to the profiles list (use ?account_type=<id> or filter locally).
Acceptance criteria
The section lists the same account types, in the same order, as GET /api/v1/account-types.
Renaming an account type on the Ascensus side updates the name in Realstagram within 10 minutes and keeps the same entry.
An account type deleted on the Ascensus side disappears within 10 minutes.
Filtering by model "Elena" shows only account types whose models include "Elena".
No write calls: this integration is read-only for now.

Fable's live probe, 2026-10-16 07:40 UTC (read-only): 21 account types, all US (FR synced, empty); fields exactly as above;
most accounts `downloading`; `links_not_imported` = plain Instagram reel URLs; 33 of 96 profiles carry `account_types`;
`?account_type=<id>` and `?model=elena` answer 200.
