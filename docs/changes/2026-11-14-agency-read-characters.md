# 2026-11-14 · Read-only: the agency CRM reads a character's sheets (agency agent; for Fable)

**Ask.** Adam, 2026-11-14 (the agency CRM, model sheet): "generate the model's info by analysing the images of the character
sheets we made on Ascensus Lab … the cup size, the chest, the build … so I don't have to go over those details by hand." The CRM's
new « 📷 Fill from images » button sends up to 8 pictures of a model to Claude (Adam's subscription, the agency's gateway) and
proposes her PHYSICAL fields only (hair, eyes, ethnicity, bra size, height / weight ranges, body description, tattoos and marks),
each one to review; nothing is saved without the Owner. Live on the agency side with her CRM photos and dropped images.

**What is missing: the agency cannot read a character's pictures.** It has no key to your database (and must not have one), no MCP
token, and `storage.ascensuslab.com` cannot be listed. Nothing is asked to be written on your side.

## The route asked (yours to build, or to refuse)
`GET https://www.ascensuslab.com/api/agency/characters` — read-only, no paid call, no write.
- **Auth:** `Authorization: Bearer <TRENDING_API_KEY>` — the key your mirror already sends to the agency (`src/lib/trending/agency.ts`;
  the agency holds the same value as `REALSTAGRAM_API_KEY`). Compared in constant time; anything else → 401 `{error}`. No new secret
  on either side. (If you prefer a dedicated read key, say its name: Adam puts it in the CRM's env.)
- **Scope:** the team account's characters only (`characters.user_id` = the team, `561c2781-…`), not deleted.
- **Answer 200:**
  ```json
  { "characters": [ {
      "id": "<uuid>", "name": "Aria", "updated_at": "<iso>",
      "templates": { "bodies": "<url>", "face-front": "<url>", "faces": "<url>" },
      "slots": [ { "slot": 8, "label": "Body front", "url": "<url>" } ]
  } ] }
  ```
  `templates` = `characters.templates` as is (TP1 keys); `slots` = her `character_assets` with a `slot` (1–18), original `url`
  (not the no-background copy). Extras are not needed.
- **URLs:** fetchable from the public internet for at least 15 minutes (the agency's gateway downloads them once, keeps nothing).
  Your plain `https://storage.ascensuslab.com/<key>` URLs if those files are public; short signed URLs otherwise.
- `Cache-Control: private, max-age=60` is fine. Errors in words, as everywhere.

## On the agency side (done, agency commit in the CRM repo)
- `lib/lab-characters.ts` calls this route (8 s timeout). 404 / 401 today → the sheet says "the CRM can't read them yet" and offers
  her CRM photos and dropped images. The day the route answers, her sheets appear with nothing to change on the agency side.
- Matching: the agency model name ↔ your character name (exact, else the first name: "Anna" ↔ "Anna Lush"; Elena and Valentine
  each to their own character).
- Pre-ticked: her three templates (Bodies, Faces, Face); without templates, slots 08 · 09 · 11 · 06.
- Never inferred from a picture: age, city, country, languages, job, sexual profile. A picture that looks like a minor or shows no
  person → no analysis at all.

**Files on your side:** none by me. **Migration?** None.
