# Realstagram: models assigned to followed profiles

Added 2026-10-12. In the CRM, the Owner or a Manager can assign each followed profile (Trends → Followed profiles) to one or more agency models. This file holds the message to forward to the colleague who builds Realstagram. Everything below the line can be copied as is.

---

Hi! New on our side: each followed profile can now be assigned to one or more of our models (for example @profile_x → Elsa and Valentine). The API key, the webhook URL and the webhook token stay the same.

**1. `GET /api/v1/profiles` has three new fields on each profile**

```json
{
  "handle": "profile_x",
  "name": "Profile X",
  "avatar_url": "https://…/trends/profiles/instagram_profile_x/_avatar.jpg",
  "network": "instagram",
  "country": "FR",
  "reel_count": 214,
  "post_count": 36,
  "last_check_at": "2026-10-12T06:10:41.000Z",
  "status": "ready",
  "models": ["Elsa", "Valentine"],
  "models_updated_at": "2026-10-12T09:14:03.120Z",
  "updated_at": "2026-10-12T09:14:03.120Z"
}
```

- `models`: model names. They are the same values as `models` on items and as the `model` filter of `/api/v1/trending`. `[]` means the profile is unassigned. Only models of the profile's `country` can be assigned.
- `models_updated_at`: the last change of `models`. It is `null` if the profile was never assigned.
- `updated_at`: the last change of anything on the profile (added, history import, daily check, models).

New filters, which can be combined:

- `?model=Valentine`: profiles assigned to that model (not case-sensitive).
- `?model=__none__`: unassigned profiles.
- `?since=2026-10-12T09:00:00Z`: profiles whose `updated_at` is after that date.

**2. `GET /api/v1/profiles/{handle}/reels` has one new field on each item**

```json
{
  "id": "profile:instagram:DPx3kQ2jA7b",
  "source": "profile",
  "profile": { "handle": "profile_x" },
  "models": [],
  "models_done": [],
  "profile_models": ["Elsa", "Valentine"]
}
```

(Only the relevant fields are shown.) `profile_models` is a copy of the profile's `models`. It is only on this endpoint: the `item.created` events sent for a profile's history do not carry it, so read it from the profile. `models` and `models_done` keep their meaning: they describe the item in our Trends feed (assigned to / done for).

**3. New webhook event: `profile.updated`**

It goes to the same URL, with the same `Authorization: Bearer` token:

```json
{
  "event": "profile.updated",
  "profile": { "handle": "profile_x", "network": "instagram", "models": ["Elsa", "Valentine"], "…": "same shape as a /api/v1/profiles item" }
}
```

It is sent when a profile's models change. We send it once, with no retry, and only log your response status. If your receiver does not handle it yet, you can safely ignore it: any 2xx or 4xx answer is fine. Please ignore any unknown `event` value in general.

**4. Reels sent to Trends**

When someone sends a reel of an assigned profile into our Trends feed (Telegram topic or manual add) without naming a model, the reel gets the profile's models. You will see them in the usual `models` field: in `item.created` for a new trend, or in `item.updated` when the reel was already in the feed. A model named in the message always wins, and a reel already assigned is never changed.

**5. Polling**

As a safety net, poll `GET /api/v1/profiles?since=<the latest updated_at you stored>`, or compare `updated_at` (or `models_updated_at`) per profile. A profile is identified by `handle` + `network`.

**Nothing else changed.** All existing fields, endpoints, filters, events and the authentication are the same. `/api/v1/trending`, `/trending/meta`, `/trending/{id}`, `/profiles/{handle}/posts` and `/profiles/{handle}/highlights` are untouched.
