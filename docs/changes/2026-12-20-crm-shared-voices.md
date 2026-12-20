# CV1 — Character Voice tab: shared with the CRM marketing studio (2026-12-20)

**Why.** Adam (owner): what the CRM has in Model voices › Marketing › Voices (Voice note, Text to speech, the history,
the trash) is what Lab shows in each character's Voice tab — one database, the CRM's. A line made in Lab shows in the
CRM and the other way round. It replaces Lab's old Voice tab (the voice tiles + "Make her say").

**Her models.** A character's `agency_names` (the same field the cards' "Voice" chip and the Studio's "Her voice" read)
↔ the CRM's `model`, case and spaces aside, in her order. No agency name → a line pointing at "Agency names".

**Routes.** `src/app/api/crm-voices/[[...path]]/route.ts` — the Lab session first (`requireActiveUser`), client accounts
404, never cached. An allow-list: GET `""` (models, + `me`) · `options` · `line` · `history`; POST `transcribe` ·
`voice-note` · `tts` · `history` (trash / restore / delete_forever / empty_trash). **`/import` is not exposed.** The
member on every write is the signed-in person (the browser's is dropped). The call to the CRM
(`src/lib/crmVoices/server.ts`) is server-to-server with a bearer key; every call has a timeout (read 15 s, write 20 s,
transcribe 60 s, generate 120 s), never throws, maps the CRM's 401 to `key_refused` (never a 401 to the browser) and its
503 `not_configured` to `crm_not_configured`; 429 / 400 `unsafe` pass with the CRM's words.

**Env (names only, server-only).** `CRM_LAB_VOICES_KEY` (falls back to `LAB_VOICES_API_KEY`, the contract's name);
`CRM_LAB_VOICES_URL` optional (default `https://ascensusagency.com`; https only, http only on localhost for a mock).
**Production gets the key through the deploy Action** (Lab's Vercel env is in a team the agency can't write to): the
repository secret `CRM_LAB_VOICES_KEY` is passed by `.github/workflows/deploy.yml` as a runtime `--env` on
`vercel deploy --prod`, only when non-empty (the RV1 pattern beside ELEVENLABS_API_KEY & co). Daniel may instead set it
in the Vercel project and drop it from the loop. No key → the tab shows "Voice studio not connected yet" + Retry, and no call leaves Lab.

**UI.** `src/components/characters/voiceStudio/` — Voice note (record → the CRM transcribes → edit with tags → generate
in her voice), Text to speech (engine Auto by default = the CRM's default for that voice and line, or set by hand;
settings; RealVoice effects), History (Voice notes · Text to speech · Trash, Reuse / Download / Move to trash, Restore /
Delete forever with a confirm, Load older). Lab's kit (hairline tokens, `.rs-btn`, `.ch-viewseg`).

**Removed** (replaced by the above): `VoiceSection` in `CharacterPage.tsx`, `characters/VoiceTile.tsx`,
`voice/RealVoicePanel.tsx`, `voice/VoiceLineRow.tsx`, `api/voice/history`, `useVoiceLines`, their CSS and CH_COPY words.
**Kept** (still used by the Studio's Her voice, dubbing credits, the cards): `lib/voice-engine/**`, `lib/voice/*`,
`/api/voice/say|places|file/[id]|credits`, `useRealVoice` (gate, say), PlaceMenu, VoiceOrb, orbFamilies, onePlayer,
voiceWave, useAgencyVoices + `/api/trending/voices`, `useSamplePlayer` (pinned by voice-play-golden), `voice.css`.

**The old lines → the CRM.** `scripts/crm-voices-import.mts` (dry run by default; `--check-audio` HEADs the MP3s;
`--send` posts ≤ 25 per call, idempotent by `lab_id`). Read-only count on 2026-12-20: 1 account, 13 lines, all
importable (Anna 5, Isa 4, Valentine 3, Katzu 1; 12 TTS + 1 voice note), 13/13 MP3s found. **Not sent.**

**Goldens.** New `npm run crm-voices:golden` (39, fetch stubbed — nothing reaches the CRM). Repins: characters-ui-golden
(the voice section/tile checks went with them), voice-golden (no `history` route), team-golden (the catch-all's named
sub-paths get words). team-golden's 3 other reds (E "Saved by", I actorId files, X buildServer) are red on origin/main too.

**Screens.** Not-connected and full-studio (mocked CRM) captured from the real component + the real server call in a
scratch harness (no logged-in walk: the agent has no Lab session); not committed (Lab keeps no previews).

**Not verified.** The live CRM endpoints with a real key; a real recording, transcription and generation (no paid
generation); the CRM's real `options` shape for RealVoice; the import against the CRM.

**Follow-up (Adam, same day).** (1) The history opens on the first tab with rows — Voice notes, else Text to speech
(`firstHistoryTab`); a click keeps the user's tab. (2) The studio takes the section's full width like the Slots and
Library tabs (the 1180 px caps on the line, the Voice note card and the grid are gone; Text to speech stays 400 px, the
history takes the rest). (3) "Her voice" at the top: one tile per CRM voice of her model(s) (`voiceStudio/VoiceSamples.tsx`,
the old VoiceTile on the CRM's voice — the orb is play / pause, the name, Default, the tags, the bars, the time; one
`<audio preload="none">` on `sample_url`; no sample → the voice without a play button). Playing a sample is free.
crm-voices-golden 46/46 (7 new checks), characters:ui-golden 186/186.

**Follow-up VM1 (Adam, same day): Lab's menus, not the browser's.** Every pick of the Voice tab (the voices of Voice note
and Text to speech, Model, Language, the RealVoice Filter / Room / Distance, the history's Model filter) was a native
`<select>`; `voiceStudio/parts.tsx` `Pick` is now Lab's own menu: a `.rv-menu` button (28 px, `--r-ctl`, the ring) and
the Place menu's list (`ui/AnchoredPop` on the popup glass, `.rv-pop` radius 8, `.rv-row` rows radius 5, the tick and
`--m-sel` on the current one). Same options, same values, `onChange` only on a change. Keyboard: ↓ / ↑ on the button
open it, the current row takes the keyboard, ↑ ↓ Home End step, Enter picks, Esc / Tab close and the button gets the
keyboard back. The list is portalled to `<body>` (no card clips it), at least as wide as its button, at most 320 px
tall and the room on its side (`fit`), held inside the viewport (`max-width: 100vw − 16`). `.cv-select` is gone.
crm-voices-golden 49/49 (new: the History's Model filter renders the menu button, no `<select>`/`<option>`; no native
select anywhere in `voiceStudio/*`). Checked in Chrome on localhost (a read-only CRM stand-in, no key, nothing
generated): Voice, Language (keyboard: open, step, pick, back to Auto) and Filter, light and dark. **Not checked:** a
390 px viewport in a real browser (Chrome would not go below 606 px); the layout rules above are what holds it there.
