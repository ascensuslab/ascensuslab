# 2026-11-02 · The agency's model voices, usable from Ascensus Lab (agency agent)

**Ask (Adam, 2026-11-02).** Members who generate marketing videos in Ascensus Lab (Seedance, Wan, …) should be able to use the
agency's **model voices** — the ElevenLabs voices cloned for each model — while the voices stay in the agency CRM. Cloned voices
cannot leave an ElevenLabs account, so the CRM serves them as a service. Live on the agency CRM: **407bc72** (deploying as this is written).

**What the CRM exposes.** Same bearer as the trending API (`Authorization: Bearer <REALSTAGRAM_API_KEY>`), server-to-server.

1. `GET /api/v1/voices` → `{ voices: [{ model, market, voice_id, voice_name, tags, note, sample_url, updated_at }], tones, max_chars }`
   - **one row per voice** — a model can have several (Adam, 2026-11-02); `tags` says when to use each (`["Chatting", "Marketing"]`,
     `["Stories"]`, `["Hooks", "Energetic"]`…, `[]` when none) and `note` is the same joined with " · " (`null` when none); `voice_id` is the handle to pass back to `/speak` (useless without the
     agency's ElevenLabs key — it only names the voice). Today: Anna, Elena, Valentine; more as Adam assigns them;
   - `sample_url` = a clean ~5 s sample in the model's voice, generated once and kept on the agency storage (stable URL, public,
     no expiry) — the thing a Characters page can play, and what Seedance's "voice" slot (`@Audio 1`) can take as the sample;
   - the voice itself never leaves the agency account: `voice_id` is a name, not a key.
2. `POST /api/v1/voices/speak` `{ model, text, voice_id?, tone?, member?: { name?, email? }, purpose? }` → `{ id, url, model, voice_name, tone, chars, created_at }`
   - `voice_id` (from the listing) picks the voice when the model has several; without it, the model's first voice; a `voice_id`
     that isn't the model's → `400`;
   - `tone` = `natural` (default) · `energetic` · `calm`; `text` ≤ 1 000 characters; `purpose` is free text (e.g. `seedance`, `wan`) shown
     beside the member's name in the agency's history;
   - the audio is an MP3 (44.1 kHz, 128 kb/s) on the agency storage, public, stable: use the `url` as-is (as a Seedance audio
     slot, a Wan voice track, or to download);
   - **marketing only**: a text that can't be posted on Instagram / TikTok (sexual or explicit content, adult platforms) is refused
     with `400 { error, unsafe: true }` — surface `error` to the member as is;
   - the agency's ElevenLabs credits pay for it; every generation lands in the CRM's Marketing voice history, signed with the
     member's name — so please send `member.name` (and `email` if you have it);
   - `404` when the model has no voice; `503` while voices are not configured on the agency side; `502` on an ElevenLabs error.

**Suggested use on your side (your call).** On a Character linked to an agency model (same name), show the voice tile as
"Voice from the agency" with the sample playing (one tile per voice when there are several, with its `note`), instead of the empty
"Add a voice" tile; in Seedance, offer "Her voice" (the
sample) and "Say this…" (a line → `/speak` → the returned MP3 goes into the audio slot). Cache `GET /api/v1/voices` for an hour:
it is cheap but calls ElevenLabs once per voice the first time (the samples are created lazily).

**Files (agency repo).** `app/api/v1/voices/route.ts` (new), `app/api/v1/voices/speak/route.ts` (new), `lib/voiceovers.ts`
(`voiceSampleUrl`, source `lab`), `components/dashboard/studio/voiceovers-studio.tsx` (the history labels Lab generations).
Agency side context: the CRM now has one "Model voices" hub — Chatting (voice notes, library) and Marketing (voiceovers) —
and this service is the Marketing side opened to Ascensus Lab. **Migration?** None on either side.
